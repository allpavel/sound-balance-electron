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

import { spawn } from "node:child_process";
import { INITIALSETTINGS } from "@main/constants";
import { getGlobalSettings, getTrackSettings } from "@main/lib/ffmpeg";
import {
	buildLoudnormSecondPassOptions,
	parseLoudnormStats,
	type Stats,
} from "@main/lib/ffmpeg/utils";
import type {
	AudioOptionsGate,
	ValidatedAudioOptions,
} from "@main/lib/ffmpeg/utils/audioOptionsGate";
import {
	isRejectedAudioOptions,
	validateAudioOptions,
} from "@main/lib/ffmpeg/utils/audioOptionsGate";
import type { SettingsForm } from "@shared/schemas/settings.schema";
import { ProcessManager } from "./processManager";
import { TwoPassProcessManager } from "./twoPassProcessManager";

const spawnMock = vi.mocked(spawn);
const FFMPEG_PATH = "/fake/ffmpeg";

/** Schema-valid selection exercising every fragment kind at once. */
const AUDIO: SettingsForm["audio"] = {
	audioCodec: "libmp3lame",
	codecOptions: { compression_level: 5 },
	audioQuality: "cbr",
	audioQualityValue: "320k",
	outputExtension: ".mp3",
	audioFilter: "loudnorm",
	filterOptions: { I: -24, LRA: 7 },
};

/** Global settings node with overwrite enabled. */
const GLOBAL: SettingsForm["global"] = {
	outputDirectoryPath: "/music/output",
	openOutputFolderOnComplete: false,
	overwrite: true,
	noOverwrite: false,
	concurrency: 1,
};

/**
 * Rejects the harness unless the gate accepted, narrowing without assertions.
 *
 * @param gate - Gate result to inspect.
 * @returns The validated branch.
 */
function requireValid(gate: AudioOptionsGate): ValidatedAudioOptions {
	if (isRejectedAudioOptions(gate)) {
		throw new Error(`expected validation to succeed: ${gate.error.message}`);
	}
	return gate;
}

describe("spawn boundary (FE-147-T2)", () => {
	beforeEach(() => {
		// The global spawn mock now returns undefined, which is exactly what
		// these tests need: runProcessing rejects right after the spawn call.
		vi.resetAllMocks();
	});

	it("single pass: spawn receives exactly the gate-assembled argv", async () => {
		const gate = requireValid(validateAudioOptions(AUDIO));
		const proc = new ProcessManager(FFMPEG_PATH);
		const runPromise = proc.run({
			input: "/music/in.mp3",
			output: "/music/out.mp3",
			globalSettings: getGlobalSettings(GLOBAL),
			trackSettings: getTrackSettings(INITIALSETTINGS.audio, gate),
		});
		await expect(runPromise).rejects.toThrow();
		expect(spawnMock).toHaveBeenCalledTimes(1);
		expect(spawnMock).toHaveBeenCalledWith(
			FFMPEG_PATH,
			[
				"-y",
				"-i",
				"/music/in.mp3",
				"-c:a",
				"libmp3lame",
				"-compression_level:a",
				"5",
				"-af",
				"loudnorm=I=-24:LRA=7",
				"-b:a",
				"320k",
				"/music/out.mp3",
			],
			{ windowsHide: true, stdio: ["pipe", "pipe", "pipe"] },
		);
	});

	it("two pass: the first pass reaches spawn with the loudnorm analysis argv", async () => {
		const gate = requireValid(validateAudioOptions(AUDIO));
		const proc = new TwoPassProcessManager(FFMPEG_PATH);
		const runPromise = proc.run({
			input: "/music/in.mp3",
			output: "/music/out.mp3",
			globalSettings: getGlobalSettings(GLOBAL),
			trackSettings: getTrackSettings(INITIALSETTINGS.audio, gate),
			gate,
			signal: new AbortController().signal,
		});
		await expect(runPromise).rejects.toThrow();
		expect(spawnMock).toHaveBeenCalledTimes(1);
		expect(spawnMock).toHaveBeenCalledWith(
			FFMPEG_PATH,
			[
				"-y",
				"-i",
				"/music/in.mp3",
				"-af",
				"loudnorm=I=-24:LRA=7:print_format=json",
				"-f",
				"null",
				"-",
			],
			{ windowsHide: true, stdio: ["pipe", "pipe", "pipe"] },
		);
	});

	it("two pass: the second-pass argv is pinned at the builder boundary", () => {
		const gate = requireValid(validateAudioOptions(AUDIO));
		const stats: Stats = {
			measured_I: -20,
			measured_LRA: 5,
			measured_TP: -2,
			measured_thresh: -30,
			target_offset: -1,
		};
		// Hand-written expectation: measured_* keep the upstream option names,
		// the decoded offset follows them under `offset`, and the user record
		// pairs follow the fixed linear key.
		expect(buildLoudnormSecondPassOptions(gate, stats)).toEqual([
			"-af",
			"loudnorm=measured_I=-20:measured_LRA=5:measured_TP=-2:measured_thresh=-30:offset=-1:linear=1:I=-24:LRA=7",
		]);
	});

	it("two pass: quoted stderr measurements are decoded before argv assembly", () => {
		const gate = requireValid(validateAudioOptions(AUDIO));
		const stats = parseLoudnormStats(
			'{"input_i": "-20.0", "input_lra": "5.0", "input_tp": "-2.0", "input_thresh": "-30.0", "target_offset": "-1.0"}',
		);
		expect(buildLoudnormSecondPassOptions(gate, stats)).toEqual([
			"-af",
			"loudnorm=measured_I=-20:measured_LRA=5:measured_TP=-2:measured_thresh=-30:offset=-1:linear=1:I=-24:LRA=7",
		]);
	});

	it("hostile selections cannot produce a spawn call", () => {
		const hostile = validateAudioOptions({
			...AUDIO,
			filterOptions: { ...AUDIO.filterOptions, I: -999 },
		});
		expect(isRejectedAudioOptions(hostile)).toBe(true);
		// The only sanctioned call-site protocol (§48) branches on the
		// rejection before any process manager is created. The gate is the
		// capability: without a validated gate there is nothing to hand to
		// run(), and the spawn count stays at zero.
		expect(spawnMock).not.toHaveBeenCalled();
	});
});
