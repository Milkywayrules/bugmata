import { expect, test } from "bun:test";
import { browserName, systemName } from "./browser-name.ts";

const chrome =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36";
const firefox = "Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0";

test("names the browser in the way that the server accepts", () => {
  expect(browserName(chrome)).toBe("Chrome 159");
  expect(browserName(`${chrome} Edg/159.0.3.1`)).toBe("Edge 159");
  expect(browserName(`${chrome} OPR/130.0.0.0`)).toBe("Opera 130");
  expect(browserName(`${chrome} Vivaldi/8.1`)).toBe("Vivaldi 8");
  expect(browserName(`${chrome} YaBrowser/26.1`)).toBe("Chrome 159");
  expect(browserName(firefox)).toBe("Firefox 140");
  expect(browserName(`${firefox}b3 Waterfox/6`)).toBe("Firefox 140");
  expect(browserName("Something else")).toBe("Chromium 0");
});

test("leaves out a system that the server does not know", () => {
  expect(systemName("mac")).toBe("macOS");
  expect(systemName("openbsd")).toBeUndefined();
  expect(systemName("constructor")).toBeUndefined();
});
