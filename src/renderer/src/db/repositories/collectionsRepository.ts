/*
 * sound-balance-electron
 * Copyright (C) 2026 Pavel Alloyarov
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program.  If not, see <https://www.gnu.org/licenses/>.
 */

import { db } from "@renderer/db/db";
import {
	type GuardedCollections,
	guardCollection,
	guardCollections,
} from "@renderer/db/utils/entityGuards";
import { assertParsed } from "@renderer/db/utils/trackRepositoryUtils";
import { SYSTEM_COLLECTION_ID } from "@shared/constants";
import type { Collection } from "@shared/schemas/collections.schema";
import {
	safeParseCollectionDraft,
	safeParseDeleteCollection,
	safeParseUpdateCollection,
} from "@shared/validators";
import { v7 as uuidV7 } from "uuid";

function removeCollectionIdFromTrack(
	collectionIds: string[],
	collectionId: string,
): string[] {
	const uniqueIds = new Set(collectionIds);

	uniqueIds.delete(collectionId);
	uniqueIds.delete(SYSTEM_COLLECTION_ID);

	return [SYSTEM_COLLECTION_ID, ...uniqueIds];
}

export const collectionsRepository = {
	/**
	 * Reads all collections, guarded.
	 *
	 * Each raw row is structurally validated before it leaves the
	 * repository; corrupt rows are quarantined (excluded + logged).
	 *
	 * @returns Validated collections plus the guard's quarantined-id list.
	 */
	async getAllCollections(): Promise<GuardedCollections> {
		const rows: readonly unknown[] = await db.collections.toArray();
		return guardCollections(rows, "collectionsRepository.getAllCollections");
	},

	/**
	 * Reads a single collection by primary key, guarded.
	 *
	 * @param id - Collection primary key.
	 * @returns The guarded collection, or `undefined` when the key is
	 *          absent or the stored row is structurally corrupt.
	 */
	async getCollectionById(id: string): Promise<Collection | undefined> {
		const row: unknown = await db.collections.get(id);
		return guardCollection(row, id, "collectionsRepository.getCollectionById");
	},

	/**
	 * Creates a collection from a validated draft.
	 *
	 * @param collection - Untrusted `{ title }` draft.
	 * @returns The generated primary key.
	 * @throws {TrackValidationError} When the draft fails schema validation.
	 */
	async addCollection(collection: unknown): Promise<string> {
		const draft = assertParsed(
			safeParseCollectionDraft,
			"collection",
			collection,
		);
		const newCollection: Collection = { id: uuidV7(), title: draft.title };
		return await db.collections.add(newCollection);
	},

	/**
	 * Renames a user-managed collection.
	 *
	 * @param id - Untrusted collection primary key; the system id is rejected.
	 * @param changes - Untrusted `{ title }` draft; unknown keys are rejected.
	 * @returns 1 when a row was updated, 0 when the key is absent.
	 * @throws {TrackValidationError} When the payload fails schema validation.
	 */
	async updateCollection(id: string, changes: unknown) {
		const payload = assertParsed(safeParseUpdateCollection, "collection", {
			id,
			changes,
		});
		return await db.collections.update(payload.id, payload.changes);
	},

	/**
	 * Deletes a user-managed collection and reconciles track memberships.
	 *
	 * @param payload - Untrusted `{ id, deleteFromAllCollections? }` payload.
	 * @throws {TrackValidationError} When the payload fails schema validation,
	 *         including any attempt to delete the system collection.
	 */
	async deleteCollection(payload: unknown): Promise<void> {
		const { id, deleteFromAllCollections = false } = assertParsed(
			safeParseDeleteCollection,
			"collection",
			payload,
		);
		await db.transaction("readwrite", db.collections, db.tracks, async () => {
			const collection = await db.collections.get(id);
			if (!collection) {
				return;
			}
			if (deleteFromAllCollections) {
				const trackIds = await db.tracks
					.where("collectionIds")
					.equals(id)
					.primaryKeys();
				if (trackIds.length > 0) {
					await db.tracks.bulkDelete(trackIds);
				}
				await db.collections.delete(id);
			} else {
				await db.tracks
					.where("collectionIds")
					.equals(id)
					.modify((track) => {
						track.collectionIds = removeCollectionIdFromTrack(
							track.collectionIds,
							id,
						);
					});
				await db.collections.delete(id);
			}
		});
	},
};
