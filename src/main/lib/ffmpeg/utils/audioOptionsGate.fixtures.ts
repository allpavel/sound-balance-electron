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

// [FE-147-T2] Colocated gate fixture for the §47/§48 argument suites: the
// gate's constructor is private, so tests cannot forge a validated result —
// this is the single sanctioned construction route, and it refuses to yield
// a gate for a non-valid fixture instead of papering over it. Lives under
// src/main, not src/tests: src/tests/** is compiled by BOTH tsconfig
// projects and the web one maps no @main/* path, so an @main import there
// fails typecheck:web. Only *.test.ts files import this module, so it never
// reaches the electron-vite bundle.

import type { SettingsForm } from "@shared/schemas/settings.schema";
import { type DeepPartial, deepMerge } from "@tests/utils";
import type { ValidatedAudioOptions } from "./audioOptionsGate";
import {
	isRejectedAudioOptions,
	validateAudioOptions,
} from "./audioOptionsGate";

/**
 * Minimal schema-valid audio node the fixture's patches merge over.
 * Records start EMPTY (unlike the @tests/factories default, which carries
 * compression_level and I/LRA), because a deep merge can never remove keys —
 * so with populated defaults no patch could express an empty record or a
 * record containing only its own keys.
 */
const BASE_AUDIO: SettingsForm["audio"] = {
	audioCodec: "libmp3lame",
	codecOptions: {},
	audioQuality: "auto",
	audioQualityValue: "auto",
	outputExtension: ".mp3",
	audioFilter: "loudnorm",
	filterOptions: {},
};

/**
 * Builds a validated audio-options gate from a patch deep-merged over
 * {@link BASE_AUDIO}.
 *
 * Patches are authoritative for the option records: records merge key-wise
 * over empty defaults, so a patch's record is exactly the record the gate
 * serializes. Scalars default to libmp3lame/loudnorm/auto.
 *
 * @param audioPatch - Patch over the fixture's base audio node.
 * @returns The validated gate.
 * @throws When the merged audio node is not schema-valid.
 */
export function getValidatedAudioOptions(
	audioPatch: DeepPartial<SettingsForm["audio"]>,
): ValidatedAudioOptions {
	const gate = validateAudioOptions(deepMerge(BASE_AUDIO, audioPatch));
	if (isRejectedAudioOptions(gate)) {
		throw new Error(`test fixture must validate: ${gate.error.message}`);
	}
	return gate;
}
