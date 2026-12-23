# usetarsee

Open source capture and sharing of bug reproductions, built so that a human engineer or an AI coding agent can act on them.

> **Status: planning.** There is no product code yet. Research and proposals come first.
>
> The repository still has its working name, `userepro`.

```mermaid
flowchart LR
  A[QA captures a bug<br/>in the browser] --> B[Report with video, console,<br/>network and steps]
  B --> C1[Engineer accepts it<br/>in the web app]
  B --> C2[AI agent accepts it<br/>through the CLI]
  C1 --> D[Bug reproduced<br/>and fixed]
  C2 --> D
  D --> E{QA confirms?}
  E -- yes --> F[Closed]
  E -- no --> A
```

## First release

- Browser extension for Chrome and Firefox
- Web app to view, share and work on reports
- CLI that gives reports to AI agents

## Documentation

Start at [docs/](docs/README.md).

## License

- The app is licensed under [AGPL-3.0](LICENSE). This covers everything in this repository unless a folder has its own license file.
- The CLI will be licensed under [Apache-2.0](LICENSES/Apache-2.0.txt), with its own license file in its folder.
