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

import type { PLATFORM } from "@shared/constants";
import type { Data } from "@shared/schemas/data.schema";
import type {
	IngestionMetadata,
	ProcessingStatus,
} from "@shared/schemas/track.schema";

export interface OpenPathResult {
	success: boolean;
	reason: string;
}

export type API = {
	showDialog: () => Promise<IngestionMetadata[]>;
	getOutputDirectoryPath: () => Promise<Electron.OpenDialogReturnValue>;
	startProcessing: (data: Data) => Promise<ProcessingResult>;
	stopProcessing: () => void;
	responseOnStart: (cb: (msg: string) => void) => () => void;
	responseOnStop: (cb: (msg: StoppingStatus) => void) => () => void;
	processingResult: (cb: (msg: ProcessingStatus) => void) => () => void;
	openOutputFolder: (outputDirectoryPath: string) => Promise<OpenPathResult>;
	readonly platform: PLATFORM;
};

export type Failed = {
	id: string;
	title: string;
	reason: string;
};

export type ProcessingResult = {
	total: number;
	successful: number;
	failed: Failed[];
};

export type StoppingStatus = {
	status: "waiting" | "stopped" | "failed";
};
