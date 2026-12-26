# Tasks Connect

Plan print jobs, track printer maintenance, and reuse checklists in Prusa Connect Local. Add tasks from the dashboard and check off subtasks while you work.

**[Download the latest release](https://github.com/TomateMozzarella/tasks-connect/releases/latest)** · [Deutsch](README.de.md) · [Changelog](CHANGELOG.md)

## Dashboard

See print preparation and maintenance on the same Prusa Connect Local dashboard. Each Tasks card can have its own list, grouping, and sort order.

![Full Print Workshop dashboard with Tasks cards for print preparation and maintenance](docs/screenshots/dashboard-card.jpg)

## Demo

Open Tasks from the dashboard, switch on the card preview, and compare the visual editor with Markdown. The demo ends back on the dashboard.

![Full-page demo navigating from the dashboard to Tasks, through its editor previews, and back](docs/screenshots/editor-demo.gif)

## Features

- **Dashboard card.** Add tasks, pin important work, and complete subtasks directly on the card. Filter by printer, list, or due date and group by project.
- **Lists and filters.** Organize tasks into shared or private lists. Find work by printer, project, or completion status.
- **Task editor.** Switch between visual editing and Markdown. Add links, tables, highlighted text, and checklists. Preview the Markdown and the dashboard card as you edit.
- **Repeatable jobs.** Duplicate a task, reuse a checklist template, or import tasks from Markdown.
- **Backup and restore.** Export a JSON backup of your local data and restore it from the Tasks page.

## Screenshots

Tasks Connect running in Prusa Connect Local with sample tasks.

![Tasks Connect visual editor with lists, projects, a PETG checklist, and the card preview switch turned on](docs/screenshots/editor-visual.jpg)

<details>
<summary>Markdown and settings</summary>

![Markdown editor with a live preview and tabs for switching previews](docs/screenshots/editor-markdown.jpg)

![Tasks settings with the micro-animations switch and JSON backup controls](docs/screenshots/settings.jpg)

</details>

## Installation

The manifest requires Prusa Connect Local 0.1.0-beta.3 or later, below 1.0.0. Download the `tasks-connect-<version>.tar.gz` installation archive and its checksum from [GitHub Releases](https://github.com/TomateMozzarella/tasks-connect/releases/latest).

<details>
<summary>Native installation</summary>

Use the configuration file for your running server.

```sh
prusa-connect module add github.com/local/tasks-connect@0.2.1 \
  -config /path/to/config.yaml -from ./tasks-connect-0.2.1.tar.gz -approve
```

Restart Prusa Connect Local after installing.

</details>

<details>
<summary>Docker installation</summary>

Adjust the container name and configuration path for your setup.

```sh
docker cp ./tasks-connect-0.2.1.tar.gz prusa_connect:/tmp/tasks-connect-0.2.1.tar.gz
docker exec prusa_connect /prusa_connect module add github.com/local/tasks-connect@0.2.1 \
  -config /config/config.yaml -from /tmp/tasks-connect-0.2.1.tar.gz -approve
docker restart prusa_connect
```

</details>

Open **Tasks** in the sidebar to manage lists and templates. Add the **Tasks** card in dashboard edit mode.

If you installed an earlier local build, save a JSON backup first. A different module identity can have a separate data directory. Verify your tasks after switching installations.

## Storage and access

Tasks uses the host state API and falls back to a local file named `tasks-records.json` in the granted data directory. Without a directory grant the fallback path is temporary. Keep the Connect data directory persistent across container upgrades.

Shared lists are visible to other users of the instance. Private lists depend on the user identity supplied by the host. When no identity is supplied, requests share the same `local` identity.

<details>
<summary>Update and uninstall</summary>

Before updating, export a JSON backup. Repeat the installation with the new version and matching archive. Keep the module path and server configuration from your existing installation so Tasks can reuse its data.

To uninstall, open **Settings → Extensions → Tasks → Remove**.

</details>

## Release notes

Each GitHub release includes an installation archive, a SHA-256 checksum, and the notes from [CHANGELOG.md](CHANGELOG.md).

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
