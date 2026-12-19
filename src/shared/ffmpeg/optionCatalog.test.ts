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
	audioEncoderConfigSchema,
	audioFilterConfigSchema,
	FILTER_NAMES,
	type SettingsForm,
	strictSettingsSchema,
} from "@shared/schemas/settings.schema";
import { hasIssueWithPath } from "@tests/utils";

type CatalogConfig = AudioFilterConfig | AudioEncoderConfig;
type CatalogEntry = readonly [string, CatalogConfig];

const filterEntries = Object.entries(FILTER_CATALOG).filter(
	(entry): entry is [string, AudioFilterConfig] => entry[1] !== undefined,
);
const encoderEntries = Object.entries(ENCODER_CATALOG).filter(
	(entry): entry is [string, AudioEncoderConfig] => entry[1] !== undefined,
);
const allEntries: readonly CatalogEntry[] = [
	...filterEntries,
	...encoderEntries,
];

/**
 * Collects one entry's option labels for uniqueness and membership checks.
 *
 * @param config - Catalog entry under audit.
 * @returns The entry's option labels, in declaration order.
 */
function getOptionLabels(config: CatalogConfig): readonly string[] {
	return config.options.map((option) => option.label);
}

describe("optionCatalog — catalog contract", () => {
	describe("filter catalog (ported from settings.constants contract test)", () => {
		it("validates every entry against audioFilterConfigSchema", () => {
			for (const [name, config] of filterEntries) {
				const result = audioFilterConfigSchema.safeParse(config);
				expect(result.success, name).toBe(true);
			}
		});

		it("catalogues only names the strict schema accepts", () => {
			const names = new Set<string>(FILTER_NAMES);
			for (const [name] of filterEntries) {
				expect(names.has(name), name).toBe(true);
			}
		});

		it("keeps the entry key and the name field in agreement", () => {
			for (const [name, config] of filterEntries) {
				expect(config.name, name).toBe(name);
			}
		});

		it("rejects duplicate option labels within an entry", () => {
			for (const [name, config] of filterEntries) {
				const labels = getOptionLabels(config);
				expect(new Set(labels).size, name).toBe(labels.length);
			}
		});
	});

	describe("encoder catalog", () => {
		it("validates every entry against audioEncoderConfigSchema", () => {
			for (const [name, config] of encoderEntries) {
				const result = audioEncoderConfigSchema.safeParse(config);
				expect(result.success, name).toBe(true);
			}
		});

		it("catalogues only encoders the strict schema accepts", () => {
			const audioSchemaNode = strictSettingsSchema.shape.audio;
			const baseline: SettingsForm["audio"] = {
				audioCodec: "libmp3lame",
				codecOptions: {},
				audioQuality: "vbr",
				audioQualityValue: "4",
				outputExtension: ".mp3",
				audioFilter: "",
				filterOptions: {},
			};
			for (const [name] of encoderEntries) {
				const result = audioSchemaNode.safeParse({
					...baseline,
					audioCodec: name,
					codecOptions: {},
				});
				expect(result.success, name).toBe(true);
			}
		});

		it("keeps the entry key and the name field in agreement", () => {
			for (const [name, config] of encoderEntries) {
				expect(config.name, name).toBe(name);
			}
		});

		it("rejects duplicate option labels within an entry", () => {
			for (const [name, config] of encoderEntries) {
				const labels = getOptionLabels(config);
				expect(new Set(labels).size, name).toBe(labels.length);
			}
		});
	});

	describe("drift closure", () => {
		// Independent oracle: the regex reads the description prose and the
		// assertions compare against the numeric bounds; neither side reuses
		// production projection helpers.
		const RANGE_TEXT =
			/[Rr]ange is between (-?\d+(?:\.\d+)?) and (-?\d+(?:\.\d+)?)/;

		it("agrees with every stated numeric range", () => {
			for (const [name, config] of allEntries) {
				for (const option of config.options) {
					if (option.type !== "number") {
						continue;
					}
					const match = RANGE_TEXT.exec(option.desc);
					if (match === null) {
						continue;
					}
					expect(
						Number.parseFloat(match[1] ?? ""),
						`${name}.${option.label} min`,
					).toBe(option.min);
					expect(
						Number.parseFloat(match[2] ?? ""),
						`${name}.${option.label} max`,
					).toBe(option.max);
				}
			}
		});
	});

	describe("size bound coupling", () => {
		it("declares at most MAX_OPTION_RECORD_KEYS options per entry", () => {
			for (const [name, config] of allEntries) {
				expect(config.options.length, name).toBeLessThanOrEqual(
					MAX_OPTION_RECORD_KEYS,
				);
			}
		});

		it("reports exactly one issue for a record exceeding the bound", () => {
			const oversized = Object.fromEntries(
				Array.from(
					{ length: MAX_OPTION_RECORD_KEYS + 1 },
					(_, index): [string, number] => [`key${index}`, index],
				),
			);
			const result = strictSettingsSchema.shape.audio.safeParse({
				audioCodec: "libmp3lame",
				codecOptions: {},
				audioQuality: "vbr",
				audioQualityValue: "4",
				outputExtension: ".mp3",
				audioFilter: "loudnorm",
				filterOptions: oversized,
			});
			expect(result.success).toBe(false);
			if (result.success) {
				throw new Error(
					"unreachable — the guard above narrows to the failure branch",
				);
			}
			expect(result.error.issues).toHaveLength(1);
			expect(hasIssueWithPath(result.error.issues, ["filterOptions"])).toBe(
				true,
			);
		});
	});
});
