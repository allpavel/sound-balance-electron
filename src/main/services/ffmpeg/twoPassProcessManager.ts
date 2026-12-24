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
	buildLoudnormFirstPassOptions,
	buildLoudnormSecondPassOptions,
	parseLoudnormStats,
	type ValidatedAudioOptions,
} from "@main/lib/ffmpeg/utils";
import { BaseProcess } from "./baseProcess";

export type LoudnormTwoPassOptions = {
	input: string;
	output: string;
	globalSettings: string[];
	trackSettings: readonly string[];
	gate: ValidatedAudioOptions;
	signal: AbortSignal;
};

export class TwoPassProcessManager extends BaseProcess {
	/**
	 * Runs the loudnorm analysis pass, then the application pass.
	 *
	 * @param options - Paths, argv fragments, validated gate and abort signal.
	 * @throws When aborted before the analysis pass, aborted between the
	 *   passes, or when a pass or the stats decode fails.
	 */
	async run(options: LoudnormTwoPassOptions): Promise<void> {
		const { input, output, globalSettings, trackSettings, gate, signal } =
			options;

		if (signal.aborted) {
			throw new Error("Processing aborted before start");
		}

		// First pass: measure loudness
		const firstPassFilter = buildLoudnormFirstPassOptions(gate);
		const firstPassArgs = [
			...globalSettings,
			"-i",
			input,
			...firstPassFilter,
			"-f",
			"null",
			"-",
		];
		// Run first pass
		await this.runProcessing(firstPassArgs);

		if (signal.aborted) {
			throw new Error("Processing aborted between loudnorm passes");
		}

		const stats = parseLoudnormStats(this.stderrData);
		const secondPassArgs = [
			...globalSettings,
			"-i",
			input,
			...buildLoudnormSecondPassOptions(gate, stats),
			...trackSettings,
			output,
		];

		// run second pass
		await this.runProcessing(secondPassArgs);
	}
}
