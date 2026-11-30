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
import { MantineProvider } from "@mantine/core";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "@mantine/core/styles.css";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider as RTKProvider } from "react-redux";
import { Toaster } from "sonner";
import { store } from "./store/store";
import { appTheme } from "./theme/appTheme";

/**
 * Query client for renderer-side mutations (tracks/collections repositories).
 */
const queryClient = new QueryClient({
	defaultOptions: {
		queries: { retry: 1, staleTime: 30_000, refetchOnWindowFocus: false },
		mutations: { retry: 0 },
	},
});

const root = document.getElementById("root");
if (root === null) {
	throw new Error(
		"Sound Balance failed to start: #root mount node is missing from index.html.",
	);
}

createRoot(root).render(
	<StrictMode>
		<QueryClientProvider client={queryClient}>
			<RTKProvider store={store}>
				<MantineProvider theme={appTheme}>
					<App />
					<Toaster richColors closeButton position="bottom-right" />
				</MantineProvider>
			</RTKProvider>
		</QueryClientProvider>
	</StrictMode>,
);
