import { fixed } from "./build.js";

export const isFixed = (id) => fixed.has(id);
export const find = (selector) => document.querySelector(selector);
export const rupiah = (amount) => `Rp${amount.toLocaleString("en-US")}`;
export const say = (message) => {
  find("[role=status]").textContent = message;
};

/** Creates an element. Text is always set as text and never as HTML. */
export function make(tag, props = {}, ...children) {
  const element = Object.assign(document.createElement(tag), props);
  element.append(...children);
  return element;
}

// The number of open requests, so that tests know when the page is at rest.
let open = 0;
function track(change) {
  open += change;
  document.documentElement.dataset.open = open;
}
track(0);

export async function request(method, path, body) {
  const token = localStorage.getItem("practice_token");
  const headers = {};
  if (body !== undefined && !(body instanceof File)) headers["content-type"] = "application/json";
  if (token) headers.authorization = `Bearer ${token}`;
  track(1);
  try {
    const response = await fetch(path, {
      method,
      headers,
      body: body === undefined || body instanceof File ? body : JSON.stringify(body),
    });
    return { ok: response.ok, status: response.status, text: await response.text() };
  } finally {
    // After the caller has shown the answer.
    setTimeout(() => track(-1));
  }
}

export const load = async (path) => JSON.parse((await request("GET", path)).text);

/** The same with the older browser interface, which many real apps still use. */
export function oldRequest(method, path, body, done) {
  const xhr = new XMLHttpRequest();
  xhr.open(method, path);
  xhr.setRequestHeader("content-type", "application/json");
  track(1);
  xhr.onloadend = () => {
    track(-1);
    done(xhr.status);
  };
  xhr.send(JSON.stringify(body));
}
