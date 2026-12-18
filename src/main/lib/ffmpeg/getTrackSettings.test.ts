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

import type { SettingsForm } from "@/src/shared/schemas/settings.schema";
import { getTrackSettings } from "./getTrackSettings";
import { getValidatedAudioOptions } from "./utils";

/** Baseline the codec diff is taken against. */
const INITIAL_AUDIO: SettingsForm["audio"] = {
	audioCodec: "copy",
	codecOptions: {},
	audioQuality: "auto",
	audioQualityValue: "auto",
	outputExtension: ".mp3",
	audioFilter: "",
	filterOptions: {},
};

/** Complete changed-selection node, so no expectation depends on defaults. */
const CHANGED_AUDIO: SettingsForm["audio"] = {
	audioCodec: "libmp3lame",
	codecOptions: { compression_level: 5, reservoir: true },
	audioQuality: "cbr",
	audioQualityValue: "128k",
	outputExtension: ".mp3",
	audioFilter: "loudnorm",
	filterOptions: { I: -24 },
};

describe("getTrackSettings", () => {
	it("returns no args when the selection equals the initial baseline", () => {
		expect(
			getTrackSettings(INITIAL_AUDIO, getValidatedAudioOptions(INITIAL_AUDIO)),
		).toEqual([]);
	});

	it("adds codec arguments when the codec changes", () => {
		const result = getTrackSettings(
			INITIAL_AUDIO,
			getValidatedAudioOptions({
				audioCodec: "libmp3lame",
				codecOptions: { compression_level: 5 },
			}),
		);
		expect(result).toEqual(["-c:a", "libmp3lame", "-compression_level:a", "5"]);
	});

	it("adds no codec arguments when the codec equals the initial codec", () => {
		const result = getTrackSettings(
			INITIAL_AUDIO,
			getValidatedAudioOptions(INITIAL_AUDIO),
		);
		expect(result).toEqual([]);
	});

	it("renders switch codec options as true/false (was 1/0 before the gate)", () => {
		const result = getTrackSettings(
			INITIAL_AUDIO,
			getValidatedAudioOptions({
				audioCodec: "libmp3lame",
				codecOptions: { reservoir: false },
			}),
		);
		expect(result).toEqual(["-c:a", "libmp3lame", "-reservoir:a", "false"]);
	});

	it("adds filter arguments when a filter is set", () => {
		const result = getTrackSettings(
			INITIAL_AUDIO,
			getValidatedAudioOptions({
				audioCodec: "copy",
				codecOptions: {},
				audioFilter: "loudnorm",
				filterOptions: { I: -24 },
			}),
		);
		expect(result).toEqual(["-af", "loudnorm=I=-24"]);
	});

	it("adds no filter arguments when no filter is set", () => {
		const result = getTrackSettings(
			INITIAL_AUDIO,
			getValidatedAudioOptions(INITIAL_AUDIO),
		);
		expect(result).toEqual([]);
	});

	it("adds quality arguments for CBR", () => {
		const result = getTrackSettings(
			INITIAL_AUDIO,
			getValidatedAudioOptions({
				audioCodec: "copy",
				codecOptions: {},
				audioFilter: "",
				filterOptions: {},
				audioQuality: "cbr",
				audioQualityValue: "320k",
			}),
		);
		expect(result).toEqual(["-b:a", "320k"]);
	});

	it("adds quality arguments for VBR", () => {
		const result = getTrackSettings(
			INITIAL_AUDIO,
			getValidatedAudioOptions({
				audioCodec: "copy",
				codecOptions: {},
				audioFilter: "",
				filterOptions: {},
				audioQuality: "vbr",
				audioQualityValue: "4",
			}),
		);
		expect(result).toEqual(["-q:a", "4"]);
	});

	it("handles combined changes in the historical order", () => {
		const result = getTrackSettings(
			INITIAL_AUDIO,
			getValidatedAudioOptions(CHANGED_AUDIO),
		);
		expect(result).toEqual([
			"-c:a",
			"libmp3lame",
			"-compression_level:a",
			"5",
			"-reservoir:a",
			"true",
			"-af",
			"loudnorm=I=-24",
			"-b:a",
			"128k",
		]);
	});
});
