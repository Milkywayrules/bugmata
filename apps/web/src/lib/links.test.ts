import { expect, test } from "bun:test";
import { linksFor } from "./links.ts";

const chrome = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/149.0.0.0 Safari/537.36";
const firefox = "Mozilla/5.0 (X11; Linux x86_64; rv:146.0) Gecko/20100101 Firefox/146.0";

test("each browser gets its own store page", () => {
  const settings = {
    VITE_CHROME_STORE_URL: "https://store.example/chrome",
    VITE_FIREFOX_STORE_URL: "https://store.example/firefox",
  };
  expect(linksFor(settings, chrome).store).toBe("https://store.example/chrome");
  expect(linksFor(settings, firefox).store).toBe("https://store.example/firefox");
});

test("a page that does not exist yet has no link", () => {
  expect(linksFor({ VITE_CHROME_STORE_URL: "" }, chrome)).toMatchObject({
    store: null,
    practice: null,
  });
  expect(linksFor({ VITE_CHROME_STORE_URL: "https://store.example" }, firefox).store).toBeNull();
});
