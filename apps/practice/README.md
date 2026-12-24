# Practice app

A made-up shop with 16 known bugs. Use it to try usetarsee by hand, and to test it from capture to confirm. All people, orders and secrets in it are invented.

## Start it

It also runs on Node. It has no runtime dependencies and no build step.

```bash
bun src/main.ts                                    # every bug present, on port 4700
bun src/main.ts --port 4701 --fixed all            # every bug fixed
bun src/main.ts --port 4702 --fixed stale-search   # one bug fixed
```

Each server is one build of the shop. Two builds can run side by side. That is how a test gets a fix to confirm: it captures on a broken build and looks again on a fixed one. The page `/bugs` holds the answers, and the footer says which build you see. Press "Start over" before each bug, because one bug can get in the way of another.

## What is in it

| Bug | Page | What it tests in a report |
| --- | --- | --- |
| `stale-search` | Customers | The order of overlapping requests |
| `apostrophe-name` | Customers | A failed request made with `XMLHttpRequest` |
| `coupon-stays` | Cart | Steps across two pages, and a request that is missing |
| `order-without-coupon` | Checkout | An uncaught error |
| `day-early` | Checkout | The time zone. It does not happen west of Greenwich |
| `wrong-order` | Orders | Which of several equal buttons was pressed |
| `archives-too-many` | Orders | A checkbox |
| `double-refund` | Orders | Two equal requests from a double click |
| `enter-loses-note` | Orders | The Enter key and a page reload |
| `drag-to-end` | Products | Dragging |
| `capital-file-name` | Products | Choosing a file |
| `repeated-activity` | Activity | Scrolling |
| `endless-export` | Report | An unhandled rejection after a request that looks fine |
| `covered-save` | Settings | The window size |
| `capital-email` | Sign in | A refused sign-in, without its password |
| `valid-card-refused` | Pay | An embedded frame, or an honest note that it was not captured |

The shop also puts made-up secrets where real apps leak them: a password, a token, a cookie, a card number, page addresses and the console. They are listed in [planted-secrets.ts](src/planted-secrets.ts), except for the cookie, which is new for each visitor. None of them may appear in a report.

## Tests

Run `bun install` in the root of the repository first.

| Command | What it shows |
| --- | --- |
| `bun run test` | The server works, and the report checks catch bad reports |
| `bun run test:browser` | In Chrome and Firefox, each bug happens, disappears when it is fixed, and stays when only the others are fixed. Then it runs the loop test |
| `bun run test:loop` | The whole product: record each bug, send it, accept, reject a bad fix, confirm a good one, and no leaks |

The loop test needs `bun scripts/dev-services.ts`, `bun run build` and `bun run build:test` in the root first. It runs the real extension, server, web app and CLI on ports 4610 and 4611, with a new database each time.

It looks for the made-up secrets in the text of the report that the server gives back, and not in its pictures. The server hides secrets in addresses once more, so this does not show that the browser alone hid them. The tests of the extension do. It does not record video. [recorder.ts](test/recorder.ts) presses the buttons of the extension, and [product.ts](test/product.ts) does everything else.

The browser tests need Firefox, `geckodriver` and the Chromium of Playwright, from `bunx playwright install chromium`. Branded Chrome cannot load an extension this way. When there is no `chromedriver` of the same major version, Selenium downloads one, also when `CHROMEDRIVER_BIN` names another. To use other programs, set `CHROMEDRIVER_BIN`, `FIREFOX_BIN` and `GECKODRIVER_BIN`. In CI a missing browser is a failure. We use Selenium and not Playwright here, because Playwright cannot load an extension in Firefox. They run on Node, because Selenium did not start under Bun 1.4.5 in our container.

## Adding a bug

1. Describe it in [bugs.ts](src/bugs.ts), with the evidence a report needs.
2. Build it, with the correct behavior behind `isFixed("<id>")` in the page or `fixed.has("<id>")` in the server.
3. Add its steps and both results to [reproduce.ts](test/reproduce.ts).

The other bugs are present at the same time, so its steps must not run into one of them.
