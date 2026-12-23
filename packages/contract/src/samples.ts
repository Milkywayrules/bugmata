import type { CaptureInput } from "./capture.ts";

/** A small, invented capture for tests, Storybook and the first run. */
export const sampleCapture = {
  schema: "usetarsee.capture.v1",
  kind: "recording",
  client_id: "0198f3a2-6c1e-7b42-9d15-3f7a5c2e8b01",
  extension_version: "0.0.1",
  captured_at: "2026-12-01T03:15:00.000Z",
  duration_ms: 9400,
  page: { url: "https://shop.example/orders?coupon=[masked]", title: "Orders" },
  environment: {
    browser: "Chrome 149",
    os: "Windows",
    viewport: [1280, 800],
    device_pixel_ratio: 1,
    timezone: "Asia/Jakarta",
    language: "en-US",
  },
  not_captured: [
    "request_bodies",
    "typed_values",
    "url_parameters",
    "video",
    "microphone",
    "page_sound",
  ],
  redactions: { headers: 12, inputs: 1, urls: 1, secrets_in_text: 0 },
  steps: [
    { t_ms: 0, action: "navigate", url: "https://shop.example/orders" },
    {
      t_ms: 1200,
      until_ms: 2100,
      action: "type",
      role: "textbox",
      name: "Coupon",
      value: "[masked]",
      keystrokes: 6,
    },
    { t_ms: 2600, action: "click", role: "button", name: "Apply", nth: 1, of: 1, at: [612, 340] },
    {
      t_ms: 5200,
      action: "click",
      role: "button",
      name: "Clear order",
      nth: 1,
      of: 1,
      at: [980, 612],
    },
  ],
  network: [
    { id: 1, start_ms: 15, end_ms: 77, method: "GET", url: "/api/orders", status: 200 },
    { id: 2, start_ms: 2610, end_ms: 2790, method: "POST", url: "/api/coupon", status: 200 },
    {
      id: 3,
      start_ms: 5210,
      end_ms: 5290,
      method: "DELETE",
      url: "/api/orders/current",
      status: 500,
    },
  ],
  logs: [
    {
      t_ms: 5301,
      kind: "exception",
      text: "TypeError: discount is undefined",
      stack: "at total (cart.js:41:12)",
    },
  ],
  assets: [],
} satisfies CaptureInput;

/** A bug that had already happened, so there is only a picture of it. */
export const sampleScreenshot = {
  ...sampleCapture,
  kind: "screenshot",
  client_id: "0198f3a2-6c1e-7b42-9d15-3f7a5c2e8b02",
  duration_ms: 0,
  steps: null,
  network: null,
  logs: null,
  assets: [{ kind: "screenshot", media_type: "image/png", bytes: 2048, taken_ms: 0 }],
} satisfies CaptureInput;
