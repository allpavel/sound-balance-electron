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

import { MAX_CONCURRENCY, MIN_CONCURRENCY } from "@shared/constants";
import type { AUDIO_MUXER_EXTENSIONS, EXTENSIONS } from "./settings.types";

export const CONCURRENCY_OPTIONS = Array.from(
	{ length: MAX_CONCURRENCY - MIN_CONCURRENCY + 1 },
	(_, i) => ({
		value: String(MIN_CONCURRENCY + i),
	}),
);

export const ENCODER_GROUPS = [
	{
		category: "Lossy General Audio",
		encoders: [
			"aac",
			"ac3",
			"ac3_fixed",
			"libtwolame",
			"libmp3lame",
			"libshine",
			"libopus",
			"libvorbis",
		],
	},
	{
		category: "Lossless Audio",
		encoders: ["flac", "wavpack"],
	},
	{
		category: "Speech & Voice Codecs",
		encoders: ["libopencore_amrnb", "libvo_amrwbenc"],
	},
];

export const EXTENSIONS_LIST = [
	".aac",
	".ac3",
	".ac4",
	".adx",
	".aiff",
	".al",
	".alp",
	".amr",
	".apm",
	".aptx",
	".asf",
	".ast",
	".au",
	".bit",
	".c2",
	".caf",
	".cvg",
	".daud",
	".dfpwm",
	".dts",
	".eac3",
	".flac",
	".g722",
	".g723",
	".g726",
	".gsm",
	".ilbc",
	".mlp",
	".mmf",
	".mp2",
	".mp3",
	".oma",
	".opus",
	".pcm",
	".rso",
	".sbc",
	".sf",
	".sox",
	".spdif",
	".spx",
	".thd",
	".tta",
	".ul",
	".vag",
	".vidc",
	".voc",
	".w64",
	".wav",
	".wsa",
	".wv",
] satisfies EXTENSIONS;

export const MUXER_TO_EXTENSION = {
	alaw: ".al",
	daud: ".daud",
	dfpwm: ".dfpwm",
	f32be: ".pcm",
	f32le: ".pcm",
	f64be: ".pcm",
	f64le: ".pcm",
	mulaw: ".ul",
	s16be: ".pcm",
	s16le: ".pcm",
	s24be: ".pcm",
	s24le: ".pcm",
	s32be: ".pcm",
	s32le: ".pcm",
	s8: ".pcm",
	u16be: ".pcm",
	u16le: ".pcm",
	u24be: ".pcm",
	u24le: ".pcm",
	u32be: ".pcm",
	u32le: ".pcm",
	u8: ".pcm",
	vidc: ".vidc",
	ac3: ".ac3",
	ac4: ".ac4",
	adts: ".aac",
	adx: ".adx",
	aiff: ".aiff",
	alp: ".alp",
	amr: ".amr",
	apm: ".apm",
	aptx: ".aptx",
	aptx_hd: ".aptx",
	argo_asf: ".asf",
	argo_cvg: ".cvg",
	ast: ".ast",
	au: ".au",
	bit: ".bit",
	caf: ".caf",
	codec2: ".c2",
	codec2raw: ".c2",
	dts: ".dts",
	eac3: ".eac3",
	flac: ".flac",
	g722: ".g722",
	g723_1: ".g723",
	g726: ".g726",
	g726le: ".g726",
	gsm: ".gsm",
	ilbc: ".ilbc",
	ircam: ".sf",
	kvag: ".vag",
	latm: ".aac",
	mlp: ".mlp",
	mmf: ".mmf",
	mp2: ".mp2",
	mp3: ".mp3",
	oma: ".oma",
	opus: ".opus",
	rso: ".rso",
	sbc: ".sbc",
	sox: ".sox",
	spdif: ".spdif",
	spx: ".spx",
	tta: ".tta",
	truehd: ".thd",
	voc: ".voc",
	w64: ".w64",
	wav: ".wav",
	wsaud: ".wsa",
	wv: ".wv",
	alsa: "",
	oss: "",
	pulse: "",
	oga: ".oga",
} satisfies AUDIO_MUXER_EXTENSIONS;
