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
import { ErrorBoundary } from "@renderer/components/ErrorBoundary/ErrorBoundary";
import SkipLink from "@renderer/components/SkipLink/SkipLink";
import { store } from "@renderer/store/store";
import { appTheme } from "@renderer/theme/appTheme";
import { palette, shadows } from "@renderer/theme/tokens";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { JSX } from "react";
import { Provider } from "react-redux";
import { Toaster } from "sonner";
import { AppShellLayout } from "./AppLayout";

/**
 * Query client for renderer-side mutations (tracks/collections repositories).
 */
const queryClient = new QueryClient({
	defaultOptions: {
		queries: { retry: 1, staleTime: 30_000, refetchOnWindowFocus: false },
		mutations: { retry: 0 },
	},
});

/**
 * Application root: provider composition + shell + toast outlet.
 *
 * The shell subtree is wrapped in an error boundary. The toast outlet is
 * mounted outside that boundary so notifications survive a shell crash.
 *
 * @returns The provider tree with the application shell.
 */
export default function App(): JSX.Element {
	return (
		<MantineProvider theme={appTheme} defaultColorScheme="light">
			<Provider store={store}>
				<QueryClientProvider client={queryClient}>
					<ErrorBoundary>
						<SkipLink />
						<AppShellLayout />
					</ErrorBoundary>
					<Toaster
						position="bottom-right"
						theme="light"
						closeButton
						toastOptions={{
							style: {
								background: palette.surface,
								border: `1px solid ${palette.borderDecorative}`,
								color: palette.inkPrimary,
								borderRadius: 10,
								boxShadow: shadows.lg,
							},
						}}
					/>
				</QueryClientProvider>
			</Provider>
		</MantineProvider>
	);
}
