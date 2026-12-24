import tailwind from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "wxt";
import { CHROME_KEY, FIREFOX_ID } from "./ids.ts";

/**
 * What QA can allow, one site at a time: their server, and each site that they
 * record. Test sites inside a company often have no https.
 */
const SITES = ["https://*/*", "http://*/*"];
/**
 * - activeTab: a screenshot of the tab in which QA presses our button.
 * - identity: the sign-in window.
 * - scripting: puts the recorder into the pages of an allowed site while QA records.
 * - storage: only `storage.session`, which keeps chosen options in memory for the check page.
 */
const PERMISSIONS = ["activeTab", "identity", "scripting", "storage"];

const forStores = () => process.env["STORE_BUILD"] === "1";

/** The id for the store, or a stop. The one for development must never be uploaded. */
function firefoxId(): string {
  if (!forStores()) return FIREFOX_ID;
  const id = process.env["STORE_FIREFOX_ID"];
  if (!id || id === FIREFOX_ID) {
    throw new Error("Set STORE_FIREFOX_ID to the id of the store. See docs/decisions/.");
  }
  return id;
}

export default defineConfig({
  srcDir: "src",
  // Every import is written out, as in the other packages.
  imports: false,
  manifestVersion: 3,
  // The tests get builds of their own, because those may reach this machine.
  outDirTemplate: "{{browser}}-mv{{manifestVersion}}{{modeSuffix}}",
  zip: {
    artifactTemplate: "{{browser}}{{modeSuffix}}.zip",
    excludeSources: ["test-results/**"],
  },
  vite: () => ({ plugins: [react(), tailwind()] }),
  manifest: ({ browser, command, mode }) => ({
    name: "usetarsee",
    permissions: PERMISSIONS,
    // Never asked for all at once.
    optional_host_permissions: SITES,
    // No test can press a button in the browser's own permission question.
    ...(mode === "test" && { host_permissions: ["http://localhost/*"] }),
    commands: {
      _execute_action: { suggested_key: { default: "Alt+Shift+U" } },
      record: {
        suggested_key: { default: "Alt+Shift+K" },
        description: "Start or stop recording",
      },
      screenshot: {
        suggested_key: { default: "Alt+Shift+S" },
        description: "Take a screenshot",
      },
    },
    icons: { 16: "icon-16.png", 32: "icon-32.png", 48: "icon-48.png", 128: "icon-128.png" },
    content_security_policy: {
      extension_pages: `default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' blob:; media-src blob:; connect-src https: http://localhost:* http://127.0.0.1:*${command === "serve" ? " ws://localhost:*" : ""}; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
    },
    ...(browser === "firefox"
      ? {
          browser_specific_settings: {
            gecko: {
              id: firefoxId(),
              strict_min_version: "140.0",
              // Shown by Firefox at the installation. Nothing of it goes out before QA
              // presses Submit. The video can hold a voice, and a screenshot anything.
              data_collection_permissions: {
                required: [
                  "authenticationInfo",
                  "browsingActivity",
                  "personallyIdentifyingInfo",
                  "websiteActivity",
                  "websiteContent",
                ],
              },
            },
          },
        }
      : { ...(!forStores() && { key: CHROME_KEY }), minimum_chrome_version: "126" }),
  }),
  hooks: {
    "zip:extension:start": ({ config }) => {
      if (config.mode !== "test" && !forStores()) throw new Error("Use: bun run zip");
    },
    // What people install must not get more rights by accident, such as those of a test build.
    "build:manifestGenerated": ({ config }, manifest) => {
      if (config.command !== "build" || config.mode === "test") return;
      const { permissions, optional_host_permissions, ...others } = manifest;
      const more = [
        "host_permissions",
        "optional_permissions",
        "content_scripts",
        "externally_connectable",
        "web_accessible_resources",
      ].filter((key) => key in others);
      const rights = [permissions, optional_host_permissions, more];
      // Written out once more on purpose: whoever changes the rights has to come here.
      const reviewed = [
        ["activeTab", "identity", "scripting", "storage"],
        ["https://*/*", "http://*/*"],
        [],
      ];
      if (JSON.stringify(rights) !== JSON.stringify(reviewed)) {
        throw new Error("The rights of the extension changed. Get a review and update this check.");
      }
    },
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
