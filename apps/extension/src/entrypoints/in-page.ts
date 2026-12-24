import { defineUnlistedScript } from "wxt/utils/define-unlisted-script";
import {
  ANYONE,
  FROM_PAGE,
  type PageMessage,
  RAW_STACK,
  RAW_TEXT,
  TO_PAGE,
} from "../capture/channel.ts";
import { printCall, printError } from "../capture/print.ts";

/** Our own mistakes must never reach the page. */
function quietly<T>(work: () => T): T | undefined {
  try {
    return work();
  } catch {
    return undefined;
  }
}

/**
 * Runs inside the page while QA records. It watches requests and console messages
 * and never changes what they do. It takes no bodies.
 */
export default defineUnlistedScript(() => {
  // Taken before the page can replace them.
  const { stringify } = JSON;
  const { dispatchEvent, CustomEvent, Request, Headers } = window;
  const addListener = window.addEventListener.bind(window);
  if (!dispatchEvent.call(window, new CustomEvent(ANYONE, { cancelable: true }))) return;

  let active = true;
  const undo: (() => void)[] = [];

  function tell(message: PageMessage): void {
    if (!active) return;
    dispatchEvent.call(window, new CustomEvent(FROM_PAGE, { detail: stringify(message) }));
  }

  /** Watches the calls of one function. A proxy still looks like the original to the page. */
  function watch<K extends string>(
    owner: Record<K, unknown>,
    name: K,
    call: (original: Function, self: unknown, values: unknown[]) => unknown,
  ): void {
    const original = owner[name];
    if (typeof original !== "function") return;
    const watched = new Proxy(original, {
      apply: (target, self, values) =>
        active ? call(target, self, values) : Reflect.apply(target, self, values),
    });
    if (!quietly(() => ((owner[name] = watched), true))) return;
    undo.push(() => {
      // When the page has put something on top of ours, ours stays and does nothing.
      if (owner[name] === watched) owner[name] = original;
    });
  }

  let requests = 0;

  watch(window as never, "fetch", (original, self, values) => {
    const id = ++requests;
    quietly(() => {
      const [input, init] = values as [RequestInfo | URL, RequestInit | undefined];
      const request = input instanceof Request ? input : undefined;
      tell({
        type: "request",
        id,
        method: String(init?.method ?? request?.method ?? "GET"),
        url: new URL(request ? request.url : String(input), document.baseURI).href,
        headers: [...new Headers(init?.headers ?? request?.headers)],
      });
    });
    const answer = Reflect.apply(original, self, values) as Promise<Response>;
    // A page can have a `fetch` of its own that gives something else.
    if (!(answer instanceof Promise)) return answer;
    // The page gets this promise and not the original one. Otherwise the browser
    // would think that somebody handles an error that the page forgot.
    return answer.then(
      (response) => {
        quietly(() =>
          tell({
            type: "answer",
            id,
            status: response.status || undefined,
            headers: [...response.headers],
          }),
        );
        return response;
      },
      (error: unknown) => {
        quietly(() => tell({ type: "answer", id, error: printError(error).text }));
        throw error;
      },
    );
  });

  interface Call {
    id: number;
    method: string;
    url: string;
    headers: [string, string][];
  }
  const calls = new WeakMap<object, Call>();
  const xhr = XMLHttpRequest.prototype as unknown as Record<string, unknown>;
  watch(xhr, "open", (original, self, values) => {
    quietly(() =>
      calls.set(self as object, {
        id: 0,
        method: String(values[0]),
        url: new URL(String(values[1]), document.baseURI).href,
        headers: [],
      }),
    );
    return Reflect.apply(original, self, values);
  });
  watch(xhr, "setRequestHeader", (original, self, values) => {
    quietly(() => calls.get(self as object)?.headers.push([String(values[0]), String(values[1])]));
    return Reflect.apply(original, self, values);
  });
  watch(xhr, "send", (original, self, values) => {
    quietly(() => {
      const request = self as XMLHttpRequest;
      const call = calls.get(request);
      if (!call) return;
      call.id = ++requests;
      const { id, method, url, headers } = call;
      tell({ type: "request", id, method, url, headers });
      let why = "The request failed";
      const because = (reason: string) => () => {
        why = reason;
      };
      request.addEventListener("abort", because("The page stopped the request"), { once: true });
      request.addEventListener("timeout", because("The request took too long"), { once: true });
      request.addEventListener(
        "loadend",
        () =>
          quietly(() => {
            const lines = request.getAllResponseHeaders().split("\r\n").filter(Boolean);
            tell({
              type: "answer",
              id,
              status: request.status || undefined,
              error: request.status ? undefined : why,
              headers: lines.map((line) => {
                const colon = line.indexOf(":");
                return [line.slice(0, colon), line.slice(colon + 1).trim()];
              }),
            });
          }),
        { once: true },
      );
    });
    return Reflect.apply(original, self, values);
  });

  type Kind = Extract<PageMessage, { type: "log" }>["kind"];
  const log = (kind: Kind, { text, stack }: { text: string; stack?: string }) =>
    tell({ type: "log", kind, text: text.slice(0, RAW_TEXT), stack: stack?.slice(0, RAW_STACK) });
  const kinds: Record<string, Kind> = {
    log: "log",
    debug: "log",
    info: "info",
    warn: "warn",
    error: "error",
  };
  for (const [name, kind] of Object.entries(kinds)) {
    watch(console as never, name as never, (original, self, values) => {
      quietly(() => log(kind, printCall(values)));
      return Reflect.apply(original, self, values);
    });
  }
  watch(console as never, "assert" as never, (original, self, values) => {
    if (!values[0]) {
      quietly(() => {
        const { text, stack } = printCall(values.slice(1));
        log("error", { text: `Assertion failed: ${text}`, ...(stack && { stack }) });
      });
    }
    return Reflect.apply(original, self, values);
  });

  for (const name of ["pushState", "replaceState"] as const) {
    let isInside = false;
    const follow: Parameters<typeof watch>[2] = (original, self, values) => {
      // One change can pass both of our hooks, and counts once.
      if (isInside) return Reflect.apply(original, self, values);
      isInside = true;
      try {
        const result = Reflect.apply(original, self, values);
        tell({ type: "moved", replaced: name === "replaceState" });
        return result;
      } finally {
        isInside = false;
      }
    };
    watch(History.prototype as never, name as never, follow);
    // A hook that the page put on `history` itself can go around the prototype.
    if (Object.hasOwn(history, name)) watch(history as never, name as never, follow);
  }

  const listen = (name: string, listener: (event: never) => void) => {
    const guarded = (event: Event) => active && quietly(() => listener(event as never));
    addListener(name, guarded, true);
    undo.push(() => window.removeEventListener(name, guarded, true));
  };
  listen("error", (event: ErrorEvent) => {
    if (event instanceof ErrorEvent) {
      const { text, stack } = event.error ? printError(event.error) : { text: event.message };
      return log("exception", { text, ...(stack && { stack }) });
    }
    const target = (event as Event).target;
    if (!(target instanceof Element)) return;
    const address = (target as HTMLImageElement).src || (target as HTMLLinkElement).href;
    if (typeof address === "string" && address) {
      log("error", { text: `Could not load the ${target.localName} ${address}` });
    }
  });
  listen("unhandledrejection", (event: PromiseRejectionEvent) => {
    const { text, stack } = printError(event.reason);
    log("exception", { text: `Uncaught in a promise: ${text}`, ...(stack && { stack }) });
  });

  listen(ANYONE, (event: Event) => event.preventDefault());
  listen(TO_PAGE, () => {
    for (const each of undo.splice(0)) quietly(each);
    active = false;
  });
});
