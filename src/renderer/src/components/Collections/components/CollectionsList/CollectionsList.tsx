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

import { AppShell, NavLink, Text } from "@mantine/core";
import AddCollection from "@renderer/components/Collections/components/AddCollection/AddCollection";
import { useCollections } from "@renderer/components/Collections/hooks/useCollections";
import { useAppDispatch } from "@renderer/hooks/useAppDispatch";
import { useAppSelector } from "@renderer/hooks/useAppSelector";
import { setActiveCollection } from "@renderer/store/slices/collectionSlice";
import { palette } from "@renderer/theme/tokens";
import { Folder, LibraryBig } from "lucide-react";
import type { JSX } from "react";

/**
 * Collections sidebar navigation.
 *
 * @returns The collections navigation landmark.
 */
export default function CollectionsList(): JSX.Element {
	const { collections } = useCollections();
	const activeCollection = useAppSelector((state) => state.activeCollection);
	const dispatch = useAppDispatch();

	return (
		<AppShell.Navbar
			px="sm"
			py="md"
			aria-label="Collections"
			style={{
				backgroundColor: palette.surface,
				borderRight: `1px solid ${palette.borderDecorative}`,
			}}
		>
			<Text
				component="h2"
				fz="xs"
				fw={700}
				tt="uppercase"
				style={{ color: palette.inkSecondary, letterSpacing: "0.06em" }}
				px="sm"
				mb="xs"
			>
				<LibraryBig
					size={14}
					aria-hidden="true"
					style={{ verticalAlign: "-2px", marginRight: 6 }}
				/>
				Collections
			</Text>
			{/* biome-ignore lint/a11y/noRedundantRoles: intentional — WebKit/VoiceOver
			    strips list semantics when `list-style: none` is applied; the explicit
			    role restores "list, N items" announcements. */}
			<ul role="list" style={{ listStyle: "none", margin: 0, padding: 0 }}>
				{collections.map((collection) => {
					const isActive = activeCollection.id === collection.id;
					return (
						<li key={collection.id}>
							<NavLink
								href={`${collection.id}`}
								label={collection.title}
								leftSection={<Folder size={16} aria-hidden="true" />}
								active={isActive}
								aria-current={isActive ? "true" : undefined}
								onClick={(e) => {
									e.preventDefault();
									dispatch(setActiveCollection(collection));
								}}
							/>
						</li>
					);
				})}
			</ul>
			<div style={{ marginTop: "auto" }} />
			<AddCollection />
		</AppShell.Navbar>
	);
}
