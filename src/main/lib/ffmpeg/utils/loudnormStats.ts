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

import { pathToString, sanitizeControlChars } from "@shared/utils";
import { z } from "zod";
import { normalizeFfmpegInput } from "./normalizeFfmpegOutput";
import { truncateParsedFfmpegOutput } from "./truncateParsedFfmpegOutput";

/**
 * Loudnorm measurements consumed by the application pass.
 */
export type Stats = {
	measured_I: number;
	measured_LRA: number;
	measured_TP: number;
	measured_thresh: number;
	target_offset: number;
};

/**
 * Every measurement the contract owns, in canonical order. Used by the
 * finiteness guard so that no field can be added to `Stats` without
 * simultaneously becoming validated.
 */
export const MEASUREMENT_KEYS: readonly (keyof Stats)[] = Object.freeze([
	"measured_I",
	"measured_LRA",
	"measured_TP",
	"measured_thresh",
	"target_offset",
]);

/**
 * The subset serialized into the application pass, in historical order.
 *
 * Deliberately NOT derived from {@link MEASUREMENT_KEYS}: `measured_offset`
 * has never been emitted, and emitting it is a behaviour change that requires
 * its own ticket and a real-FFmpeg verification.
 */
export const SERIALIZED_MEASUREMENT_KEYS = Object.freeze([
	"measured_I",
	"measured_LRA",
	"measured_TP",
	"measured_thresh",
] as const) satisfies readonly (keyof Stats)[];

// FFmpeg prints the measurements as JSON strings ("-20.0"); in-process
// callers pass numbers. Both forms are accepted, everything else is rejected
// rather than coerced: z.coerce.number() would map "" -> 0, null -> 0,
// true -> 1 and silently corrupt a measurement.
// The lexical gate rejects "", "0x10", "inf", "-inf", "NaN" and any value
// carrying filtergraph separators before Number() ever sees it.
const DECIMAL_LITERAL = /^\s*[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?\s*$/;

const measurementSchema = z
	.union([
		z.number(),
		z.string().regex(DECIMAL_LITERAL, "expected a decimal number"),
	])
	// Narrowing strategy: the union output is `string | number`; `typeof`
	// selects the decode branch, so no type assertion is required.
	.transform((value) => (typeof value === "string" ? Number(value) : value))
	// Defense in depth: "1e999" passes the lexical gate but overflows to
	// Infinity. This refine makes finiteness independent of the union branch.
	.refine((value) => Number.isFinite(value), "expected a finite number");

const OFFSET_MIN = -99;
const OFFSET_MAX = 99;

const offsetSchema = measurementSchema.refine(
	(value) => value >= OFFSET_MIN && value <= OFFSET_MAX,
	`expected a number between ${OFFSET_MIN} and ${OFFSET_MAX}`,
);

// Two key families are accepted: the analysis pass emits input_* /
// target_offset; measured_* is the legacy alias family. Per-key precedence
// (input_* wins) reproduces the previous `??` semantics exactly.
// Unknown keys (normalization_type, output_*, ...) are stripped by Zod.
const statsSchema = z
	.object({
		input_i: measurementSchema.optional(),
		input_lra: measurementSchema.optional(),
		input_tp: measurementSchema.optional(),
		input_thresh: measurementSchema.optional(),
		target_offset: offsetSchema.optional(),
		measured_I: measurementSchema.optional(),
		measured_LRA: measurementSchema.optional(),
		measured_TP: measurementSchema.optional(),
		measured_thresh: measurementSchema.optional(),
		measured_offset: offsetSchema.optional(),
	})
	.transform((raw, ctx) => {
		const measured_I = raw.input_i ?? raw.measured_I;
		const measured_LRA = raw.input_lra ?? raw.measured_LRA;
		const measured_TP = raw.input_tp ?? raw.measured_TP;
		const measured_thresh = raw.input_thresh ?? raw.measured_thresh;
		const target_offset = raw.target_offset ?? raw.measured_offset;

		// Narrowing strategy: each alias pair is resolved into a const so that a
		// single combined undefined check narrows all five to `number`. This
		// replaces the previous behaviour of emitting `measured_X=undefined`.
		if (
			measured_I === undefined ||
			measured_LRA === undefined ||
			measured_TP === undefined ||
			measured_thresh === undefined ||
			target_offset === undefined
		) {
			ctx.addIssue({
				code: "custom",
				message:
					"incomplete stats: input_i, input_lra, input_tp, input_thresh and target_offset (or their measured_* aliases) are required",
			});
			return z.NEVER;
		}

		return {
			measured_I,
			measured_LRA,
			measured_TP,
			measured_thresh,
			target_offset,
		};
	});

// Flat-object scanner. The loudnorm summary has no nested objects, so a
// brace-excluding class keeps the scan linear and block-local. The previous
// greedy /\{[\s\S]*\}/ spanned from the first "{" to the last "}" of the whole
// buffer and swallowed unrelated log text.
const FLAT_JSON_OBJECT = /\{[^{}]*\}/g;

/**
 * Upper bound on candidate blocks examined per parse.
 *
 * `String.match` materialises every match before the loop runs, so a
 * brace-heavy stderr (an attacker-influenced file name is echoed into
 * stderr) can produce hundreds of thousands of tiny matches inside the
 * 1 MiB buffer. Because the summary is printed last, the newest candidates
 * are the relevant ones; this budget caps both the scan and the diagnostic
 * buffer without changing which block wins in any realistic log.
 */
const MAX_CANDIDATE_BLOCKS = 8;

/**
 * Renders Zod issues as one diagnostic line.
 *
 * Reuses the shared path renderer and control-character sanitiser rather
 * than re-implementing them (DRY, Zero Trust).
 *
 * @param error - Rejection produced by the stats schema.
 * @returns `path: message` pairs joined with `; `.
 */
function formatStatsIssues(error: z.ZodError): string {
	return error.issues
		.map((issue) => {
			const path = pathToString(issue.path);
			const message = sanitizeControlChars(issue.message);
			return path.length > 0 ? `${path}: ${message}` : message;
		})
		.join("; ");
}

/**
 * Decodes and validates the loudnorm summary from a stderr buffer.
 *
 * Flat JSON objects are scanned from the end (the filter prints its summary
 * last); the first block that validates wins.
 *
 * @param stderr - Raw stderr of the analysis pass (untrusted).
 * @returns The measurements as finite numbers.
 * @throws When no block exists, none parses, or none validates.
 */
export function parseLoudnormStats(stderr: string): Stats {
	const blocks = stderr.match(FLAT_JSON_OBJECT);
	if (blocks === null) {
		throw new Error("Could not find loudnorm stats in stderr output");
	}

	// Newest candidates first. `slice` copies at most MAX_CANDIDATE_BLOCKS
	// entries, so `reverse()` mutates a private copy, not the match result.
	const candidates = blocks.slice(
		Math.max(0, blocks.length - MAX_CANDIDATE_BLOCKS),
	);
	candidates.reverse();

	// Only the first (newest) failure is retained: it is the block the caller
	// is most likely to be able to act on, and it keeps the diagnostic buffer
	// O(1) regardless of how many malformed blocks the buffer contains.
	let firstFailure: string | undefined;
	for (const block of candidates) {
		// JSON.parse returns `any`; binding it to `unknown` forces schema
		// validation before any property is touched (Zero Trust).
		let payload: unknown;
		try {
			payload = JSON.parse(block);
		} catch (error) {
			const reason = error instanceof Error ? error.message : String(error);
			if (firstFailure === undefined) {
				// V8 embeds an excerpt of the offending input in the syntax-error
				// message. Normalise (strip ANSI, trim), sanitise (control and bidi
				// characters), then truncate — in that order, because truncation must
				// be the final bound on length.
				firstFailure = `Failed to parse loudnorm stats: ${truncateParsedFfmpegOutput(
					sanitizeControlChars(normalizeFfmpegInput(reason)),
				)}`;
			}
			continue;
		}

		const parsed = statsSchema.safeParse(payload);
		if (parsed.success) {
			return parsed.data;
		}
		if (firstFailure === undefined) {
			firstFailure = `Invalid loudnorm stats: ${formatStatsIssues(parsed.error)}`;
		}
	}

	// `candidates` is non-empty (blocks.length >= 1 implies a non-empty slice),
	// so the loop always ran at least once and `firstFailure` is set whenever
	// control reaches this point. The `??` exists only because TypeScript
	// cannot prove that a `let` assigned inside a loop is initialised.
	throw new Error(
		firstFailure ?? "Could not find loudnorm stats in stderr output",
	);
}

/**
 * Guards the spawn boundary against measurements that cannot be serialized.
 *
 * @param stats - Measurements about to be rendered into `-af`.
 * @throws When a measurement is missing or not a finite number.
 */
export function assertFiniteStats(stats: Stats): void {
	for (const key of MEASUREMENT_KEYS) {
		if (!Number.isFinite(stats[key])) {
			throw new Error(
				`Invalid loudnorm measurement: ${key} must be a finite number`,
			);
		}
	}
}
