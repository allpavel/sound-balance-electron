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

import { ENCODER_CATALOG, FILTER_CATALOG } from "@shared/ffmpeg/optionCatalog";
import type {
	AUDIO_ENCODER_NAMES,
	AUDIO_FILTER_NAMES,
	FilterOption,
} from "@shared/schemas/settings.schema";
import { z } from "zod";

/** Scalar value kinds permitted in an option record. */
type OptionValue = string | number | boolean;

/** One option record after the Zod shape gate in settings.schema. */
type OptionRecord = Readonly<Record<string, OptionValue>>;

/** Audio selections whose option records must be catalog-validated. */
export type AudioOptionSelection = {
	readonly audioCodec: AUDIO_ENCODER_NAMES | "copy";
	readonly codecOptions: OptionRecord;
	readonly audioFilter: AUDIO_FILTER_NAMES | "";
	readonly filterOptions: OptionRecord;
};

type TextOptionRule = { readonly pattern: RegExp; readonly hint: string };

// [FE-147][F11] Documented free-text policy (DoD): explicit per-option
// patterns instead of a blanket separator prohibition. Every pattern
// excludes ":" "," ";" "[" "]" "\" "'" "=" and control characters.
// LIMITATION (ticket FE-147-T1): expression fields deliberately exclude ","
// until proper filtergraph escaping lands, so multi-argument expression
// functions (e.g. if(x,y,z)) are not yet expressible.
const TEXT_OPTION_RULES: Readonly<Record<string, TextOptionRule>> = {
	"adelay.delays": {
		pattern: /^\d{1,6}(?:\.\d{1,3})?[sS]?(?:\|\d{1,6}(?:\.\d{1,3})?[sS]?)*$/,
		hint: "pipe-separated delay numbers, optional 's' (seconds) or 'S' (samples) suffix, e.g. 1000|1500S",
	},
	"aecho.delays": {
		pattern: /^\d{1,5}(?:\.\d{1,3})?(?:\|\d{1,5}(?:\.\d{1,3})?)*$/,
		hint: "pipe-separated delay numbers in milliseconds, e.g. 1000|1800",
	},
	"aecho.decays": {
		pattern:
			/^(?:0(?:\.\d{1,3})?|1(?:\.0{1,3})?)(?:\|(?:0(?:\.\d{1,3})?|1(?:\.0{1,3})?))*$/,
		hint: "pipe-separated decay factors between 0 and 1, e.g. 0.5|0.3",
	},
	"aeval.exprs": {
		pattern: /^[A-Za-z0-9_+*/%^().| -]{1,512}$/,
		hint: "arithmetic expression(s) separated by '|'; ',' and filtergraph metacharacters are not supported (FE-147-T1)",
	},
	"aeval.channel_layout": {
		pattern: /^[A-Za-z0-9.+()| -]{1,64}$/,
		hint: "channel layout name (e.g. stereo, 5.1(side)) or 'same'",
	},
	"dynaudnorm.channels": {
		pattern: /^[A-Za-z0-9+|_ -]{1,64}$/,
		hint: "channel specification, e.g. all",
	},
	"dynaudnorm.curve": {
		pattern: /^[A-Za-z0-9_+*/%^().| -]{1,512}$/,
		hint: "peak mapping expression; ',' and filtergraph metacharacters are not supported (FE-147-T1)",
	},
};

const optionSchemaCache = new Map<string, z.ZodType<OptionValue>>();

type AudioSuperRefine = Parameters<
	z.ZodType<AudioOptionSelection>["superRefine"]
>[0];

type RefinementCtx = Parameters<AudioSuperRefine>[1];

/**
 * Projects a select option's entries to their raw values.
 *
 * @param entries - Trusted catalog select entries.
 * @returns The selectable raw values.
 */
function selectOptionValues(
	entries: readonly (string | { label: string; value: string })[],
): readonly string[] {
	return entries.map((entry) =>
		typeof entry === "string" ? entry : entry.value,
	);
}

/**
 * Builds the Zod schema for one catalog option value.
 *
 * @param option  - Trusted catalog option spec.
 * @param ruleKey - Qualified free-text rule key.
 * @returns A schema accepting only catalog-conformant values.
 */
function createOptionValueSchema(
	option: FilterOption,
	ruleKey: string,
): z.ZodType<OptionValue> {
	switch (option.type) {
		case "number":
			return z
				.number()
				.refine((value) => Number.isFinite(value), {
					error: "Must be a finite number",
				})
				.min(option.min, {
					error: `Must be between ${option.min} and ${option.max}`,
				})
				.max(option.max, {
					error: `Must be between ${option.min} and ${option.max}`,
				});

		case "switch":
			return z.boolean();

		case "select": {
			const allowed = new Set(selectOptionValues(option.options));
			return z.string().refine((value) => allowed.has(value), {
				error: "Must be one of the catalogued values",
			});
		}

		case "text": {
			const rule = TEXT_OPTION_RULES[ruleKey];
			// Empty string is accepted only when a rule exists (catalog default /
			// unset; zero-length cannot inject). A catalogued text option without
			// a declared pattern fails closed.
			return z
				.string()
				.refine(
					(value) =>
						rule !== undefined &&
						(value.length === 0 || rule.pattern.test(value)),
					{
						error:
							rule === undefined
								? "No validation pattern is defined for this text option"
								: `Invalid value: expected ${rule.hint}`,
					},
				);
		}
	}
}

/**
 * Returns the cached Zod schema for one option value, building it on first
 * use.
 *
 * @param option  - Trusted catalog option spec.
 * @param ruleKey - Qualified free-text rule key.
 * @returns The cached scalar schema.
 */
function optionValueSchema(
	option: FilterOption,
	ruleKey: string,
): z.ZodType<OptionValue> {
	const cached = optionSchemaCache.get(ruleKey);
	if (cached !== undefined) {
		return cached;
	}
	const schema = createOptionValueSchema(option, ruleKey);
	optionSchemaCache.set(ruleKey, schema);
	return schema;
}

/**
 * Validates one value against its catalogued option schema and reports the
 * first issue at the exact option path.
 *
 * @param option  - Trusted catalog option spec.
 * @param value   - Untrusted record value.
 * @param ruleKey - Qualified key for free-text rule lookup.
 * @param path    - Issue path relative to the audio schema node.
 * @param ctx     - Issue sink.
 */
function refineOptionValue(
	option: FilterOption,
	value: OptionValue,
	ruleKey: string,
	path: (string | number)[],
	ctx: RefinementCtx,
): void {
	const result = optionValueSchema(option, ruleKey).safeParse(value);
	if (result.success) {
		return;
	}
	const message = result.error.issues[0]?.message ?? "Invalid option value";
	ctx.addIssue({ code: "custom", path, message });
}

/**
 * Validates an option record against a catalog spec.
 *
 * @param record    - Untrusted option record (shape already Zod-gated).
 * @param spec      - Catalog options, or `undefined` when no entry exists.
 * @param namespace - Filter/encoder name qualifying free-text rule keys.
 * @param basePath  - Issue path of the record itself.
 * @param ctx       - Issue sink.
 */
function refineOptionRecord(
	record: OptionRecord,
	spec: readonly FilterOption[] | undefined,
	namespace: string,
	basePath: (string | number)[],
	ctx: RefinementCtx,
): void {
	const entries = Object.entries(record);

	if (spec === undefined) {
		if (entries.length > 0) {
			ctx.addIssue({
				code: "custom",
				path: basePath,
				message:
					"Options must be empty: no option catalog exists for the selected codec/filter",
			});
		}
		return;
	}

	for (const [key, value] of entries) {
		const option = spec.find((candidate) => candidate.label === key);
		const path = [...basePath, key];
		if (option === undefined) {
			// The offending key is carried by `path` (sanitized downstream by
			// mapZodIssues); the message never echoes untrusted input.
			ctx.addIssue({
				code: "custom",
				path,
				message: "Unknown option for the selected codec/filter",
			});
			continue;
		}
		refineOptionValue(option, value, `${namespace}.${key}`, path, ctx);
	}
}

/**
 * `superRefine` hook for the audio settings schema (both loose and strict).
 *
 * @param selection - Parsed audio settings union output.
 * @param ctx       - Zod refinement context (structurally an IssueSink).
 */
export function refineAudioOptions(
	selection: AudioOptionSelection,
	ctx: RefinementCtx,
): void {
	const codecSpec =
		selection.audioCodec === "copy"
			? undefined
			: ENCODER_CATALOG[selection.audioCodec]?.options;
	refineOptionRecord(
		selection.codecOptions,
		codecSpec,
		selection.audioCodec,
		["codecOptions"],
		ctx,
	);

	const filterSpec =
		selection.audioFilter === ""
			? undefined
			: FILTER_CATALOG[selection.audioFilter]?.options;
	refineOptionRecord(
		selection.filterOptions,
		filterSpec,
		selection.audioFilter,
		["filterOptions"],
		ctx,
	);
}
