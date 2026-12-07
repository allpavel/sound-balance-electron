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
import { resolve } from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "electron-vite";
import type { Plugin as VitePlugin } from "vite";

const STRICT_SCRIPT_SRC = "script-src 'self'";
const DEV_SCRIPT_SRC = "script-src 'self' 'unsafe-inline'";

/**
 * Relaxes `script-src` for the Vite dev server only.
 *
 * @returns A Vite plugin that rewrites the CSP meta tag during `serve`.
 */
function devCspPlugin(): VitePlugin {
	return {
		name: "sb:dev-csp",
		apply: "serve",
		transformIndexHtml(html: string): string {
			return html.replace(STRICT_SCRIPT_SRC, DEV_SCRIPT_SRC);
		},
	};
}

export default defineConfig({
	main: {
		build: {
			externalizeDeps: {
				exclude: ["p-queue"],
			},
		},
		resolve: {
			tsconfigPaths: true,
			alias: {
				"@types": resolve("src/shared/types/index.ts"),
			},
		},
	},
	preload: {
		build: {
			externalizeDeps: {
				exclude: ["p-queue"],
			},
		},
		resolve: {
			tsconfigPaths: true,
		},
	},
	renderer: {
		resolve: {
			tsconfigPaths: true,
			alias: { "@renderer": resolve("src/renderer/src") },
		},
		plugins: [react(), devCspPlugin()],
	},
});
