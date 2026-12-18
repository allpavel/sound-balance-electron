import type { ValidatedAudioOptions } from "./audioOptionsGate";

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
export type Stats = {
	measured_I: number;
	measured_LRA: number;
	measured_TP: number;
	measured_thresh: number;
	measured_offset: number;
};

export type LoudnormTwoPassOptions = {
	input: string;
	output: string;
	globalSettings: string[];
	filterOptions: Record<string, string | number | boolean>;
	signal: AbortSignal;
};

/**
 * `-af` argument pair for the loudnorm measurement pass.
 *
 * @param gate - Successfully validated audio options.
 * @returns `["-af", "loudnorm=<options>:print_format=json"]`.
 */
export const buildLoudnormFirstPassOptions = (
	gate: ValidatedAudioOptions,
): readonly string[] => {
	const pairs = gate.fragments.filterPairs;
	const options = pairs.length === 0 ? "" : `${pairs.join(":")}:`;
	return ["-af", `loudnorm=${options}print_format=json`];
};

/**
 * `-af` argument pair for the loudnorm application pass.
 *
 * @param gate - Successfully validated audio options.
 * @param stats - First-pass measurements (see {@link Stats}).
 * @returns `["-af", "loudnorm=measured_…:linear=1:<options>"]`.
 */
export const buildLoudnormSecondPassOptions = (
	gate: ValidatedAudioOptions,
	stats: Stats,
): readonly string[] => {
	const filterArgs: string[] = [
		`measured_I=${stats.measured_I}`,
		`measured_LRA=${stats.measured_LRA}`,
		`measured_TP=${stats.measured_TP}`,
		`measured_thresh=${stats.measured_thresh}`,
		"linear=1",
		...gate.fragments.filterPairs,
	];
	return ["-af", `loudnorm=${filterArgs.join(":")}`];
};
