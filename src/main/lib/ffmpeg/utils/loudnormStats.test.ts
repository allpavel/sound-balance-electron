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

import { MAX_MESSAGE_LENGTH } from "@main/constants";
import {
	assertFiniteStats,
	parseLoudnormStats,
	type Stats,
} from "./loudnormStats";

/** Analysis-pass summary exactly as FFmpeg prints it: quoted decimals. */
const ANALYSIS_JSON =
	'{"input_i": "-20.0", "input_lra": "5.0", "input_tp": "-2.0", "input_thresh": "-30.0", "target_offset": "-1.0"}';

/** Decoded contract: numbers, not strings. */
const STATS: Stats = {
	measured_I: -20,
	measured_LRA: 5,
	measured_TP: -2,
	measured_thresh: -30,
	measured_offset: -1,
};

/**
 * Builds a summary block with selected keys overridden.
 *
 * @param overrides - Values merged over the analysis-pass defaults.
 * @returns The serialized JSON block.
 */
function statsBlock(overrides: Record<string, unknown>): string {
	return JSON.stringify({
		input_i: "-20.0",
		input_lra: "5.0",
		input_tp: "-2.0",
		input_thresh: "-30.0",
		target_offset: "-1.0",
		...overrides,
	});
}

describe("parseLoudnormStats - decoding", () => {
	it("decodes quoted decimals into finite numbers", () => {
		expect(parseLoudnormStats(ANALYSIS_JSON)).toEqual(STATS);
	});

	// Pins the numeric branch of the measurement union. No production caller
	// feeds numbers to the parser today; the branch exists so in-process
	// consumers can pass a decoded contract without re-serialising it, and the
	// test keeps the union's branch coverage above the repository's 85% gate.
	it("accepts numeric JSON values", () => {
		const block = statsBlock({
			input_i: -20,
			input_lra: 5,
			input_tp: -2,
			input_thresh: -30,
			target_offset: -1,
		});
		expect(parseLoudnormStats(block)).toEqual(STATS);
	});

	it("falls back to the measured_* alias family", () => {
		const block = JSON.stringify({
			measured_I: "-20.0",
			measured_LRA: "5.0",
			measured_TP: "-2.0",
			measured_thresh: "-30.0",
			measured_offset: "-1.0",
		});
		expect(parseLoudnormStats(block)).toEqual(STATS);
	});

	it("prefers input_* over measured_* per key", () => {
		const block = statsBlock({ measured_I: "-99.0", measured_offset: "9.0" });
		expect(parseLoudnormStats(block)).toEqual(STATS);
	});

	it("supports mixed families key by key", () => {
		const block = JSON.stringify({
			input_i: "-20.0",
			measured_LRA: "5.0",
			input_tp: "-2.0",
			measured_thresh: "-30.0",
			target_offset: "-1.0",
		});
		expect(parseLoudnormStats(block)).toEqual(STATS);
	});

	it("strips keys outside the contract", () => {
		const block = statsBlock({
			normalization_type: "dynamic",
			output_i: "-16.0",
		});
		expect(parseLoudnormStats(block)).toEqual(STATS);
	});
});

describe("parseLoudnormStats - block selection", () => {
	it("extracts the summary from surrounding log noise", () => {
		const stderr = `loudnorm target: I=-16.0 LUFS\nProgress frame=100\n${ANALYSIS_JSON}\nConversion finished!`;
		expect(parseLoudnormStats(stderr)).toEqual(STATS);
	});

	it("ignores braces in unrelated leading log lines", () => {
		const stderr = `[out#0] writing {a}.mp3\n${ANALYSIS_JSON}`;
		expect(parseLoudnormStats(stderr)).toEqual(STATS);
	});

	it("ignores an unrelated trailing block", () => {
		expect(parseLoudnormStats(`${ANALYSIS_JSON}\n[info] {done}`)).toEqual(
			STATS,
		);
	});

	it("prefers the last valid summary when several are present", () => {
		const stderr = `${statsBlock({ input_i: "-11.0" })}\n${ANALYSIS_JSON}`;
		expect(parseLoudnormStats(stderr)).toEqual(STATS);
	});

	// Pins the candidate budget: a brace-heavy buffer must not change which
	// block wins, and must not be scanned without bound.
	it("still resolves the summary when the buffer is saturated with braces", () => {
		const noise = "{x}".repeat(500);
		const stderr = `${noise}\n${ANALYSIS_JSON}`;
		expect(parseLoudnormStats(stderr)).toEqual(STATS);
	});
});

describe("parseLoudnormStats - rejection", () => {
	it("rejects when no JSON block exists", () => {
		expect(() => parseLoudnormStats("No stats")).toThrow(
			"Could not find loudnorm stats in stderr output",
		);
	});

	it("rejects malformed JSON", () => {
		expect(() =>
			parseLoudnormStats('{ "input_i": "-20.0", invalid json }'),
		).toThrow(/Failed to parse loudnorm stats/);
	});

	it("rejects an incomplete summary instead of yielding undefined", () => {
		expect(() => parseLoudnormStats('{"input_i": "-20.0"}')).toThrow(
			/Invalid loudnorm stats/,
		);
	});

	it("rejects a non-object payload", () => {
		expect(() => parseLoudnormStats("{}")).toThrow(/Invalid loudnorm stats/);
	});

	// Hostile / non-finite lexemes. Every entry must fail closed: none may
	// reach the filtergraph, and none may be coerced to a number.
	it.each([
		["negative infinity sentinel", "-inf"],
		["infinity sentinel", "inf"],
		["NaN sentinel", "NaN"],
		["Infinity literal", "Infinity"],
		["overflowing exponent", "1e999"],
		["empty string", ""],
		["whitespace only", "   "],
		["hexadecimal", "0x10"],
		["filtergraph separator", "-20:linear=0"],
		["filter-chain separator", "-20,adeclick"],
		["trailing garbage", "12abc"],
		["null", null],
		["boolean", true],
		["array", []],
	])("rejects %s", (_label, value) => {
		expect(() => parseLoudnormStats(statsBlock({ input_i: value }))).toThrow(
			/Invalid loudnorm stats/,
		);
	});

	it("bounds the syntax-error reason and never echoes the raw payload", () => {
		const block = `{"input_i": "${"x".repeat(MAX_MESSAGE_LENGTH * 2)}",}`;
		let message = "";
		try {
			parseLoudnormStats(block);
		} catch (error) {
			message = error instanceof Error ? error.message : String(error);
		}
		const prefix = "Failed to parse loudnorm stats: ";
		expect(message.startsWith(prefix)).toBe(true);
		expect(message.length).toBeLessThanOrEqual(
			prefix.length + MAX_MESSAGE_LENGTH,
		);
		// V8 caps its context snippet at 2 * kMaxContextCharacters (10) characters.
		expect(message).not.toContain("x".repeat(21));
	});

	// Control characters in the echoed stderr excerpt must not reach the UI
	// reason field (defense in depth over and above truncation).
	it("sanitises control characters embedded in the echoed stderr excerpt", () => {
		const hostile = `{"input_i": "\u0000\u001b[31m",}`;
		let message = "";
		try {
			parseLoudnormStats(hostile);
		} catch (error) {
			message = error instanceof Error ? error.message : String(error);
		}
		expect(message).toContain("Failed to parse loudnorm stats");
		expect(message).not.toContain("\u0000");
		expect(message).not.toContain("\u001b");
	});
});

describe("assertFiniteStats", () => {
	it("accepts the decoded contract", () => {
		expect(() => assertFiniteStats(STATS)).not.toThrow();
	});

	it.each([
		["NaN", Number.NaN],
		["positive infinity", Number.POSITIVE_INFINITY],
		["negative infinity", Number.NEGATIVE_INFINITY],
	])("rejects %s", (_label, value) => {
		expect(() => assertFiniteStats({ ...STATS, measured_I: value })).toThrow(
			/must be a finite number/,
		);
	});
});
