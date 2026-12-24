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

import { getValidatedAudioOptions, type Stats } from "@main/lib/ffmpeg/utils";
import {
	buildLoudnormFirstPassOptions,
	buildLoudnormSecondPassOptions,
} from "@main/lib/ffmpeg/utils/buildLoudnormOptions";
import { BaseProcess } from "./baseProcess";
import { TwoPassProcessManager } from "./twoPassProcessManager";

vi.mock("@main/lib/ffmpeg/utils/buildLoudnormOptions", () => ({
	buildLoudnormFirstPassOptions: vi.fn(),
	buildLoudnormSecondPassOptions: vi.fn(),
}));

class TestTwoPassProcessManager extends TwoPassProcessManager {
	/**
	 * Seeds the stderr buffer the manager reads after the analysis pass.
	 *
	 * @param data - Raw stderr text handed to the parser.
	 */
	seedStderr(data: string): void {
		this.stderrData = data;
	}

	/**
	 * Widens the protected spawn wrapper so it can be spied on with full types.
	 *
	 * @param args - FFmpeg argv for one pass.
	 * @returns The base implementation's promise.
	 */
	public override runProcessing(args: string[]): Promise<void> {
		return super.runProcessing(args);
	}
}

/**
 * Creates a manager whose spawn wrapper is stubbed.
 *
 * @returns The instance and its typed `runProcessing` spy.
 */
function createManager() {
	const manager = new TestTwoPassProcessManager();
	const runProcessingSpy = vi
		.spyOn(manager, "runProcessing")
		.mockResolvedValue(undefined);
	return { manager, runProcessingSpy };
}

describe("TwoPassProcessManager", () => {
	let tpm: TestTwoPassProcessManager;
	let runProcessingSpy: ReturnType<typeof createManager>["runProcessingSpy"];

	const stderrData =
		'{"input_i": "-20.0", "input_lra": "5.0", "input_tp": "-2.0", "input_thresh": "-30.0", "target_offset": "-1.0"}';

	const EXPECTED_STATS: Stats = {
		measured_I: -20,
		measured_LRA: 5,
		measured_TP: -2,
		measured_thresh: -30,
		target_offset: -1,
	};

	const baseOptions = {
		input: "input.flac",
		output: "output.mp3",
		globalSettings: ["-y", "-loglevel", "error"],
		trackSettings: ["-codec:a", "libmp3lame"],
		gate: getValidatedAudioOptions({
			audioFilter: "loudnorm",
			filterOptions: { linear: true, I: -16 },
		}),
		signal: new AbortController().signal,
	};

	const mockstderrData = (stderr: string) =>
		runProcessingSpy.mockImplementationOnce(async () => {
			tpm.seedStderr(stderr);
		});

	beforeEach(() => {
		vi.clearAllMocks();
		const created = createManager();
		tpm = created.manager;
		runProcessingSpy = created.runProcessingSpy;
		vi.mocked(buildLoudnormFirstPassOptions).mockReturnValue([
			"-af",
			"loudnorm=print_format=json",
		]);
		vi.mocked(buildLoudnormSecondPassOptions).mockReturnValue([
			"-af",
			"loudnorm=measured...",
		]);
	});

	describe("run", () => {
		it("should build and execute first pass args in the correct order", async () => {
			mockstderrData(stderrData);
			await tpm.run(baseOptions);
			expect(buildLoudnormFirstPassOptions).toHaveBeenCalledWith(
				baseOptions.gate,
			);
			expect(buildLoudnormFirstPassOptions).toHaveBeenCalledTimes(1);
			expect(runProcessingSpy).toHaveBeenNthCalledWith(1, [
				"-y",
				"-loglevel",
				"error",
				"-i",
				"input.flac",
				"-af",
				"loudnorm=print_format=json",
				"-f",
				"null",
				"-",
			]);
		});

		it("should build and execute second pass args in the correct order", async () => {
			mockstderrData(stderrData);
			await tpm.run(baseOptions);
			expect(runProcessingSpy).toHaveBeenNthCalledWith(2, [
				"-y",
				"-loglevel",
				"error",
				"-i",
				baseOptions.input,
				"-af",
				"loudnorm=measured...",
				"-codec:a",
				"libmp3lame",
				baseOptions.output,
			]);
		});

		it("should  pass extracted stats to buildLoudnormSecondPassOptions", async () => {
			mockstderrData(stderrData);
			await tpm.run(baseOptions);
			expect(buildLoudnormSecondPassOptions).toHaveBeenCalledWith(
				baseOptions.gate,
				EXPECTED_STATS,
			);
		});

		it("should handle empty global and track settings arrays", async () => {
			mockstderrData(stderrData);
			await tpm.run({ ...baseOptions, globalSettings: [], trackSettings: [] });
			expect(runProcessingSpy).toHaveBeenNthCalledWith(1, [
				"-i",
				baseOptions.input,
				"-af",
				"loudnorm=print_format=json",
				"-f",
				"null",
				"-",
			]);
			expect(runProcessingSpy).toHaveBeenNthCalledWith(2, [
				"-i",
				baseOptions.input,
				"-af",
				"loudnorm=measured...",
				baseOptions.output,
			]);
		});
	});

	describe("run - abort signal", () => {
		it.each([
			["complete summary", stderrData],
			["unusable stderr", "No stats"],
		])(
			"rejects between the passes when aborted during pass 1 (%s)",
			async (_label, stderr) => {
				const controller = new AbortController();
				const pass1 = Promise.withResolvers<void>();
				runProcessingSpy.mockImplementationOnce(() => pass1.promise);

				const runPromise = tpm.run({
					...baseOptions,
					signal: controller.signal,
				});
				controller.abort();
				tpm.seedStderr(stderr);
				pass1.resolve();

				await expect(runPromise).rejects.toThrow(
					"Processing aborted between loudnorm passes",
				);
				expect(runProcessingSpy).toHaveBeenCalledTimes(1);
				expect(buildLoudnormSecondPassOptions).not.toHaveBeenCalled();
			},
		);
	});

	describe("run - stats extraction", () => {
		it("should extract stats from stderr output", async () => {
			const stderr = `
                loudnorm target: I=-16.0 LUFS
                Progress... frame=100
                ${stderrData}
                Conversion finished!
            `;
			mockstderrData(stderr);
			await tpm.run(baseOptions);
			expect(buildLoudnormSecondPassOptions).toHaveBeenCalledWith(
				baseOptions.gate,
				EXPECTED_STATS,
			);
		});

		it("should fallback to measured_* keys if input_* keys are missing", async () => {
			const stderr = `{
					"measured_I": "-20.0",
					"measured_LRA": "5.0",
					"measured_TP": "-2.0",
					"measured_thresh": "-30.0",
					"measured_offset": "-1.0"
				}`;
			mockstderrData(stderr);
			await tpm.run(baseOptions);
			expect(buildLoudnormSecondPassOptions).toHaveBeenCalledWith(
				baseOptions.gate,
				EXPECTED_STATS,
			);
		});

		it("should reject if JSON stats block is not found", async () => {
			mockstderrData("No stats");
			await expect(tpm.run(baseOptions)).rejects.toThrow(
				"Could not find loudnorm stats in stderr output",
			);
			expect(runProcessingSpy).toHaveBeenCalledTimes(1);
			expect(buildLoudnormSecondPassOptions).not.toHaveBeenCalled();
		});

		it("should reject if JSON stats block is malformed", async () => {
			mockstderrData('{ "input_i": "-20.0", invalid json }');
			await expect(tpm.run(baseOptions)).rejects.toThrow(
				/Failed to parse loudnorm stats/,
			);
			expect(runProcessingSpy).toHaveBeenCalledTimes(1);
			expect(buildLoudnormSecondPassOptions).not.toHaveBeenCalled();
		});
	});

	describe("run - error handling", () => {
		it("should throw if first pass fails", async () => {
			const errorMessage = "First pass failed";
			runProcessingSpy.mockRejectedValueOnce(new Error(errorMessage));
			await expect(tpm.run(baseOptions)).rejects.toThrow(errorMessage);
		});

		it("should throw if second pass fails", async () => {
			const errorMessage = "Second pass failed";
			mockstderrData(stderrData);
			runProcessingSpy.mockRejectedValueOnce(new Error(errorMessage));
			await expect(tpm.run(baseOptions)).rejects.toThrow(errorMessage);
		});

		it("should throw if stats extraction fails", async () => {
			mockstderrData("No stats");
			await expect(tpm.run(baseOptions)).rejects.toThrow(
				"Could not find loudnorm stats in stderr output",
			);
		});
	});

	describe("kill", () => {
		it("should call super.kill (inherited from BaseProcess)", () => {
			const superKillSpy = vi
				.spyOn(BaseProcess.prototype, "kill")
				.mockImplementation(() => {});
			tpm.kill("SIGTERM");
			expect(superKillSpy).toHaveBeenCalledWith("SIGTERM");
		});
	});

	describe("run - stats validation", () => {
		it("rejects an incomplete summary and never starts the second pass", async () => {
			mockstderrData('{"input_i": "-20.0"}');
			await expect(tpm.run(baseOptions)).rejects.toThrow(
				/Invalid loudnorm stats/,
			);
			expect(runProcessingSpy).toHaveBeenCalledTimes(1);
			expect(buildLoudnormSecondPassOptions).not.toHaveBeenCalled();
		});

		it("rejects a measurement carrying filtergraph syntax", async () => {
			mockstderrData(
				'{"input_i": "-20:linear=0", "input_lra": "5.0", "input_tp": "-2.0", "input_thresh": "-30.0", "target_offset": "-1.0"}',
			);
			await expect(tpm.run(baseOptions)).rejects.toThrow(
				/Invalid loudnorm stats/,
			);
			expect(runProcessingSpy).toHaveBeenCalledTimes(1);
			expect(buildLoudnormSecondPassOptions).not.toHaveBeenCalled();
		});

		it("rejects a non-finite measurement", async () => {
			mockstderrData(
				'{"input_i": "-inf", "input_lra": "5.0", "input_tp": "-2.0", "input_thresh": "-30.0", "target_offset": "-1.0"}',
			);
			await expect(tpm.run(baseOptions)).rejects.toThrow(
				/Invalid loudnorm stats/,
			);
			expect(runProcessingSpy).toHaveBeenCalledTimes(1);
			expect(buildLoudnormSecondPassOptions).not.toHaveBeenCalled();
		});
	});
});
