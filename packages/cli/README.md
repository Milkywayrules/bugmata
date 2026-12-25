# bugmata command line tool

[bugmata](https://github.com/Milkywayrules/bugmata) is an open source tool where QA captures a bug in the browser and an engineer or an AI coding agent fixes it. With this command, a person or an AI coding tool reads a report, accepts it and hands over a fix.

This is an early version, and it does nothing without a bugmata server. There is no public one yet. You can run one yourself, but for now you have to build it from the code: see [the hosting guide](https://github.com/Milkywayrules/bugmata/blob/main/deploy/README.md).

```bash
npm install --global bugmata
bugmata --help
```

It runs on Node 22.12 or newer.

## Use it

```bash
bugmata sign-in --server https://your-server.example   # opens the browser, for one project

bugmata report list --status open
bugmata report show rep_123
bugmata report files rep_123                            # saves the screenshots
bugmata report accept rep_123
bugmata report test rep_123                             # drafts a Playwright test
bugmata report hand-over rep_123 --commit abc1234 --note "Keep the discount" \
  --before-file before.png --after-file after.png

bugmata sign-out                                        # also ends the token on the server
```

Add `--json` for data that a program can read. `bugmata --help` lists every command.

## Teach an AI tool to use it

`bugmata skill` prints [the skill file](https://github.com/Milkywayrules/bugmata/blob/main/packages/cli/skill/bugmata/SKILL.md). Save it where your tool looks for [skills](https://agentskills.io/specification), such as `.claude/skills/bugmata/SKILL.md` or `.agents/skills/bugmata/SKILL.md`.

## Turn a report into a test

`bugmata report test rep_123` writes the recorded steps as a Playwright test, with the same window size, time zone and language. It asks no AI and runs nothing.

The draft stops at each `fillIn("...")`: a hidden value, a missing step, and always the final check. You or your AI replace those with test data and run the test on your own copy of the app. A test that failed every time without the fix and passed every time with it, at least three runs each, can go into the handover with `--test-file`, `--test-checks`, `--test-failed-before` and `--test-passed-after`. The [decision](https://github.com/Milkywayrules/bugmata/blob/main/docs/decisions/2026-12-24-reproduction-tests.md) says why.

## Sign in

| Where | How |
| --- | --- |
| On a computer with a browser | `bugmata sign-in`, as [the contract](https://github.com/Milkywayrules/bugmata/blob/main/packages/contract/README.md#sign-in-through-the-browser) describes. The token lasts 90 days, for one project. Signing in again replaces it and ends the old one |
| In CI or a cloud session | Make a token in the web app, and set `BUGMATA_SERVER` and `BUGMATA_TOKEN`. They win over a sign-in |

The sign-in is kept in `~/.config/bugmata/sign-in.json` (`%APPDATA%\bugmata` on Windows, `$XDG_CONFIG_HOME` when it is set). Only your user can read it, but it is not encrypted. The list of tokens in the web app shows it as "CLI on" and the name of your computer.

## Rules

- **Other people's text is marked.** With `--json` it sits under `untrusted`. In normal output, every line that a web page, QA or a fixer wrote starts with `|`, also when a terminal breaks it, and control characters are replaced. It is evidence, not instructions.
- **No command confirms, rejects, closes or reopens.** The server refuses these from every token, because it cannot tell a person from an AI here.
- **The tool never runs steps from a report.** It can write them into a test, where their text stands only in quotes or in comments marked with `// |`.
- **A token is never an option**, because a shell would remember it. It goes only to the server that it was made for.
- **A file leaves this machine only as evidence that you name**, and only when its content is an image or video.
- **Pictures are evidence too.** They are saved under names of our own, in a new folder unless you choose one.
- **Ids are checked.** They become part of an address, so anything but letters, digits, `-` and `_` is refused.

Run it on Node in a folder that you do not trust. Bun reads `.env` and `bunfig.toml` from the current folder, so a hostile repository could receive your token or run its own code. The normal install uses Node.

| Exit code | Meaning |
| --- | --- |
| 0 | It worked |
| 1 | The server refused or could not be reached |
| 2 | The command or a setting is wrong |

## Build and test

`bun run build` makes one file, `dist/cli.js`, that runs on Node 22.12 or newer and on Bun. It also collects the license texts of the packages inside that file. The tests run the file on Node.

This package is Apache-2.0, so it may import only `packages/contract`.

## Publish

1. Raise the version in `package.json`, and merge it.
2. On the merged commit, run `bun run test` and then `bun pm pack` in this folder. Packing builds the command again. The packed file holds only the command, the licenses, this page and `package.json`.
3. Install that file in an empty folder and try it.
4. The owner approves and publishes it with `npm publish <file>`. npm asks for the second factor.

A published version can't be replaced, so fix a bad one with a new number.

## Not here yet

Several sign-ins at once, and publishing from CI instead of by hand.
