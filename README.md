# UseRepro

Open source capture and sharing of bug reproductions, built so that an AI coding agent can act on them.

> **Status: planning.** There is no product code yet. Research and proposals come first.

```mermaid
flowchart LR
  A[QA captures a bug<br/>in the browser] --> B[Report with video, console,<br/>network and steps]
  B --> C[AI agent reads it<br/>through the CLI]
  C --> D[AI reproduces<br/>and fixes it]
  D --> E{QA confirms?}
  E -- yes --> F[Closed]
  E -- no --> A
```

## First release

- Browser extension for Chrome and Firefox
- Web app to view and share reports
- CLI that gives reports to AI agents

## Documentation

Start at [docs/](docs/README.md).

## License

- The app is licensed under [AGPL-3.0](LICENSE). This covers everything in this repository unless a folder has its own license file.
- The CLI will be licensed under [Apache-2.0](LICENSES/Apache-2.0.txt), with its own license file in its folder.
