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
	type SettingsForm,
	strictSettingsSchema,
} from "@shared/schemas/settings.schema";
import { z } from "zod";

/** Parsed audio settings node. */
type AudioNode = SettingsForm["audio"];

/** Scalar value kinds permitted in an option record. */
type OptionValue = string | number | boolean;

/**
 * Serialized FFmpeg argument fragments derived from validated options.
 *
 * `filterArg` is the complete `-af` value (`name` alone when the filter has
 * no options, `name=k=v:k=v` otherwise, `null` when no filter is selected);
 * `filterPairs` exposes the option pairs without the name for the loudnorm
 * two-pass builders, which prefix their own fixed keys; `codecOptionArgs`
 * keeps the historical `-key:a` stream specifier.
 */
export type AudioArgFragments = {
	readonly filterArg: string | null;
	readonly filterPairs: readonly string[];
	readonly codecOptionArgs: readonly string[];
};

/**
 * Successful gate result.
 *
 * Constructible only through {@link ValidatedAudioOptions.fromParsedAudio}:
 * the private constructor makes the type nominal (a structural object
 * literal cannot satisfy it), so validated data cannot be forged at
 * compile time. Carries the parsed node because consumers make selection
 * decisions (codec changed, quality mode) on typed, schema-guaranteed data.
 */
export class ValidatedAudioOptions {
	private constructor(
		readonly audio: AudioNode,
		readonly fragments: AudioArgFragments,
	) {}

	/**
	 * Serializes a strictly parsed audio node into argument fragments.
	 *
	 * @param audio - Output of a successful strict schema parse.
	 * @returns The wrapped node and its argument fragments.
	 */
	static fromParsedAudio(audio: AudioNode): ValidatedAudioOptions {
		return new ValidatedAudioOptions(audio, {
			filterArg:
				audio.audioFilter === ""
					? null
					: serializeFilterArg(audio.audioFilter, audio.filterOptions),
			filterPairs:
				audio.audioFilter === ""
					? []
					: serializeFilterPairs(audio.filterOptions),
			codecOptionArgs:
				audio.audioCodec === "copy"
					? []
					: serializeCodecOptions(audio.codecOptions),
		});
	}
}

/**
 * Rejected gate result, carrying the raw Zod error for sanitized reporting
 * downstream (the existing issue normalization handles the message hygiene).
 */
export class RejectedAudioOptions {
	private constructor(readonly error: z.ZodError) {}

	/**
	 * Wraps a parse failure in the nominal rejection type.
	 *
	 * @param error - Zod error from the strict audio node parse.
	 * @returns The wrapped rejection.
	 */
	static fromError(error: z.ZodError): RejectedAudioOptions {
		return new RejectedAudioOptions(error);
	}
}

/** Gate outcome; discriminated by `instanceof`, never by a forgeable flag. */
export type AudioOptionsGate = ValidatedAudioOptions | RejectedAudioOptions;

/**
 * Narrows a gate result to its rejection branch.
 *
 * @param gate - Gate result to inspect.
 * @returns `true` when the result carries a rejection.
 */
export function isRejectedAudioOptions(
	gate: AudioOptionsGate,
): gate is RejectedAudioOptions {
	return gate instanceof RejectedAudioOptions;
}

/**
 * Renders one scalar option value for the FFmpeg CLI.
 *
 * @param value - Parsed option value.
 * @returns The CLI string for the value.
 */
function formatOptionValue(value: OptionValue): string {
	switch (typeof value) {
		case "number":
			return String(value);
		case "boolean":
			return value ? "true" : "false";
		case "string":
			return value;
	}
}

/**
 * Serializes an option record into `key=value` pairs.
 *
 * @param options - Parsed (catalog-conformant) option record.
 * @returns The `key=value` pairs for the record.
 */
function serializeFilterPairs(
	options: Readonly<Record<string, OptionValue>>,
): readonly string[] {
	return Object.entries(options).map(
		([key, value]) => `${key}=${formatOptionValue(value)}`,
	);
}

/**
 * Serializes the selected filter and its options into the complete `-af`
 * value, matching the historical `buildFilter` output byte-for-byte.
 *
 * @param name    - Catalogued filter name.
 * @param options - Parsed (catalog-conformant) option record.
 * @returns The filtergraph value for the `-af` argument.
 */
function serializeFilterArg(
	name: string,
	options: Readonly<Record<string, OptionValue>>,
): string {
	const pairs = serializeFilterPairs(options);
	return pairs.length === 0 ? name : `${name}=${pairs.join(":")}`;
}

/**
 * Serializes encoder options into CLI argument pairs.
 *
 * Keys carry the `:a` output-stream specifier, byte-for-byte matching the
 * pre-remediation `buildCodecOptions` output (`-compression_level:a 5`).
 *
 * @param options - Parsed (catalog-conformant) option record.
 * @returns The encoder option argument pairs.
 */
function serializeCodecOptions(
	options: Readonly<Record<string, OptionValue>>,
): readonly string[] {
	return Object.entries(options).flatMap(([key, value]) => [
		`-${key}:a`,
		formatOptionValue(value),
	]);
}

// C0 controls (U+0000–U+001F) are intentionally rejected — this is the
// fail-closed injection tripwire for FFmpeg argument fragments.
// biome-ignore lint/suspicious/noControlCharactersInRegex: C0 controls intentionally matched
const FORBIDDEN_FRAGMENT_CHARS = /['"\\;,[\]\u0000-\u001f]/;

/**
 * Verifies that no serialized fragment carries a filtergraph-structural
 * character.
 *
 * @param fragments - Fragments produced by {@link ValidatedAudioOptions.fromParsedAudio}.
 * @returns `true` when every fragment passes the tripwire.
 */
function fragmentsAreInjectionSafe(fragments: AudioArgFragments): boolean {
	const values = [
		...(fragments.filterArg !== null ? [fragments.filterArg] : []),
		...fragments.filterPairs,
		...fragments.codecOptionArgs,
	];
	return values.every((value) => !FORBIDDEN_FRAGMENT_CHARS.test(value));
}

/** Message on the (unreachable) post-serialization invariant failure. */
const INTERNAL_GUARD_MESSAGE =
	"Internal guard: serialized option arguments failed the injection tripwire";

/**
 * Validates untrusted audio settings and serializes them into FFmpeg
 * argument fragments.
 *
 * Fail-closed: any parse failure produces a {@link RejectedAudioOptions};
 * fragments are never built from raw input.
 *
 * @param audio - Untrusted audio settings (IPC payload or persisted row).
 * @returns The validated gate carrying the parsed node and fragments, or the
 *   rejection.
 */
export function validateAudioOptions(audio: unknown): AudioOptionsGate {
	const parsed = strictSettingsSchema.shape.audio.safeParse(audio);
	if (!parsed.success) {
		return RejectedAudioOptions.fromError(parsed.error);
	}
	const validated = ValidatedAudioOptions.fromParsedAudio(parsed.data);
	if (!fragmentsAreInjectionSafe(validated.fragments)) {
		return RejectedAudioOptions.fromError(
			new z.ZodError([
				{ code: "custom", message: INTERNAL_GUARD_MESSAGE, path: [] },
			]),
		);
	}
	return validated;
}
