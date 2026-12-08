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

/**
 * Minimal structural view of a row needed to name it in row-action labels.
 *
 * Accepts hostile shapes without assertions (same pattern as
 * `ProcessingSummary`'s `{ status: unknown }[]`), so callers and tests can
 * pass plain objects instead of asserting a full `Metadata`.
 */
export type TrackNameSource = {
	readonly common: { readonly title?: unknown };
	readonly file: string;
};

/**
 * Projects an untrusted metadata value onto a text cell.
 *
 * The string is returned verbatim (not trimmed) to preserve the rendering of
 * legitimately padded values.
 *
 * @param value - Raw field value from a stored row.
 * @returns The string unchanged, or `undefined` for absent/invalid values.
 */
export function toTextCell(value: unknown): string | undefined {
	return typeof value === "string" ? value : undefined;
}

/**
 * Projects an untrusted `common.year` value onto a text cell.
 *
 * `Number.isFinite` rejects `NaN`/`Infinity` in addition to non-numbers, so
 * the cell never renders `"NaN"` and sorting/faceting stay string-keyed.
 *
 * @param value - Raw year value from a stored row.
 * @returns The year as text for finite numbers, otherwise `undefined`.
 */
export function toYearCell(value: unknown): string | undefined {
	return typeof value === "number" && Number.isFinite(value)
		? String(value)
		: undefined;
}

/**
 * Builds a screen-reader-friendly name for a track row, used by checkbox and
 * details-control labels so every row action is identifiable out of context.
 *
 * @param track - Row projection; only `common.title` and `file` are read.
 * @returns The trimmed title when non-empty, otherwise the file name.
 */
export function describeTrack(track: TrackNameSource): string {
	const title = toTextCell(track.common.title)?.trim();
	return title !== undefined && title.length > 0 ? title : track.file;
}
