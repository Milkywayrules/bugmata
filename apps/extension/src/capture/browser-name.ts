const SYSTEMS: Record<string, string> = {
  mac: "macOS",
  win: "Windows",
  linux: "Linux",
  cros: "ChromeOS",
  android: "Android",
};

/** The server refuses a system that it does not know, so the report says nothing then. */
export const systemName = (os: string): string | undefined =>
  Object.hasOwn(SYSTEMS, os) ? SYSTEMS[os] : undefined;

const NAMES = { Edg: "Edge", OPR: "Opera" } as const;

/** The server knows only a few names, so any other browser goes by its engine. */
export function browserName(agent: string): string {
  const [, name, version] =
    // These also say Chrome, before their own name.
    /\b(Edg|OPR|Vivaldi)\/(\d+)/.exec(agent) ??
      /\b(Firefox|Chrome)\/(\d+)/.exec(agent) ??
        // No browser that can run this extension gets here.
        ["", "Chromium", "0"];
  return `${NAMES[name as keyof typeof NAMES] ?? name} ${version}`;
}
