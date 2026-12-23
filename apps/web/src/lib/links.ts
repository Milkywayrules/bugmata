const GUIDES = "https://github.com/Milkywayrules/userepro/tree/main";

/** Settings of a build. A store page exists only once the store has accepted the extension. */
export interface LinkSettings {
  VITE_CHROME_STORE_URL?: string;
  VITE_FIREFOX_STORE_URL?: string;
  VITE_PRACTICE_URL?: string;
}

export function linksFor(settings: LinkSettings, userAgent: string) {
  const isFirefox = userAgent.includes("Firefox/");
  return {
    store: (isFirefox ? settings.VITE_FIREFOX_STORE_URL : settings.VITE_CHROME_STORE_URL) || null,
    practice: settings.VITE_PRACTICE_URL || null,
    extensionGuide: `${GUIDES}/apps/extension#run-it`,
    cliGuide: `${GUIDES}/packages/cli#readme`,
  };
}
