import { type ReactNode, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "../style.css";

/** Shows a page of the extension, light or dark as the device asks. */
export function showPage(content: ReactNode): void {
  const dark = matchMedia("(prefers-color-scheme: dark)");
  const apply = () => document.documentElement.classList.toggle("dark", dark.matches);
  apply();
  dark.addEventListener("change", apply);
  createRoot(document.querySelector("#app")!).render(<StrictMode>{content}</StrictMode>);
}
