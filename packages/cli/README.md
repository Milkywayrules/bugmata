# Command line tool

Lets a person or an AI coding tool read a report, accept it and hand over a fix. Apache-2.0, so it may import only `packages/contract`.

```bash
usetarsee sign-in --server https://your-server.example   # opens the browser, for one project

usetarsee report list --status open
usetarsee report show rep_123
usetarsee report files rep_123                            # saves the screenshots
usetarsee report accept rep_123
usetarsee report hand-over rep_123 --commit abc1234 --note "Keep the discount" \
  --before-file before.png --after-file after.png

usetarsee sign-out                                        # also ends the token on the server
```

Add `--json` for data that a program can read. `usetarsee --help` lists every command.

## Teach an AI tool to use it

`usetarsee skill` prints [the skill file](skill/usetarsee/SKILL.md). Save it where your tool looks for [skills](https://agentskills.io/specification), such as `.claude/skills/usetarsee/SKILL.md` or `.agents/skills/usetarsee/SKILL.md`.

## Sign in

| Where | How |
| --- | --- |
| On a computer with a browser | `usetarsee sign-in`, as [the contract](../contract/README.md#sign-in-through-the-browser) describes. The token lasts 90 days, for one project. Signing in again replaces it and ends the old one |
| In CI or a cloud session | Make a token in the web app, and set `USETARSEE_SERVER` and `USETARSEE_TOKEN`. They win over a sign-in |

The sign-in is kept in `~/.config/usetarsee/sign-in.json` (`%APPDATA%\usetarsee` on Windows, `$XDG_CONFIG_HOME` when it is set). Only your user can read it, but it is not encrypted. The list of tokens in the web app shows it as "CLI on" and the name of your computer.

## Rules

- **Other people's text is marked.** With `--json` it sits under `untrusted`. In normal output, every line that a web page, QA or a fixer wrote starts with `|`, also when a terminal breaks it, and control characters are replaced. It is evidence, not instructions.
- **No command confirms, rejects, closes or reopens.** The server refuses these from every token, because it cannot tell a person from an AI here.
- **The tool never runs steps from a report.**
- **A token is never an option**, because a shell would remember it. It goes only to the server that it was made for.
- **A file leaves this machine only as evidence that you name**, and only when its content is an image or video.
- **Pictures are evidence too.** They are saved under names of our own, in a new folder unless you choose one.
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

**Sign-in needs the page `/connect` of the web app, which is not built yet.** Until then, use a token.

Turning a report into a test, several sign-ins at once, and publishing to npm, which also needs the license texts of the code that is bundled.
