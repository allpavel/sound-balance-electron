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

import { MAX_OPTION_RECORD_KEYS } from "@shared/constants";
import type { SettingsForm } from "@shared/schemas/settings.schema";
import { getValidSettings } from "@tests/factories";
import { type DeepPartial, hasIssueWithPath } from "@tests/utils";
import type {
	AudioOptionsGate,
	ValidatedAudioOptions,
} from "./audioOptionsGate";
import {
	isRejectedAudioOptions,
	validateAudioOptions,
} from "./audioOptionsGate";

/**
 * Builds a validated audio-options gate from a settings patch.
 *
 * @param audioPatch - Deep-merged patch over the factory's schema-valid audio
 *   node (the same patch shape {@link getValidSettings} accepts for `audio`).
 *   Required on purpose: `deepMerge` replaces a key whole when the override
 *   value is `undefined`, so an omitted patch would corrupt the audio node
 *   instead of leaving the factory defaults in place.
 * @returns The validated gate.
 * @throws When the patched audio node is not schema-valid.
 */
export function getValidatedAudioOptions(
	audioPatch: DeepPartial<SettingsForm["audio"]>,
): ValidatedAudioOptions {
	const gate = validateAudioOptions(
		getValidSettings({ audio: audioPatch }).audio,
	);
	if (isRejectedAudioOptions(gate)) {
		throw new Error(`test fixture must validate: ${gate.error.message}`);
	}
	return gate;
}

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

/** Schema-valid loudnorm/MP3 selection with one option of each kind. */
const AUDIO: SettingsForm["audio"] = {
	audioCodec: "libmp3lame",
	codecOptions: { compression_level: 5 },
	audioQuality: "auto",
	audioQualityValue: "auto",
	outputExtension: ".mp3",
	audioFilter: "loudnorm",
	filterOptions: { I: -24, LRA: 7 },
};

describe("audioOptionsGate — serialization", () => {
	it("serializes a catalogued selection with :a codec pairs", () => {
		const gate = requireValid(validateAudioOptions(AUDIO));
		expect(gate.fragments.filterArg).toBe("loudnorm=I=-24:LRA=7");
		expect(gate.fragments.filterPairs).toEqual(["I=-24", "LRA=7"]);
		expect(gate.fragments.codecOptionArgs).toEqual([
			"-compression_level:a",
			"5",
		]);
	});

	it("renders text and switch options in record insertion order", () => {
		const gate = requireValid(
			validateAudioOptions({
				...AUDIO,
				audioFilter: "adelay",
				filterOptions: { delays: "1000", all: true },
			}),
		);
		expect(gate.fragments.filterArg).toBe("adelay=delays=1000:all=true");
		expect(gate.fragments.codecOptionArgs).toEqual([
			"-compression_level:a",
			"5",
		]);
	});

	it("emits the bare filter name when the record is empty", () => {
		const gate = requireValid(
			validateAudioOptions({ ...AUDIO, filterOptions: {} }),
		);
		expect(gate.fragments.filterArg).toBe("loudnorm");
		expect(gate.fragments.filterPairs).toEqual([]);
	});

	it("emits no fragments for stream copy without a filter", () => {
		const gate = requireValid(
			validateAudioOptions({
				audioCodec: "copy",
				codecOptions: {},
				audioQuality: "auto",
				audioQualityValue: "auto",
				outputExtension: ".mp3",
				audioFilter: "",
				filterOptions: {},
			}),
		);
		expect(gate.fragments.filterArg).toBeNull();
		expect(gate.fragments.filterPairs).toEqual([]);
		expect(gate.fragments.codecOptionArgs).toEqual([]);
	});

	it("exposes the parsed node for selection decisions", () => {
		const gate = requireValid(validateAudioOptions(AUDIO));
		expect(gate.audio.audioCodec).toBe("libmp3lame");
		expect(gate.audio.audioQualityValue).toBe("auto");
	});
});

describe("audioOptionsGate — injection fixtures are rejected", () => {
	const oversizedRecord = Object.fromEntries(
		Array.from(
			{ length: MAX_OPTION_RECORD_KEYS + 1 },
			(_, index): [string, number] => [`key${index}`, index],
		),
	);

	// DeepPartial keeps every fixture statically typed against the real
	// settings shape; hostile *values* (metacharacter strings) are strings
	// and remain type-correct — the schema is the device under test.
	const HOSTILE_FIXTURES: readonly [
		string,
		DeepPartial<SettingsForm["audio"]>,
	][] = [
		[
			"option separator in text value",
			{ audioFilter: "adelay", filterOptions: { delays: "1000:all=1" } },
		],
		[
			"filter-chain separator in text value",
			{ audioFilter: "adelay", filterOptions: { delays: "1000,adeclick" } },
		],
		[
			"graph separator in text value",
			{ audioFilter: "adelay", filterOptions: { delays: "1000;rm -rf /" } },
		],
		[
			"pad label in text value",
			{ audioFilter: "adelay", filterOptions: { delays: "1000[a]" } },
		],
		[
			"quote in text value",
			{ audioFilter: "adelay", filterOptions: { delays: "1000'" } },
		],
		[
			"unknown option key",
			{ audioFilter: "loudnorm", filterOptions: { bogus: 1 } },
		],
		[
			"inherited prototype key",
			{ audioFilter: "loudnorm", filterOptions: { constructor: 1 } },
		],
		[
			"out-of-range numeric value",
			{ audioFilter: "loudnorm", filterOptions: { I: -999 } },
		],
		[
			"unknown encoder option key",
			{ audioCodec: "libmp3lame", codecOptions: { bit: 8 } },
		],
		[
			"out-of-range encoder value",
			{ audioCodec: "libmp3lame", codecOptions: { compression_level: 99 } },
		],
		[
			"oversized option record",
			{ audioFilter: "loudnorm", filterOptions: oversizedRecord },
		],
	];

	it.each(HOSTILE_FIXTURES)("%s — rejected", (_label, patch) => {
		const gate = validateAudioOptions({
			...getValidSettings().audio,
			...patch,
		});
		expect(isRejectedAudioOptions(gate)).toBe(true);
	});

	it("fails identically on repeated parses of the same hostile record", () => {
		const first = validateAudioOptions({
			...getValidSettings().audio,
			audioFilter: "loudnorm",
			filterOptions: { I: -999 },
		});
		const second = validateAudioOptions({
			...getValidSettings().audio,
			audioFilter: "loudnorm",
			filterOptions: { I: -999 },
		});
		if (!isRejectedAudioOptions(first) || !isRejectedAudioOptions(second)) {
			throw new Error(
				"unreachable — the gate must reject an out-of-range value",
			);
		}
		expect(first.error.issues).toEqual(second.error.issues);
	});

	it.each([
		["null", null],
		["string", "loudnorm"],
		["number", 42],
	])("rejects non-object input (%s)", (_label, payload) => {
		const gate = validateAudioOptions(payload);
		expect(isRejectedAudioOptions(gate)).toBe(true);
	});

	it("reports exactly one issue for an oversized record at the record path", () => {
		const gate = validateAudioOptions({
			...getValidSettings().audio,
			audioFilter: "loudnorm",
			filterOptions: oversizedRecord,
		});
		if (!isRejectedAudioOptions(gate)) {
			throw new Error(
				"unreachable — the expect above narrows to the rejection",
			);
		}
		expect(gate.error.issues).toHaveLength(1);
		expect(hasIssueWithPath(gate.error.issues, ["filterOptions"])).toBe(true);
	});
});
