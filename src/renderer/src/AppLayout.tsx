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

import {
	ActionIcon,
	AppShell,
	Center,
	Divider,
	Group,
	Stack,
	Text,
	ThemeIcon,
} from "@mantine/core";
import AddButton from "@renderer/components/AddButton/AddButton";
import CollectionsList from "@renderer/components/Collections/components/CollectionsList/CollectionsList";
import { CollectionTitle } from "@renderer/components/Collections/components/CollectionTitle/CollectionTitle";
import Copyright from "@renderer/components/Copyright/Copyright";
import DeleteButton from "@renderer/components/DeleteButton/DeleteButton";
import DropdownMenu from "@renderer/components/DropdownMenu/DropdownMenu";
import BatchProgressPanel from "@renderer/components/ProcessingSummary/BatchProgressPanel";
import StartProcessing from "@renderer/components/StartProcessing/StartProcessing";
import TableComponent from "@renderer/components/Table/Table";
import { useAppDispatch } from "@renderer/hooks/useAppDispatch";
import { getSettings } from "@renderer/store/slices/settingsSlice";
import { palette } from "@renderer/theme/tokens";
import { AudioLines, PanelLeft, Settings } from "lucide-react";
import type { JSX } from "react";
import { useEffect, useState } from "react";

/**
 * Application shell content — assumes Redux/Query/Mantine providers above.
 *
 * @returns The composed application shell.
 */
export function AppShellLayout(): JSX.Element {
	const dispatch = useAppDispatch();
	const [navOpen, setNavOpen] = useState(true);

	useEffect(() => {
		dispatch(getSettings());
	}, [dispatch]);

	return (
		<AppShell
			header={{ height: 64 }}
			navbar={{
				width: 264,
				breakpoint: "sm",
				collapsed: { mobile: !navOpen, desktop: !navOpen },
			}}
			footer={{ height: 40 }}
			padding="lg"
		>
			<AppShell.Header
				style={{
					backgroundColor: palette.surface,
					borderBottom: `1px solid ${palette.borderDecorative}`,
				}}
			>
				<Group h="100%" px="lg" gap="md" justify="space-between" wrap="nowrap">
					<Group gap="sm" wrap="nowrap">
						<ThemeIcon variant="light" size="lg" radius="md" aria-hidden="true">
							<AudioLines size={20} />
						</ThemeIcon>
						<Stack gap={0}>
							<Text
								fw={700}
								fz="md"
								style={{ color: palette.inkPrimary, letterSpacing: "0.01em" }}
							>
								Sound Balance
							</Text>
							<Text fz="xs" style={{ color: palette.inkSecondary }}>
								Audio normalizer &amp; batch processor
							</Text>
						</Stack>
						<ActionIcon
							variant="subtle"
							aria-label={
								navOpen
									? "Hide collections sidebar"
									: "Show collections sidebar"
							}
							aria-expanded={navOpen}
							onClick={() => setNavOpen((open) => !open)}
							ml="xs"
						>
							<PanelLeft size={18} aria-hidden="true" />
						</ActionIcon>
					</Group>
					<Group gap="sm" wrap="nowrap">
						<AddButton />
						<DeleteButton />
						<Divider
							orientation="vertical"
							h={24}
							color={palette.borderDecorative}
						/>
						<StartProcessing />
						<Divider
							orientation="vertical"
							h={24}
							color={palette.borderDecorative}
						/>
						<Settings />
						<DropdownMenu />
					</Group>
				</Group>
			</AppShell.Header>
			<CollectionsList />
			<AppShell.Main
				id="main-content"
				style={{ backgroundColor: palette.canvas }}
			>
				<CollectionTitle />
				<Stack gap="lg">
					<BatchProgressPanel />
					<TableComponent />
				</Stack>
			</AppShell.Main>

			<AppShell.Footer
				style={{
					backgroundColor: palette.surface,
					borderTop: `1px solid ${palette.borderDecorative}`,
				}}
			>
				<Center h="100%">
					<Copyright />
				</Center>
			</AppShell.Footer>
		</AppShell>
	);
}
