import { RegistryProvider } from "@effect/atom-react";
import { RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createRouter } from "./router";
import "./styles.css";

const router = createRouter();

declare module "@tanstack/react-router" {
	interface Register {
		router: typeof router;
	}
}

const root = document.getElementById("root");
// biome-ignore lint/plugin: runs before React or Effect does, so nothing can carry a typed error
if (!root) throw new Error("Missing React root element");

createRoot(root).render(
	<StrictMode>
		<RegistryProvider>
			<RouterProvider router={router} />
		</RegistryProvider>
	</StrictMode>,
);
