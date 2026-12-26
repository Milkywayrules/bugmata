# Versioning

We version at three levels, because they answer different questions and change at different speeds.

```mermaid
flowchart TB
  P[Planning: a milestone<br/>What are we working toward?] --> R[Product: a release<br/>What did users get?]
  R --> T1[web app and API<br/>app@0.3.0]
  R --> T2[extension<br/>extension@0.3.1]
  R --> T3[CLI<br/>cli@0.2.0]
  T1 --- F[Report format<br/>format 1]
  T2 --- F
  T3 --- F
```

## Technical: what exactly is this code?

Each part that ships by itself has its own [semantic version](https://semver.org/) and git tag:

| Part | Tag | Notes |
| --- | --- | --- |
| Web app and API | `app@X.Y.Z` | They deploy together, so they share one version. |
| Browser extension | `extension@X.Y.Z` | Plain numbers only, because [Chrome](https://developer.chrome.com/docs/extensions/reference/manifest/version) does not accept suffixes such as `-beta`. |
| CLI | `cli@X.Y.Z` | Commands, flags and output that scripts can read are its public interface. |

- Versions stay at `0.x` until the first public release. In `0.x`, a breaking change raises the middle number.
- Commit types decide the next version: `fix` raises the last number, `feat` the middle one, and `!` marks a breaking change.
- A published tag never moves. Fix a bad release with a new one.

**The report format has its own number.** People update the extension, the CLI and a self-hosted server at different times, so every report states its format as a whole number. New optional fields keep the number. A change that breaks older readers raises it, and the server and CLI keep reading older numbers.

## Product: what did users get?

A product release is a set of versions that were tested together, such as "Release 1: app 0.3.0, extension 0.3.1, CLI 0.2.0". It is a GitHub release with the tag `release-N` and notes written for users, not a list of commits.

Production releases need the owner's approval. Staging does not.

## Planning: what are we working toward?

A plan is a GitHub milestone named after its outcome, such as "QA can capture and share a bug". Milestones have no version number, because plans change and a number would look like a promise. A milestone closes with one or more product releases.

## How this fits the workflow

One milestone is one outcome, and it closes with the product release that delivers it. The work itself is recorded in pull requests. An issue is only for a bug or an idea that waits. The [operating model](operating-model.md#4-state-machines) says how work moves.

## Still open

- The release tool. None is chosen yet. release-please is an idea, and the [operating model](operating-model.md#7-versioning) lists what it would have to show first.
