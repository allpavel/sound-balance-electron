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

import { Flex, Text } from "@mantine/core";
import { palette } from "@renderer/theme/tokens";
import { CopyrightIcon } from "lucide-react";
import type { JSX } from "react";

/**
 * Application footer notice.
 *
 * @returns Copyright line with the current year.
 */
export default function Copyright(): JSX.Element {
	const currentYear = new Date().getFullYear();

	return (
		<Flex gap={"xs"} align={"center"}>
			<Text
				fz="xs"
				style={{
					color: palette.inkSecondary,
				}}
			>
				<CopyrightIcon /> {currentYear} Pavel Alloyarov. All rights reserved
			</Text>
		</Flex>
	);
}
