const LOCAL = new Set(["localhost", "127.0.0.1"]);

/** The server that a person typed, or what is wrong with it. */
export function readAddress(text: string): { server: string } | { problem: string } {
  const typed = text.trim();
  const url = URL.parse(/^[a-z][a-z0-9+.-]*:\/\//i.test(typed) ? typed : `https://${typed}`);
  if (!typed || !url || !["https:", "http:"].includes(url.protocol) || url.username) {
    return { problem: "Enter a web address, such as https://bugs.example.com." };
  }
  if (url.protocol === "http:" && !LOCAL.has(url.hostname)) {
    return { problem: "The address must start with https, so that nobody can read along." };
  }
  return { server: url.origin };
}
