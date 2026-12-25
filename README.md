# Tasks Connect

Plan print jobs, track maintenance and reuse checklists inside Prusa Connect Local. Add a task from the dashboard, assign a printer and tick off each step without leaving the dashboard.

[Deutsch](README.de.md) · [Changelog](CHANGELOG.md)

![Tasks dashboard card with quick entry and due dates](docs/screenshots/dashboard-card.jpg)

## Features

- **Dashboard card.** Filter by printer or list, group by project and show only tasks due today or overdue. Pin important work and complete subtasks directly on the card.
- **Task editor.** Switch between visual editing and Markdown. Add links, tables, highlighted text and checklists, then preview how the task will look on the dashboard.
- **Repeatable jobs.** Duplicate a task, reuse a checklist template or import tasks from Markdown.
- **Local storage.** Export a JSON backup before moving installations. Restoring a backup replaces the current data.

| Visual editor and card preview | Markdown and live preview |
| --- | --- |
| ![Visual editor](docs/screenshots/editor-visual.jpg) | ![Markdown editor](docs/screenshots/editor-markdown.jpg) |

## Installation

The manifest targets Prusa Connect Local 0.1.0-beta.3 and later releases below 1.0.0. After Marketplace approval, open **Settings → Extensions**, search for **Tasks** and install it. In dashboard edit mode, add the **Tasks** card. Open **Tasks** in the sidebar to manage lists and templates.

If you installed an earlier local build, save a JSON backup first. A different module identity can have a separate data directory. Verify your tasks after switching installations.

## Storage and access

Tasks uses the host state API and falls back to a local file named `tasks-records.json` in the granted data directory. Without a directory grant the fallback path is temporary. Keep the Connect data directory persistent across container upgrades.

Shared lists are visible to other users of the instance. Private lists depend on the user identity supplied by the host. When no identity is supplied, requests share the same `local` identity.

## Build from source

Use Go 1.26.11 and Node.js 22 with npm. From the repository root, run

```sh
go mod verify
go test ./...
go build -o dist/tasks .
npm ci --prefix ui
npm test --prefix ui
npm run check --prefix ui
npm run build --prefix ui
```

The browser bundle is written to `dist/ui/index.js`. The [Marketplace workflow](.github/workflows/release.yml) builds the platforms listed in [module.yaml](module.yaml). See the [release guide](docs/RELEASE.md) for signing and submission.

## License

Tasks Connect is available under the [MIT License](LICENSE). See the [Prusa Connect license](PRUSA-CONNECT-LICENSE) for the Prusa SDK and UI components.
