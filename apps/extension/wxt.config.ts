import tailwind from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "wxt";
import { CHROME_KEY, FIREFOX_ID } from "./ids.ts";

export default defineConfig({
  srcDir: "src",
  // Every import is written out, as in the other packages.
  imports: false,
  manifestVersion: 3,
  // The tests get builds of their own, because those may reach this machine.
  outDirTemplate: "{{browser}}-mv{{manifestVersion}}{{modeSuffix}}",
  zip: { artifactTemplate: "{{browser}}{{modeSuffix}}.zip" },
  vite: () => ({ plugins: [react(), tailwind()] }),
  manifest: ({ browser, mode }) => ({
    name: "usetarsee",
    permissions: ["identity"],
    // Asked for one address at a time: the server that this person connects to.
    optional_host_permissions: ["https://*/*", "http://localhost/*", "http://127.0.0.1/*"],
    // No test can press a button in the browser's own permission question.
    ...(mode === "test" && { host_permissions: ["http://localhost/*"] }),
    icons: { 16: "icon-16.png", 32: "icon-32.png", 48: "icon-48.png", 128: "icon-128.png" },
    content_security_policy: {
      extension_pages:
        "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self'; connect-src https: http://localhost:* http://127.0.0.1:*; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    },
    ...(browser === "firefox"
      ? {
          browser_specific_settings: {
            gecko: {
              id: FIREFOX_ID,
              strict_min_version: "140.0",
              data_collection_permissions: { required: ["authenticationInfo"] },
            },
          },
        }
      : { key: CHROME_KEY, minimum_chrome_version: "120" }),
  }),
  hooks: {
    // One source for the icons: the brand folder, which has its own license.
    "build:publicAssets": (_, files) => {
      for (const size of [16, 32, 48, 128]) {
        const icon = `icon-${size}.png`;
        files.push({
          absoluteSrc: new URL(`../../brand/icons/${icon}`, import.meta.url).pathname,
          relativeDest: icon,
        });
      }
    },
  },
});
