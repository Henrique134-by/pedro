import { createRoot } from "react-dom/client";
import { RouterProvider } from "@tanstack/react-router";
import { getRouter } from "./router";
import { ErrorBoundary } from "./components/shared/error-boundary";
import "./styles.css";

const router = getRouter();

if (
  typeof window !== "undefined" &&
  "serviceWorker" in navigator &&
  (window.isSecureContext || window.location.hostname === "localhost")
) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {
      // Registro opcional para instalabilidade — falhas silenciosas não bloqueiam o app.
    });
  });
}

createRoot(document.getElementById("root")!).render(
  <ErrorBoundary>
    <RouterProvider router={router} />
  </ErrorBoundary>,
);
