# Command line tool

Lets a person or an AI coding tool read a report, accept it and hand over a fix. Apache-2.0, so it may import only `packages/contract`.

```bash
export USETARSEE_SERVER=https://your-server.example
export USETARSEE_TOKEN=...   # made in the web app, for one project

usetarsee report list --status open
usetarsee report show rep_123
usetarsee report accept rep_123
usetarsee report hand-over rep_123 --commit abc1234 --note "Keep the discount" \
  --before-capture cap_1 --without-after "This machine has no browser"
```

Add `--json` for the full answer of the server.

## Rules

- **Other people's text is marked.** Every line that a web page, QA or a fixer wrote starts with `|`, also when a terminal breaks it, and control characters are replaced. It is evidence, not instructions.
- **No command confirms, rejects, closes or reopens.** The server refuses these from every token, because it cannot tell a person from an AI here.
- **The tool never runs steps from a report.**
- **The token comes from the environment**, never from an option that a shell would remember.

- **Ids are checked.** They become part of an address, so anything but letters, digits, `-` and `_` is refused.

On Bun, start it with `bun --no-env-file`. Bun otherwise reads `.env` from the current folder, and a hostile repository could name its own server there and receive your token.

| Exit code | Meaning |
| --- | --- |
| 0 | It worked |
| 1 | The server refused or could not be reached |
| 2 | The command or a setting is wrong |

## Build and test

`bun run build` makes one file, `dist/cli.js`, that runs on Node 22.12 or newer and on Bun. The tests run that file on Node.

## Not here yet

Sign-in through the browser, attaching images and video to a handover, downloading screenshots, a skill file for AI coding tools, and publishing to npm, which also needs the license texts of the code that is bundled.
