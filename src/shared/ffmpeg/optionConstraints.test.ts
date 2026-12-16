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
import { ENCODER_CATALOG, FILTER_CATALOG } from "@shared/ffmpeg/optionCatalog";
import {
	type AudioEncoderConfig,
	type AudioFilterConfig,
	type FilterOption,
	type SettingsForm,
	strictSettingsSchema,
} from "@shared/schemas/settings.schema";
import { safeParseSettings } from "@shared/validators";
import { getValidSettings } from "@tests/factories";
import {
	expectFailure,
	expectSuccess,
	hasIssueWithDotPath,
	hasIssueWithPath,
} from "@tests/utils";

// The device under test: the production audio union with the refinement
// already attached. Parsing this node runs refineAudioOptions with a real ctx.
const audioSchemaNode = strictSettingsSchema.shape.audio;

const UNKNOWN_OPTION_MESSAGE = "Unknown option for the selected codec/filter";
const EMPTY_OPTIONS_MESSAGE =
	"Options must be empty: no option catalog exists for the selected codec/filter";

/** Shape-valid baseline; overrides violate catalog semantics, not the shape gate. */
const baseAudio: SettingsForm["audio"] = {
	audioCodec: "libmp3lame",
	codecOptions: {},
	audioQuality: "vbr",
	audioQualityValue: "4",
	outputExtension: ".mp3",
	audioFilter: "loudnorm",
	filterOptions: {},
};

/**
 * Parses the baseline audio selection with typed overrides.
 *
 * @param overrides - Catalog-semantic violations (shape stays valid).
 * @returns The raw Zod parse result for issue-level assertions.
 */
function parseAudio(overrides: Partial<SettingsForm["audio"]> = {}) {
	return audioSchemaNode.safeParse({ ...baseAudio, ...overrides });
}

/**
 * Projects a catalog entry's options to `{ label: defaultValue }`.
 *
 * @param config - Trusted catalog entry.
 * @returns The default-valued option record.
 */
function defaultOptionsOf(
	config: AudioFilterConfig | AudioEncoderConfig,
): Record<string, string | number | boolean> {
	return Object.fromEntries(
		config.options.map((option): [string, string | number | boolean] => [
			option.label,
			option.defaultValue,
		]),
	);
}

/**
 * Enumerates values the catalog declares legal for one option.
 * Independent oracle: deliberately re-projects select entries here rather
 * than reusing the implementation's helper (avoids a tautological test).
 *
 * @param option - Trusted catalog option spec.
 * @returns Legal values to pin acceptance for.
 */
function legalValuesOf(option: FilterOption): (string | number | boolean)[] {
	switch (option.type) {
		case "number":
			return [option.min, option.max, option.defaultValue];
		case "switch":
			return [true, false];
		case "select":
			return option.options.map((entry) =>
				typeof entry === "string" ? entry : entry.value,
			);
		case "text":
			return [option.defaultValue];
	}
}

// Object.entries widens keys to string and values to `T | undefined`;
// the type predicate narrows without an assertion.
const filterEntries = Object.entries(FILTER_CATALOG).filter(
	(entry): entry is [string, AudioFilterConfig] => entry[1] !== undefined,
);
const encoderEntries = Object.entries(ENCODER_CATALOG).filter(
	(entry): entry is [string, AudioEncoderConfig] => entry[1] !== undefined,
);

describe("refineAudioOptions (via the real audio schema node)", () => {
	describe("empty-options policy", () => {
		it("accepts empty records for any catalogued selection", () => {
			expectSuccess(parseAudio());
		});

		const policyPatches: ReadonlyArray<
			readonly [string, Partial<SettingsForm["audio"]>]
		> = [
			["copy codec", { audioCodec: "copy", codecOptions: { b: "128k" } }],
			["no filter", { audioFilter: "", filterOptions: { I: -24 } }],
			[
				"uncataloged filter",
				{ audioFilter: "volume", filterOptions: { x: 1 } },
			],
			[
				"uncataloged filter (highpass)",
				{ audioFilter: "highpass", filterOptions: { x: 1 } },
			],
		];

		it.each(policyPatches)("requires empty options for %s", (_label, patch) => {
			const issues = expectFailure(parseAudio(patch));
			const field =
				patch.codecOptions !== undefined ? "codecOptions" : "filterOptions";
			expect(hasIssueWithPath(issues, [field])).toBe(true);
			expect(issues.some((i) => i.message === EMPTY_OPTIONS_MESSAGE)).toBe(
				true,
			);
		});

		it.each([
			["copy", { audioCodec: "copy", codecOptions: {} }],
			["no filter", { audioFilter: "", filterOptions: {} }],
			["uncataloged filter", { audioFilter: "volume", filterOptions: {} }],
		] as const satisfies ReadonlyArray<
			readonly [string, Partial<SettingsForm["audio"]>]
		>)("accepts empty options for %s", (_label, patch) => {
			expectSuccess(parseAudio(patch));
		});
	});

	describe("unknown keys and prototype safety", () => {
		it("rejects an unknown filter option at the exact key path", () => {
			const issues = expectFailure(parseAudio({ filterOptions: { evil: 1 } }));
			expect(hasIssueWithPath(issues, ["filterOptions", "evil"])).toBe(true);
		});

		it("rejects an unknown codec option at the exact key path", () => {
			const issues = expectFailure(
				parseAudio({ codecOptions: { notAnOption: "x" } }),
			);
			expect(hasIssueWithPath(issues, ["codecOptions", "notAnOption"])).toBe(
				true,
			);
		});

		// `constructor`/`toString`/`hasOwnProperty` exist on Object.prototype;
		// the find-based spec lookup must never match them. (`__proto__` is
		// special-cased by object/record parsers and is not a reliable fixture.)
		it.each(["constructor", "toString", "hasOwnProperty"])(
			"rejects inherited-member key %s as unknown",
			(key) => {
				const issues = expectFailure(
					parseAudio({ filterOptions: { [key]: "x" } }),
				);
				expect(hasIssueWithPath(issues, ["filterOptions", key])).toBe(true);
				expect(issues.some((i) => i.message === UNKNOWN_OPTION_MESSAGE)).toBe(
					true,
				);
			},
		);

		it("never echoes the offending key in the message (path carries it)", () => {
			const hostileKey = "evil\u001b[31m";
			const issues = expectFailure(
				parseAudio({ filterOptions: { [hostileKey]: 1 } }),
			);
			const issue = issues.find(
				(i) => Array.isArray(i.path) && i.path[0] === "filterOptions",
			);
			expect(issue?.message).toBe(UNKNOWN_OPTION_MESSAGE);
			expect(issue?.message).not.toContain("evil");
		});
	});

	describe("number options", () => {
		it.each([-24, -70, -5, -24.5])(
			"accepts loudnorm.I = %s (range and boundaries)",
			(value) => {
				expectSuccess(parseAudio({ filterOptions: { I: value } }));
			},
		);

		const invalidNumbers: ReadonlyArray<
			readonly [string, string | number | boolean]
		> = [
			["string carrying a payload", "-24:TP=0"],
			["plain string", "-24"],
			["boolean", true],
			["NaN", Number.NaN],
			["Infinity", Number.POSITIVE_INFINITY],
			["-Infinity", Number.NEGATIVE_INFINITY],
			["above max", -4],
			["below min", -71],
		];

		it.each(invalidNumbers)("rejects loudnorm.I with %s", (_label, value) => {
			const issues = expectFailure(parseAudio({ filterOptions: { I: value } }));
			expect(hasIssueWithPath(issues, ["filterOptions", "I"])).toBe(true);
		});

		it("enforces per-encoder ranges (compression_level)", () => {
			expectSuccess(parseAudio({ codecOptions: { compression_level: 9 } }));
			expectFailure(parseAudio({ codecOptions: { compression_level: 10 } }));
		});
	});

	describe("switch options", () => {
		it.each([true, false])("accepts loudnorm.linear = %s", (value) => {
			expectSuccess(parseAudio({ filterOptions: { linear: value } }));
		});

		it.each([
			["string", "true"],
			["string with payload", "true:TP=0"],
			["number 1", 1],
			["number 0", 0],
		] as const)("rejects loudnorm.linear with %s", (_label, value) => {
			const issues = expectFailure(
				parseAudio({ filterOptions: { linear: value } }),
			);
			expect(hasIssueWithPath(issues, ["filterOptions", "linear"])).toBe(true);
		});
	});

	describe("select options", () => {
		it.each(["128k", "320k", "8k"])(
			"accepts libmp3lame.b member %s",
			(value) => {
				expectSuccess(parseAudio({ codecOptions: { b: value } }));
			},
		);

		it.each([
			["non-member carrying flags", "128k -f null -"],
			["non-member bitrate", "999k"],
			["number", 128],
			["boolean", true],
		] as const)("rejects libmp3lame.b with %s", (_label, value) => {
			const issues = expectFailure(parseAudio({ codecOptions: { b: value } }));
			expect(hasIssueWithPath(issues, ["codecOptions", "b"])).toBe(true);
		});

		it("accepts object-form select values (adenorm.type)", () => {
			expectSuccess(
				parseAudio({ audioFilter: "adenorm", filterOptions: { type: "dc" } }),
			);
			expectSuccess(
				parseAudio({
					audioFilter: "adenorm",
					filterOptions: { type: "pulse" },
				}),
			);
		});

		it("rejects the display label instead of the value (adenorm.type)", () => {
			const issues = expectFailure(
				parseAudio({
					audioFilter: "adenorm",
					filterOptions: { type: "dc - add DC signal" },
				}),
			);
			expect(hasIssueWithPath(issues, ["filterOptions", "type"])).toBe(true);
		});
	});

	describe("free-text patterns", () => {
		describe("adelay.delays", () => {
			it.each([
				"1000",
				"1000|1500",
				"1000.5",
				"1000s",
				"1000S",
				"1000|1500.5|2000S",
				"123456",
				"1000.123",
				"",
			])("accepts %j", (value) => {
				expectSuccess(
					parseAudio({
						audioFilter: "adelay",
						filterOptions: { delays: value },
					}),
				);
			});

			it.each([
				["option separator", "1000:all=1"],
				["filter chain", "1000,adeclick"],
				["graph separator", "1000;adelay"],
				["pad label", "1000[a]"],
				["backslash escape", "1000\\:all"],
				["quote", "1000'"],
				["equals", "1000=1"],
				["trailing pipe", "1000|"],
				["leading pipe", "|1000"],
				["double pipe", "1000||2000"],
				["letters", "abc"],
				["too many digits", "1234567"],
				["too many decimals", "1000.1234"],
				["wrong suffix", "1000x"],
				["negative", "-1000"],
				["trailing space", "1000 "],
				["control character", "1000\u0001"],
			])("rejects %s (%j)", (_label, value) => {
				const issues = expectFailure(
					parseAudio({
						audioFilter: "adelay",
						filterOptions: { delays: value },
					}),
				);
				expect(hasIssueWithPath(issues, ["filterOptions", "delays"])).toBe(
					true,
				);
			});
		});

		describe("aecho.delays", () => {
			it.each(["1000", "1000|1800", "0.5", "9000", ""])(
				"accepts %j",
				(value) => {
					expectSuccess(
						parseAudio({
							audioFilter: "aecho",
							filterOptions: { delays: value },
						}),
					);
				},
			);

			it.each([
				["samples suffix (adelay-only)", "1000S"],
				["seconds suffix (adelay-only)", "1000s"],
				["too many digits", "100000"],
				["option separator", "1000:all=1"],
				["filter chain", "1000,adeclick"],
			])("rejects %s (%j)", (_label, value) => {
				expectFailure(
					parseAudio({
						audioFilter: "aecho",
						filterOptions: { delays: value },
					}),
				);
			});
		});

		describe("aecho.decays", () => {
			it.each(["0.5", "0", "1", "1.0", "0.5|0.3", "0|1", "0.000", "1.000", ""])(
				"accepts %j",
				(value) => {
					expectSuccess(
						parseAudio({
							audioFilter: "aecho",
							filterOptions: { decays: value },
						}),
					);
				},
			);

			it.each([
				["out of range member", "0.5|1.5"],
				["above one", "1.1"],
				["integer above one", "2"],
				["too many decimals", "0.5555"],
				["negative", "-0.5"],
				["option separator", "0.5:all=1"],
				["comma separated", "0.5,0.3"],
			])("rejects %s (%j)", (_label, value) => {
				expectFailure(
					parseAudio({
						audioFilter: "aecho",
						filterOptions: { decays: value },
					}),
				);
			});
		});

		describe("aeval.exprs", () => {
			it.each(["val(0)", "sin(t)", "0.5*val(0)", "val(0)|val(1)", "x^2", ""])(
				"accepts %j",
				(value) => {
					expectSuccess(
						parseAudio({
							audioFilter: "aeval",
							filterOptions: { exprs: value },
						}),
					);
				},
			);

			it.each([
				// Documented limitation: commas are excluded
				// until proper filtergraph escaping lands.
				["multi-arg function (comma)", "if(gt(x,0),x,0)"],
				["option separator", "val(0):channel_layout=stereo"],
				["graph separator", "val(0);adelay"],
				["pad label", "[a]"],
				["backslash", "val(0)\\"],
				["equals", "x=1"],
				["quote", "val(0)'"],
				["control character", "val(0)\u0001"],
				["over length cap", "x".repeat(513)],
			])("rejects %s", (_label, value) => {
				expectFailure(
					parseAudio({ audioFilter: "aeval", filterOptions: { exprs: value } }),
				);
			});

			it("accepts the length cap boundary (512)", () => {
				expectSuccess(
					parseAudio({
						audioFilter: "aeval",
						filterOptions: { exprs: "x".repeat(512) },
					}),
				);
			});
		});

		describe("aeval.channel_layout", () => {
			it.each(["stereo", "mono", "5.1(side)", "same", "FL+FR", ""])(
				"accepts %j",
				(value) => {
					expectSuccess(
						parseAudio({
							audioFilter: "aeval",
							filterOptions: { channel_layout: value },
						}),
					);
				},
			);

			it.each([
				["option separator", "stereo:all=1"],
				["comma", "stereo,mono"],
				["asterisk (not in class)", "stereo*"],
				["over length cap", "x".repeat(65)],
			])("rejects %s (%j)", (_label, value) => {
				expectFailure(
					parseAudio({
						audioFilter: "aeval",
						filterOptions: { channel_layout: value },
					}),
				);
			});
		});

		describe("dynaudnorm.channels", () => {
			it.each(["all", "FL+FR", "0|1", ""])("accepts %j", (value) => {
				expectSuccess(
					parseAudio({
						audioFilter: "dynaudnorm",
						filterOptions: { channels: value },
					}),
				);
			});

			it.each([
				["option separator", "all:coupling=0"],
				["comma", "all,FL"],
				// Parens are legal in channel_layout but NOT in channels —
				// pins that the two rules are distinct.
				["parens (layout-only)", "all(x)"],
				["asterisk", "all*"],
			])("rejects %s (%j)", (_label, value) => {
				expectFailure(
					parseAudio({
						audioFilter: "dynaudnorm",
						filterOptions: { channels: value },
					}),
				);
			});
		});

		describe("dynaudnorm.curve", () => {
			it.each(["x", "x^2", ""])("accepts %j", (value) => {
				expectSuccess(
					parseAudio({
						audioFilter: "dynaudnorm",
						filterOptions: { curve: value },
					}),
				);
			});

			it.each([
				["comma", "x,x"],
				["option separator", "x:x"],
			])("rejects %s (%j)", (_label, value) => {
				expectFailure(
					parseAudio({
						audioFilter: "dynaudnorm",
						filterOptions: { curve: value },
					}),
				);
			});
		});
	});

	describe("issue reporting", () => {
		it("reports one issue per invalid key", () => {
			const issues = expectFailure(
				parseAudio({ filterOptions: { I: "-24", LRA: "7" } }),
			);
			expect(issues).toHaveLength(2);
			expect(hasIssueWithPath(issues, ["filterOptions", "I"])).toBe(true);
			expect(hasIssueWithPath(issues, ["filterOptions", "LRA"])).toBe(true);
		});

		it("reports codec and filter violations independently", () => {
			const issues = expectFailure(
				parseAudio({ codecOptions: { b: "999k" }, filterOptions: { I: -100 } }),
			);
			expect(hasIssueWithPath(issues, ["codecOptions", "b"])).toBe(true);
			expect(hasIssueWithPath(issues, ["filterOptions", "I"])).toBe(true);
		});
	});

	describe("schema cache is keyed by qualified option key", () => {
		// `delays` exists under BOTH adelay and aecho with different patterns.
		// A label-only cache would leak the first-parsed schema into the second.
		it("accepts the samples suffix for adelay but rejects it for aecho", () => {
			expectSuccess(
				parseAudio({
					audioFilter: "adelay",
					filterOptions: { delays: "1000S" },
				}),
			);
			expectFailure(
				parseAudio({
					audioFilter: "aecho",
					filterOptions: { delays: "1000S" },
				}),
			);
		});

		it("does not leak in the reverse parse order either", () => {
			expectFailure(
				parseAudio({
					audioFilter: "aecho",
					filterOptions: { delays: "1000S" },
				}),
			);
			expectSuccess(
				parseAudio({
					audioFilter: "adelay",
					filterOptions: { delays: "1000S" },
				}),
			);
		});

		it("scopes select membership per filter (mode)", () => {
			expectSuccess(
				parseAudio({ audioFilter: "acrusher", filterOptions: { mode: "lin" } }),
			);
			expectFailure(
				parseAudio({
					audioFilter: "acompressor",
					filterOptions: { mode: "lin" },
				}),
			);
		});

		it("scopes option TYPE per encoder (cutoff: number vs select)", () => {
			expectSuccess(
				parseAudio({ audioCodec: "aac", codecOptions: { cutoff: 0 } }),
			);
			expectFailure(
				parseAudio({ audioCodec: "libopus", codecOptions: { cutoff: 0 } }),
			);
			expectSuccess(
				parseAudio({ audioCodec: "libopus", codecOptions: { cutoff: "0" } }),
			);
		});

		it("scopes numeric RANGE per encoder (compression_level)", () => {
			expectSuccess(
				parseAudio({
					audioCodec: "flac",
					codecOptions: { compression_level: 12 },
				}),
			);
			expectFailure(
				parseAudio({
					audioCodec: "libmp3lame",
					codecOptions: { compression_level: 12 },
				}),
			);
		});

		it("returns identical results across repeated parses (cached schemas are stateless)", () => {
			const selection = {
				...baseAudio,
				audioFilter: "adelay",
				filterOptions: { delays: "1000|2000S" },
			};
			expectSuccess(audioSchemaNode.safeParse(selection));
			expectSuccess(audioSchemaNode.safeParse(selection));
		});
	});

	describe("catalog acceptance regression (DoD: all legitimate configs accepted)", () => {
		it.each(filterEntries)(
			"accepts every default and boundary value for filter %s",
			(name, config) => {
				expectSuccess(
					audioSchemaNode.safeParse({
						...baseAudio,
						audioFilter: name,
						filterOptions: defaultOptionsOf(config),
					}),
				);
				for (const option of config.options) {
					for (const value of legalValuesOf(option)) {
						expectSuccess(
							audioSchemaNode.safeParse({
								...baseAudio,
								audioFilter: name,
								filterOptions: { [option.label]: value },
							}),
						);
					}
				}
			},
		);

		it.each(encoderEntries)(
			"accepts every default and boundary value for encoder %s",
			(name, config) => {
				expectSuccess(
					audioSchemaNode.safeParse({
						...baseAudio,
						audioCodec: name,
						codecOptions: defaultOptionsOf(config),
					}),
				);
				for (const option of config.options) {
					for (const value of legalValuesOf(option)) {
						expectSuccess(
							audioSchemaNode.safeParse({
								...baseAudio,
								audioCodec: name,
								codecOptions: { [option.label]: value },
							}),
						);
					}
				}
			},
		);
	});

	describe("normalization integration (safeParseSettings → mapZodIssues)", () => {
		it("surfaces the injection at audio.filterOptions.delays with code custom", () => {
			const settings = getValidSettings();
			const hostile = {
				...settings,
				audio: {
					...settings.audio,
					audioFilter: "adelay",
					filterOptions: { delays: "1000:all=1" },
				},
			};
			const result = safeParseSettings(hostile, { mode: "strict" });
			expect(result.success).toBe(false);
			if (!result.success) {
				expect(
					hasIssueWithDotPath(result.issues, "audio.filterOptions.delays"),
				).toBe(true);
				expect(result.issues.some((i) => i.code === "custom")).toBe(true);
			}
		});

		it("sanitizes hostile option keys in the normalized path and keeps the message generic", () => {
			const settings = getValidSettings();
			const hostile = {
				...settings,
				audio: {
					...settings.audio,
					filterOptions: { "evil\u001b[31m": 1 },
				},
			};
			const result = safeParseSettings(hostile);
			expect(result.success).toBe(false);
			if (!result.success) {
				const issue = result.issues.find((i) =>
					i.pathString.startsWith("audio.filterOptions."),
				);
				expect(issue).toBeDefined();
				expect(issue?.pathString).toContain("\uFFFD");
				expect(issue?.pathString).not.toContain("\u001b");
				expect(issue?.message).toBe(UNKNOWN_OPTION_MESSAGE);
			}
		});
	});

	describe("record-size bound", () => {
		const oversizedRecord = Object.fromEntries(
			Array.from(
				{ length: MAX_OPTION_RECORD_KEYS + 1 },
				(_, index): [string, number] => [`key${index}`, index],
			),
		);

		it("rejects an oversized filter record with a single issue at the record path", () => {
			const issues = expectFailure(
				parseAudio({
					audioFilter: "loudnorm",
					filterOptions: oversizedRecord,
				}),
			);
			expect(issues).toHaveLength(1);
			expect(hasIssueWithPath(issues, ["filterOptions"])).toBe(true);
		});

		it("rejects an oversized codec record with a single issue at the record path", () => {
			const issues = expectFailure(
				parseAudio({ codecOptions: oversizedRecord }),
			);
			expect(issues).toHaveLength(1);
			expect(hasIssueWithPath(issues, ["codecOptions"])).toBe(true);
		});

		it("still reports per-key issues at the bound itself", () => {
			const boundaryRecord = Object.fromEntries(
				Array.from(
					{ length: MAX_OPTION_RECORD_KEYS },
					(_, index): [string, number] => [`key${index}`, index],
				),
			);
			const issues = expectFailure(
				parseAudio({
					audioFilter: "loudnorm",
					filterOptions: boundaryRecord,
				}),
			);
			expect(issues).toHaveLength(MAX_OPTION_RECORD_KEYS);
			expect(hasIssueWithPath(issues, ["filterOptions"])).toBe(false);
		});

		it("fails identically on repeated parses of an oversized record", () => {
			const first = parseAudio({
				audioFilter: "loudnorm",
				filterOptions: oversizedRecord,
			});
			const second = parseAudio({
				audioFilter: "loudnorm",
				filterOptions: oversizedRecord,
			});
			const firstMessages = expectFailure(first).map((issue) => issue.message);
			const secondMessages = expectFailure(second).map(
				(issue) => issue.message,
			);
			expect(firstMessages).toEqual(secondMessages);
		});
	});
});
