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
import { getValidatedAudioOptions } from "./audioOptionsGate.fixtures";
import {
	buildLoudnormFirstPassOptions,
	buildLoudnormSecondPassOptions,
} from "./buildLoudnormOptions";
import type { Stats } from "./loudnormStats";

const STATS: Stats = {
	measured_I: -23.5,
	measured_LRA: 6.8,
	measured_TP: -1.2,
	measured_thresh: -30,
	target_offset: 0.5,
};

describe("buildLoudnormFirstPassOptions", () => {
	it("appends the user options before print_format=json", () => {
		expect(
			buildLoudnormFirstPassOptions(
				getValidatedAudioOptions({
					audioFilter: "loudnorm",
					filterOptions: { I: -24, LRA: 7 },
				}),
			),
		).toEqual(["-af", "loudnorm=I=-24:LRA=7:print_format=json"]);
	});

	it("renders switch options as true/false (was 1/0 before the gate)", () => {
		expect(
			buildLoudnormFirstPassOptions(
				getValidatedAudioOptions({
					audioFilter: "loudnorm",
					filterOptions: { linear: true },
				}),
			),
		).toEqual(["-af", "loudnorm=linear=true:print_format=json"]);
	});

	it("omits the option segment when the record is empty", () => {
		expect(
			buildLoudnormFirstPassOptions(
				getValidatedAudioOptions({
					audioFilter: "loudnorm",
					filterOptions: {},
				}),
			),
		).toEqual(["-af", "loudnorm=print_format=json"]);
	});
});

describe("buildLoudnormSecondPassOptions", () => {
	it("builds the application pass with the measured_* keys and the derived offset", () => {
		expect(
			buildLoudnormSecondPassOptions(
				getValidatedAudioOptions({
					audioFilter: "loudnorm",
					filterOptions: { I: -24, LRA: 7 },
				}),
				STATS,
			),
		).toEqual([
			"-af",
			"loudnorm=measured_I=-23.5:measured_LRA=6.8:measured_TP=-1.2:measured_thresh=-30:offset=0.5:linear=1:I=-24:LRA=7",
		]);
	});
});

describe("buildLoudnormSecondPassOptions - offset precedence", () => {
	it("emits the derived offset when the user set no options", () => {
		expect(
			buildLoudnormSecondPassOptions(
				getValidatedAudioOptions({
					audioFilter: "loudnorm",
					filterOptions: {},
				}),
				STATS,
			),
		).toEqual([
			"-af",
			"loudnorm=measured_I=-23.5:measured_LRA=6.8:measured_TP=-1.2:measured_thresh=-30:offset=0.5:linear=1",
		]);
	});

	it("keeps an explicit user offset and drops the derived one", () => {
		expect(
			buildLoudnormSecondPassOptions(
				getValidatedAudioOptions({
					audioFilter: "loudnorm",
					filterOptions: { I: -24, offset: -3 },
				}),
				STATS,
			),
		).toEqual([
			"-af",
			"loudnorm=measured_I=-23.5:measured_LRA=6.8:measured_TP=-1.2:measured_thresh=-30:linear=1:I=-24:offset=-3",
		]);
	});

	// An explicit 0 is a user decision, not an absent value: a truthiness
	// check would silently re-apply the measurement.
	it("treats an explicit offset=0 as a user decision", () => {
		expect(
			buildLoudnormSecondPassOptions(
				getValidatedAudioOptions({
					audioFilter: "loudnorm",
					filterOptions: { offset: 0 },
				}),
				STATS,
			),
		).toEqual([
			"-af",
			"loudnorm=measured_I=-23.5:measured_LRA=6.8:measured_TP=-1.2:measured_thresh=-30:linear=1:offset=0",
		]);
	});

	// Symmetric trap on the measurement side: a decoded 0 must be emitted,
	// not treated as "nothing to apply".
	it("emits a zero measurement offset explicitly", () => {
		expect(
			buildLoudnormSecondPassOptions(
				getValidatedAudioOptions({
					audioFilter: "loudnorm",
					filterOptions: {},
				}),
				{ ...STATS, target_offset: 0 },
			),
		).toEqual([
			"-af",
			"loudnorm=measured_I=-23.5:measured_LRA=6.8:measured_TP=-1.2:measured_thresh=-30:offset=0:linear=1",
		]);
	});
});

describe("buildLoudnormSecondPassOptions - spawn-boundary guard", () => {
	const gate = getValidatedAudioOptions({
		audioFilter: "loudnorm",
		filterOptions: { I: -24, LRA: 7 },
	});

	it.each([
		["NaN", Number.NaN],
		["positive infinity", Number.POSITIVE_INFINITY],
		["negative infinity", Number.NEGATIVE_INFINITY],
	])("rejects %s before assembling argv", (_label, value) => {
		expect(() =>
			buildLoudnormSecondPassOptions(gate, { ...STATS, measured_I: value }),
		).toThrow(/must be a finite number/);
	});
});
