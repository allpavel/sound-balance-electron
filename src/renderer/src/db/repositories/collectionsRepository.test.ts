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
import { collectionsRepository } from "@renderer/db/repositories/collectionsRepository";
import { configureUuidMock, resetTestState } from "@renderer/utils/test-utils";
import {
	MAX_COLLECTION_TITLE_LENGTH,
	SYSTEM_COLLECTION_ID,
	SYSTEM_COLLECTION_TITLE,
} from "@shared/constants";
import { TrackValidationError } from "@shared/errors";
import { makeTrack } from "@tests/factories";
import { captureRejection, spyOnConsoleWarn } from "@tests/utils";
import { v7 as uuidV7 } from "uuid";

const TITLE_REQUIRED_ERROR = /title.*This field is required/;
const TITLE_LENGTH_ERROR = new RegExp(
	`title.*Must not exceed ${MAX_COLLECTION_TITLE_LENGTH} characters`,
);
const TITLE_CONTROL_CHAR_ERROR = /title.*Must not contain control characters/;

describe("collectionsRepository", () => {
	beforeEach(async () => {
		configureUuidMock();
		await resetTestState();
	});

	describe("getAllCollections", () => {
		it("returns the seeded 'all' collection after a reset", async () => {
			const collections = await collectionsRepository.getAllCollections();
			expect(collections.ok).toHaveLength(1);
			expect(collections.ok[0]).toEqual({
				id: SYSTEM_COLLECTION_ID,
				title: SYSTEM_COLLECTION_TITLE,
			});
		});

		it("returns every collection after several are added", async () => {
			await collectionsRepository.addCollection({ title: "Collection 1" });
			await collectionsRepository.addCollection({ title: "Collection 2" });
			const titles = (await collectionsRepository.getAllCollections()).ok
				.map((collection) => collection.title)
				.sort();
			expect(titles).toEqual([
				SYSTEM_COLLECTION_TITLE,
				"Collection 1",
				"Collection 2",
			]);
		});

		it("returns remaining collections after a deletion", async () => {
			const id = await collectionsRepository.addCollection({
				title: "Mix",
			});
			await collectionsRepository.deleteCollection({ id });
			expect((await collectionsRepository.getAllCollections()).ok).toEqual([
				{
					id: SYSTEM_COLLECTION_ID,
					title: SYSTEM_COLLECTION_TITLE,
				},
			]);
		});

		it("quarantines structurally corrupt collection rows", async () => {
			// seed a corrupt row directly via the raw table API
			await db.table("collections").add({
				id: "corrupt-col",
				title: 42,
			});
			const warnSpy = spyOnConsoleWarn();
			const result = await collectionsRepository.getAllCollections();
			// The seeded system collection ("all") is valid; the corrupt one is quarantined.
			expect(result.ok.length).toBeGreaterThanOrEqual(1);
			expect(result.ok.some((c) => c.id === "corrupt-col")).toBe(false);
			expect(result.quarantinedIds).toContain("corrupt-col");
			expect(warnSpy).toHaveBeenCalledTimes(1);
		});
	});

	describe("getCollectionById", () => {
		it("returns the collection when it exists", async () => {
			const id = await collectionsRepository.addCollection({
				title: "Podcasts",
			});
			expect(await collectionsRepository.getCollectionById(id)).toEqual({
				id,
				title: "Podcasts",
			});
		});

		it("returns undefined for a non-existent id", async () => {
			expect(
				await collectionsRepository.getCollectionById("does-not-exist"),
			).toBeUndefined();
		});

		it("returns undefined after the collection is deleted", async () => {
			const id = await collectionsRepository.addCollection({
				title: "Mix",
			});
			await collectionsRepository.deleteCollection({ id });
			expect(await collectionsRepository.getCollectionById(id)).toBeUndefined();
		});

		it("returns the updated collection after update", async () => {
			const id = await collectionsRepository.addCollection({
				title: "Old",
			});
			await collectionsRepository.updateCollection(id, { title: "New" });
			expect(await collectionsRepository.getCollectionById(id)).toEqual({
				id,
				title: "New",
			});
		});

		it("quarantines a corrupt row: undefined plus a warning", async () => {
			await db.table("collections").add({
				id: "corrupt-col",
				title: "", // blank title fails the guard
			});
			const warnSpy = spyOnConsoleWarn();
			const result =
				await collectionsRepository.getCollectionById("corrupt-col");
			expect(result).toBeUndefined();
			expect(warnSpy).toHaveBeenCalledTimes(1);
		});

		it("returns undefined without warning when the row is absent", async () => {
			const warnSpy = spyOnConsoleWarn();
			const result = await collectionsRepository.getCollectionById("missing");
			expect(result).toBeUndefined();
			expect(warnSpy).not.toHaveBeenCalled();
		});
	});

	describe("addCollection", () => {
		beforeEach(() => vi.clearAllMocks());

		it("generates a uuid v7 id, persists the collection, and returns the id", async () => {
			const id = await collectionsRepository.addCollection({
				title: "New Mix",
			});
			expect(uuidV7).toHaveBeenCalledTimes(1);
			expect(id).toBe("mock-uuid-1");
			expect(await db.collections.get(id)).toEqual({
				id: "mock-uuid-1",
				title: "New Mix",
			});
		});

		it("rejects an empty title and does not generate an id", async () => {
			await expect(
				collectionsRepository.addCollection({ title: "" }),
			).rejects.toThrow(TITLE_REQUIRED_ERROR);
			expect(uuidV7).not.toHaveBeenCalled();
			expect(await db.collections.count()).toBe(1);
		});

		it("rejects a whitespace-only title and does not generate an id", async () => {
			await expect(
				collectionsRepository.addCollection({ title: "   " }),
			).rejects.toThrow(TITLE_REQUIRED_ERROR);
			expect(uuidV7).not.toHaveBeenCalled();
			expect(await db.collections.count()).toBe(1);
		});

		it("trims surrounding whitespace before persisting", async () => {
			const id = await collectionsRepository.addCollection({
				title: "  Mix  ",
			});
			expect(await db.collections.get(id)).toEqual({
				id: "mock-uuid-1",
				title: "Mix",
			});
		});

		it("supports Unicode titles", async () => {
			const title = "Ð Ñ Ð·Ñ ÐºÐ° ð §";
			const id = await collectionsRepository.addCollection({ title });
			expect(await db.collections.get(id)).toEqual({
				id: "mock-uuid-1",
				title: title.normalize("NFC"),
			});
		});

		it("rejects primary-key collisions", async () => {
			vi.mocked(uuidV7).mockReturnValueOnce(SYSTEM_COLLECTION_ID as any);
			await expect(
				collectionsRepository.addCollection({ title: "Collision" }),
			).rejects.toThrow();
			expect(uuidV7).toHaveBeenCalledTimes(1);
			expect(await db.collections.count()).toBe(1);
		});

		it("allows duplicate titles because no uniqueness constraint is defined", async () => {
			await collectionsRepository.addCollection({ title: "Duplicate" });
			await collectionsRepository.addCollection({ title: "Duplicate" });
			const titles = (await collectionsRepository.getAllCollections()).ok
				.map((collection) => collection.title)
				.sort();
			expect(titles).toEqual([
				SYSTEM_COLLECTION_TITLE,
				"Duplicate",
				"Duplicate",
			]);
		});

		it("rejects an over-length title and writes nothing", async () => {
			await expect(
				collectionsRepository.addCollection({
					title: "x".repeat(MAX_COLLECTION_TITLE_LENGTH + 1),
				}),
			).rejects.toThrow(TITLE_LENGTH_ERROR);
			expect(await db.collections.count()).toBe(1);
		});

		it("accepts a title at exactly the maximum length", async () => {
			const title = "x".repeat(MAX_COLLECTION_TITLE_LENGTH);
			const id = await collectionsRepository.addCollection({ title });
			expect((await db.collections.get(id))?.title).toBe(title);
		});

		it.each([
			["a C0 control character", "Bad\u0001Title"],
			["a null byte", "Bad\u0000Title"],
			["a bidi override", "Bad\u202ETitle"],
		])("rejects %s in the title", async (_label, title) => {
			await expect(
				collectionsRepository.addCollection({ title }),
			).rejects.toThrow(TITLE_CONTROL_CHAR_ERROR);
			expect(await db.collections.count()).toBe(1);
		});

		it("canonicalises a decomposed (NFD) title to NFC", async () => {
			const id = await collectionsRepository.addCollection({
				title: "Cafe\u0301",
			});
			expect((await db.collections.get(id))?.title).toBe("Caf\u00e9");
		});

		it("rejects unknown keys, including a smuggled id", async () => {
			await expect(
				collectionsRepository.addCollection({ title: "Mix", id: "smuggled" }),
			).rejects.toThrow(/collection/);
			expect(await db.collections.get("smuggled")).toBeUndefined();
		});

		it.each([
			["null", null],
			["undefined", undefined],
			["a string", "Mix"],
			["a number", 42],
			["an array", []],
		])("rejects a non-object payload: %s", async (_label, payload) => {
			await expect(
				collectionsRepository.addCollection(payload),
			).rejects.toThrow(/collection/);
			expect(await db.collections.count()).toBe(1);
		});
	});

	describe("updateCollection", () => {
		it("applies the change and returns 1 when the collection exists", async () => {
			const id = await collectionsRepository.addCollection({ title: "Old" });
			expect(
				await collectionsRepository.updateCollection(id, { title: "New" }),
			).toBe(1);
			expect((await db.collections.get(id))?.title).toBe("New");
		});

		it("returns 0 and changes nothing when the id does not exist", async () => {
			expect(
				await collectionsRepository.updateCollection("missing", { title: "X" }),
			).toBe(0);
			expect((await collectionsRepository.getAllCollections()).ok).toHaveLength(
				1,
			);
		});

		it("rejects an empty title update", async () => {
			const id = await collectionsRepository.addCollection({
				title: "Old",
			});
			await expect(
				collectionsRepository.updateCollection(id, { title: "" }),
			).rejects.toThrow(TITLE_REQUIRED_ERROR);
			expect((await db.collections.get(id))?.title).toBe("Old");
		});

		it("rejects a whitespace-only title update", async () => {
			const id = await collectionsRepository.addCollection({
				title: "Old",
			});
			await expect(
				collectionsRepository.updateCollection(id, { title: "   " }),
			).rejects.toThrow(TITLE_REQUIRED_ERROR);
			expect((await db.collections.get(id))?.title).toBe("Old");
		});

		it("trims surrounding whitespace before persisting", async () => {
			const id = await collectionsRepository.addCollection({
				title: "Old",
			});
			await collectionsRepository.updateCollection(id, {
				title: "  New  ",
			});
			expect((await db.collections.get(id))?.title).toBe("New");
		});

		it("rejects renaming the system collection and leaves it intact", async () => {
			await expect(
				collectionsRepository.updateCollection(SYSTEM_COLLECTION_ID, {
					title: "Renamed",
				}),
			).rejects.toThrow("system collection");
			expect(await db.collections.get(SYSTEM_COLLECTION_ID)).toEqual({
				id: SYSTEM_COLLECTION_ID,
				title: SYSTEM_COLLECTION_TITLE,
			});
		});

		it("cannot mutate the primary key through changes", async () => {
			const id = await collectionsRepository.addCollection({ title: "Keep" });
			await expect(
				collectionsRepository.updateCollection(id, {
					title: "New",
					id: "other",
				}),
			).rejects.toThrow(/collection/);
			expect(await db.collections.get(id)).toEqual({ id, title: "Keep" });
			expect(await db.collections.get("other")).toBeUndefined();
		});

		it("rejects a change set that omits the title", async () => {
			const id = await collectionsRepository.addCollection({ title: "Keep" });
			await expect(
				collectionsRepository.updateCollection(id, {}),
			).rejects.toThrow(/collection/);
			expect((await db.collections.get(id))?.title).toBe("Keep");
		});

		it("rejects an over-length title and leaves the row unchanged", async () => {
			const id = await collectionsRepository.addCollection({ title: "Keep" });
			await expect(
				collectionsRepository.updateCollection(id, {
					title: "x".repeat(MAX_COLLECTION_TITLE_LENGTH + 1),
				}),
			).rejects.toThrow(TITLE_LENGTH_ERROR);
			expect((await db.collections.get(id))?.title).toBe("Keep");
		});

		it("reports the nested changes.title path for an invalid rename", async () => {
			const id = await collectionsRepository.addCollection({ title: "Keep" });
			const thrown = await captureRejection(
				collectionsRepository.updateCollection(id, { title: "" }),
			);
			expect(thrown).toBeInstanceOf(TrackValidationError);
			if (!(thrown instanceof TrackValidationError)) {
				throw thrown;
			}
			expect(
				thrown.issues.some((issue) => issue.pathString === "changes.title"),
			).toBe(true);
		});

		it.each([
			["empty", ""],
			["whitespace-only", "   "],
			["system", SYSTEM_COLLECTION_ID],
		])("rejects a %s id", async (_label, id) => {
			await expect(
				collectionsRepository.updateCollection(id, { title: "X" }),
			).rejects.toThrow(/collection/);
		});
	});

	describe("deleteCollection", () => {
		it("rejects deleting the protected 'all' collection", async () => {
			await db.tracks.bulkAdd([
				makeTrack({
					id: "t1",
					collectionIds: [SYSTEM_COLLECTION_ID],
				}),
			]);
			await expect(
				collectionsRepository.deleteCollection({
					id: SYSTEM_COLLECTION_ID,
				}),
			).rejects.toThrow("system collection");
			await expect(
				collectionsRepository.deleteCollection({
					id: SYSTEM_COLLECTION_ID,
					deleteFromAllCollections: true,
				}),
			).rejects.toThrow("system collection");
			expect(await db.collections.get(SYSTEM_COLLECTION_ID)).toEqual({
				id: SYSTEM_COLLECTION_ID,
				title: SYSTEM_COLLECTION_TITLE,
			});
			expect(await db.tracks.get("t1")).toBeDefined();
		});

		it("defaults deleteFromAllCollections to false when omitted", async () => {
			const collectionId = await collectionsRepository.addCollection({
				title: "Mix",
			});
			await db.tracks.bulkAdd([
				makeTrack({
					id: "t1",
					collectionIds: [SYSTEM_COLLECTION_ID, collectionId],
				}),
			]);
			await collectionsRepository.deleteCollection({
				id: collectionId,
			});
			expect(await db.collections.get(collectionId)).toBeUndefined();
			const track = await db.tracks.get("t1");
			expect(track).toBeDefined();
			expect(track?.collectionIds).toEqual([SYSTEM_COLLECTION_ID]);
		});

		it("accepts explicit undefined deleteFromAllCollections and uses false", async () => {
			const collectionId = await collectionsRepository.addCollection({
				title: "Mix",
			});
			await db.tracks.bulkAdd([
				makeTrack({
					id: "t1",
					collectionIds: [SYSTEM_COLLECTION_ID, collectionId],
				}),
			]);
			await collectionsRepository.deleteCollection({
				id: collectionId,
				deleteFromAllCollections: undefined,
			});
			expect(await db.collections.get(collectionId)).toBeUndefined();
			const track = await db.tracks.get("t1");
			expect(track).toBeDefined();
			expect(track?.collectionIds).toEqual([SYSTEM_COLLECTION_ID]);
		});

		describe("deleteFromAllCollections = false", () => {
			it("removes the collection and strips its id from tracks, keeping the tracks", async () => {
				const collectionId = await collectionsRepository.addCollection({
					title: "Mix",
				});
				await db.tracks.bulkAdd([
					makeTrack({
						id: "t1",
						collectionIds: [SYSTEM_COLLECTION_ID, collectionId],
					}),
					makeTrack({
						id: "t2",
						collectionIds: [SYSTEM_COLLECTION_ID, collectionId],
					}),
					makeTrack({ id: "t3", collectionIds: [SYSTEM_COLLECTION_ID] }),
				]);
				await collectionsRepository.deleteCollection({
					id: collectionId,
				});
				expect(await db.collections.get(collectionId)).toBeUndefined();
				expect((await collectionsRepository.getAllCollections()).ok).toEqual([
					{
						id: SYSTEM_COLLECTION_ID,
						title: SYSTEM_COLLECTION_TITLE,
					},
				]);
				expect((await db.tracks.get("t1"))?.collectionIds).toEqual([
					SYSTEM_COLLECTION_ID,
				]);
				expect((await db.tracks.get("t2"))?.collectionIds).toEqual([
					SYSTEM_COLLECTION_ID,
				]);
				expect((await db.tracks.get("t3"))?.collectionIds).toEqual([
					SYSTEM_COLLECTION_ID,
				]);
			});

			it("is a no-op when the collection does not exist", async () => {
				await expect(
					collectionsRepository.deleteCollection({
						id: "ghost",
						deleteFromAllCollections: false,
					}),
				).resolves.toBeUndefined();
				expect(
					(await collectionsRepository.getAllCollections()).ok,
				).toHaveLength(1);
				expect(await db.tracks.count()).toBe(0);
			});
		});

		it("rolls back track modifications if collection deletion fails", async () => {
			const collectionId = await collectionsRepository.addCollection({
				title: "Mix",
			});
			await db.tracks.bulkAdd([
				makeTrack({
					id: "t1",
					collectionIds: [SYSTEM_COLLECTION_ID, collectionId],
				}),
			]);
			vi.spyOn(db.collections, "delete").mockRejectedValueOnce(
				new Error("forced failure"),
			);
			await expect(
				collectionsRepository.deleteCollection({
					id: collectionId,
				}),
			).rejects.toThrow("forced failure");
			const t1 = await db.tracks.get("t1");
			expect(t1).toBeDefined();
			expect(t1?.collectionIds).toEqual([SYSTEM_COLLECTION_ID, collectionId]);
			expect(await db.collections.get(collectionId)).toBeDefined();
		});

		describe("deleteFromAllCollections = true", () => {
			it("removes the collection and deletes every track referencing it", async () => {
				const collectionId = await collectionsRepository.addCollection({
					title: "Mix",
				});
				await db.tracks.bulkAdd([
					makeTrack({
						id: "t1",
						collectionIds: [SYSTEM_COLLECTION_ID, collectionId],
					}),
					makeTrack({
						id: "t2",
						collectionIds: [SYSTEM_COLLECTION_ID, collectionId, "other"],
					}),
					makeTrack({
						id: "t3",
						collectionIds: [SYSTEM_COLLECTION_ID],
					}),
				]);
				await collectionsRepository.deleteCollection({
					id: collectionId,
					deleteFromAllCollections: true,
				});
				expect(await db.collections.get(collectionId)).toBeUndefined();
				expect(await db.tracks.get("t1")).toBeUndefined();
				expect(await db.tracks.get("t2")).toBeUndefined();
				expect((await db.tracks.get("t3"))?.collectionIds).toEqual([
					SYSTEM_COLLECTION_ID,
				]);
			});

			it("is a no-op when the collection does not exist, even if tracks reference it", async () => {
				await db.tracks.bulkAdd([
					makeTrack({
						id: "t1",
						collectionIds: [SYSTEM_COLLECTION_ID, "ghost"],
					}),
					makeTrack({
						id: "t2",
						collectionIds: ["ghost"],
					}),
				]);
				await expect(
					collectionsRepository.deleteCollection({
						id: "ghost",
						deleteFromAllCollections: true,
					}),
				).resolves.toBeUndefined();
				expect(
					(await collectionsRepository.getAllCollections()).ok,
				).toHaveLength(1);
				expect(await db.tracks.count()).toBe(2);
			});

			it("succeeds when the collection has no tracks", async () => {
				const collectionId = await collectionsRepository.addCollection({
					title: "Empty",
				});
				await collectionsRepository.deleteCollection({
					id: collectionId,
					deleteFromAllCollections: true,
				});
				expect(await db.collections.get(collectionId)).toBeUndefined();
				expect(await db.tracks.count()).toBe(0);
			});

			it("rolls back track deletions if collection deletion fails", async () => {
				const collectionId = await collectionsRepository.addCollection({
					title: "Mix",
				});
				await db.tracks.bulkAdd([
					makeTrack({
						id: "t1",
						collectionIds: [SYSTEM_COLLECTION_ID, collectionId],
					}),
				]);
				vi.spyOn(db.collections, "delete").mockRejectedValueOnce(
					new Error("forced failure"),
				);
				await expect(
					collectionsRepository.deleteCollection({
						id: collectionId,
						deleteFromAllCollections: true,
					}),
				).rejects.toThrow("forced failure");
				expect(await db.tracks.get("t1")).toBeDefined();
				expect(await db.collections.get(collectionId)).toBeDefined();
			});
		});
	});

	it("rejects unknown keys in the payload", async () => {
		const id = await collectionsRepository.addCollection({ title: "Mix" });
		await expect(
			collectionsRepository.deleteCollection({ id, force: true }),
		).rejects.toThrow(/collection/);
		expect(await db.collections.get(id)).toBeDefined();
	});

	it("rejects a non-boolean deleteFromAllCollections", async () => {
		const id = await collectionsRepository.addCollection({ title: "Mix" });
		await expect(
			collectionsRepository.deleteCollection({
				id,
				deleteFromAllCollections: "yes",
			}),
		).rejects.toThrow(/collection/);
		expect(await db.collections.get(id)).toBeDefined();
	});

	it.each([
		["null", null],
		["undefined", undefined],
		["a string", "mix-1"],
		["a number", 42],
	])("rejects a non-object payload: %s", async (_label, payload) => {
		await expect(
			collectionsRepository.deleteCollection(payload),
		).rejects.toThrow(/collection/);
	});
});
