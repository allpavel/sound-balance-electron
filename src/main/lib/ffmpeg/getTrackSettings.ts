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

import type { ValidatedAudioOptions } from "@main/lib/ffmpeg/utils";
import type { SettingsForm } from "@shared/schemas/settings.schema";

/**
 * FFmpeg argument fragments for the per-track audio selection.
 *
 * Emits, in order: the `-c:a` pair with the encoder options when the codec
 * differs from the initial baseline, the `-af` pair when a filter is
 * selected, and the quality pair for CBR/VBR modes.
 *
 * @param initialSettings - Factory-baseline audio settings (`INITIALSETTINGS`).
 * @param gate            - Gate-validated audio settings for this batch.
 * @returns The argument fragments for the track.
 */
export const getTrackSettings = (
	initialSettings: SettingsForm["audio"],
	gate: ValidatedAudioOptions,
): readonly string[] => {
	const result: string[] = [];
	const { audio } = gate;

	if (audio.audioCodec !== initialSettings.audioCodec) {
		result.push("-c:a", audio.audioCodec, ...gate.fragments.codecOptionArgs);
	}
	if (gate.fragments.filterArg !== null) {
		result.push("-af", gate.fragments.filterArg);
	}
	const audioQuality = audio.audioQuality;
	if (audioQuality !== "auto") {
		if (audioQuality === "cbr") {
			result.push("-b:a", audio.audioQualityValue);
		} else if (audioQuality === "vbr") {
			result.push("-q:a", audio.audioQualityValue);
		}
	}
	return result;
};
