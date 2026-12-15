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

export const STATUS_VALUES = [
	"pending",
	"processing",
	"completed",
	"failed",
] as const;

export const SYSTEM_COLLECTION_ID = "all";
export const SYSTEM_COLLECTION_TITLE = "All";

export const CORRUPTION_SETTINGS_TOAST =
	"Stored settings are corrupted and were reset to defaults.";
export const SAVE_ERROR_TOAST = "Unable to save settings. Please try again.";

export const MAX_PICTURE_COUNT = 20;

/**
 * Maximum allowed size per artwork Blob (5 MB).
 * Enforced during ingestion validation to prevent oversized binary payloads
 * from overwhelming the IndexedDB quota.
 */
export const MAX_BLOB_IMAGE_SIZE = 5 * 1024 * 1024;

/**
 * Maximum total payload size per batch (50 MB).
 * Enforced before database transactions to shift failure left, preventing
 * the environment from rejecting the operation due to engine or quota limits.
 */
export const MAX_BATCH_PAYLOAD_SIZE = 50 * 1024 * 1024;

export const MAX_REASON_LENGTH = 1000;
export const MAX_PATH_LENGTH = 4096;
export const NULL_BYTE_PATTERN = /\0/;

export const PATH_TRAVERSAL_PATTERN = /(^|[/\\])\.\.([/\\]|$)/;

/**
 * Pattern matching path separator characters (forward and backslash).
 * Used to enforce that a field is a bare filename, not a path fragment.
 */
export const PATH_SEPARATOR_PATTERN = /[/\\]/;

/**
 * Upper bound on the number of collection IDs a single track may reference.
 * Bounds Dexie multi-entry index fan-out and prevents adversarial payloads
 * from inflating write amplification.
 */
export const MAX_COLLECTION_IDS_PER_TRACK = 100;

export const MIN_CONCURRENCY = 1;
export const MAX_CONCURRENCY = 10;

export const MIN_YEAR = 1000;
export const MAX_YEAR = 9999;

/**
 * Default number of tracks processed in a single IndexedDB transaction
 * during `addMany`.
 */
export const IMPORT_BATCH_SIZE = 500;

/** Upper bound on the user-supplied `batchSize` in {@link AddManyOptions}. */
export const MAX_IMPORT_BATCH_SIZE = IMPORT_BATCH_SIZE;

/**
 * Maximum number of keys passed to a single IndexedDB `anyOf()` call.
 */
export const ANYOF_CHUNK_SIZE = 500;

/** Supported platform identifiers for filePath normalization. */
export type PLATFORM = "win32" | "darwin" | "linux";

/**
 * Maximum length of an error `name` echoed into diagnostic
 * logs (e.g. when an `onProgress` callback throws).
 */
export const MAX_LOGGED_ERROR_NAME_LENGTH = 64;

/** Maximum length of a collection title, measured AFTER normalization. */
export const MAX_COLLECTION_TITLE_LENGTH = 120;

/** User-facing copy for a missing required field. */
export const REQUIRED_FIELD_MESSAGE = "This field is required";

/**
 * Characters replaced by {@link sanitizeControlChars}.
 *
 * Scope (Zero Trust: every rendered segment is assumed hostile — e.g.
 * attacker-controlled object keys surfacing through strict-mode Zod
 * issue paths, or symbol descriptions):
 * - C0 controls `\x00`–`\x1F` (NUL, ESC, CR, LF, …)
 * - DEL `\x7F`
 * - C1 controls `\u0080`–`\u009F` (incl. CSI `\u009B`, honored by several
 *   terminal emulators)
 * - Bidirectional embeddings/overrides/isolates `\u202A`–`\u202E` and
 *   `\u2066`–`\u2069` (RLO/RLI-class text spoofing)
 *
 * Deliberately excluded: RLM/LRM (`\u200E`/`\u200F`) and ALM (`\u061C`) —
 * legitimate direction marks common in real Arabic/Hebrew content and not
 * spoofing-capable on their own.
 */
// biome-ignore-start lint/suspicious/noControlCharactersInRegex: Intentional — this class exists to detect and replace exactly these characters (log-injection / terminal-escape / bidi-spoofing defense).
export const CONTROL_CHARS =
	/[\x00-\x1F\x7F\u0080-\u009F\u202A-\u202E\u2066-\u2069]/g;
// biome-ignore-end lint/suspicious/noControlCharactersInRegex: Intentional

/** Stateless C0/DEL detector for validation refinements (never `/g`). */
export const CONTROL_CHAR_DETECT_PATTERN = new RegExp(CONTROL_CHARS.source);
/** Copy for a guarded read rejected by argument/data validation. */
export const TRACK_READ_VALIDATION_MESSAGE =
	"Stored track data failed validation and could not be displayed.";

/** Copy for a guarded read that failed on the storage engine (incl. DB open failures). */
export const TRACK_READ_STORAGE_MESSAGE =
	"The local music database is unavailable, so tracks could not be loaded.";

/** Copy for a guarded read that failed for an unclassified reason. */
export const TRACK_READ_UNKNOWN_MESSAGE = "Unable to load track data.";

/** Toast shown when a `setActiveCollection` payload is rejected at the store gate. */
export const INVALID_ACTIVE_COLLECTION_TOAST =
	"The selected collection is invalid and was not activated.";

/** Fallback heading rendered instead of a crashed subtree. */
export const RENDER_CRASH_TITLE = "Something went wrong";

/** Fallback body copy; reassures the persisted library is untouched. */
export const RENDER_CRASH_MESSAGE =
	"An unexpected error occurred while rendering this view. Your library data is unaffected.";

/** Fallback recovery action label (full renderer reload). */
export const RENDER_CRASH_RELOAD_LABEL = "Reload application";

/** Stable sonner identity so repeated invalid dispatches
 *  replace one toast instead of stacking.
 */
export const INVALID_ACTIVE_COLLECTION_TOAST_ID = "collection:invalid-payload";

/**
 * Maximum number of missing collection IDs to display in the error message.
 */
export const MAX_DISPLAY_MISSING = 5;

/**
 * Upper bound on the number of entries in one codec/filter option record.
 */
export const MAX_OPTION_RECORD_KEYS = 32;
