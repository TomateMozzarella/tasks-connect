# Tasks für Prusa Connect Local

Minimalistische, vollständig lokale Aufgabenliste als eigenständige Erweiterung für **Prusa Connect Local** (unabhängig von MCP und LayerUp).

[Aktuelle Version herunterladen](https://github.com/TomateMozzarella/tasks-connect/releases/latest) · [English](README.md) · [Änderungen](CHANGELOG.md)

## Dashboard

Auf diesem Dashboard stehen Druckvorbereitung und Wartung nebeneinander. Jede Tasks-Karte hat ihren eigenen Listenfilter.

![Vollständiges Prusa-Connect-Local-Dashboard mit Tasks-Karten für Druckvorbereitung und Wartung](docs/screenshots/dashboard-card.jpg)

## Demo

![Demo mit visueller Bearbeitung, Markdown und Karten-Vorschau in Prusa Connect Local](docs/screenshots/editor-demo.gif)

- **Kompakte Dashboard-Karte** (`contributes.cards: tasks`): Direkt auf dem Dashboard hinzufügbar, konfigurierbar (über den Dashboard-`Edit`-Modus) und direkt in der Karte bearbeitbar.
- **Eigene Bearbeitungsseite** (`contributes.pages: tasks`): Listen, Filter nach Drucker/Projekt/Status, wiederverwendbare Checklisten-Vorlagen, Dual-Mode-Editor (**Visuell** ↔ **Markdown**), Live- & Dashboard-Karten-Vorschau sowie Markdown-Export.
- **Lokale Persistenz**: Tasks verwendet die lokale `stateapi`. Ist sie nicht verfügbar, speichert Tasks die Daten in `tasks-records.json` im zugewiesenen Datenverzeichnis. Ohne Verzeichnisfreigabe wird ein temporärer Pfad verwendet.

Die Aufnahmen zeigen Tasks Connect mit Beispieldaten im Dark Mode und mit englischer Oberfläche.

[Visueller Editor](docs/screenshots/editor-visual.jpg) · [Markdown und Live-Vorschau](docs/screenshots/editor-markdown.jpg) · [Dashboard-Karte](docs/screenshots/dashboard-card.jpg) · [Einstellungen und Backup](docs/screenshots/settings.jpg)

---

## Kompatibilität

- **Zielversion**: `Prusa Connect Local 0.1.0-beta.3` (`require.core: ">=0.1.0-beta.3 <1.0.0"`)
- **SDK**: `github.com/prusa3d/prusa-connect/sdk` (`wire`, `wirerpc`, `routesapi`, `stateapi`, `extension`) & `@prusa/connect-ui` (`defineModule`, `host.register.page`, `host.register.card`)

---

## Dashboard-Karte: Verfügbare Interaktionen

1. **Hinzufügen & Konfigurieren im Dashboard-Edit-Modus (`Edit`)**:
   - Karte „Tasks“ im Dashboard-Karten-Picker auswählen und frei positionieren (auch in schmalen Spalten via `@container`-Responsive-Layout).
   - Über den registrierten Karten-Editor (`TasksCardEditor`) lassen sich Kartentitel, Listenfilter, Druckerfilter, maximale Anzahl Einträge sowie Sichtbarkeit von Unteraufgaben und erledigten Aufgaben einstellen.
2. **Direkte Interaktionen in der Karte**:
   - **Schnellerfassung**: Neue Aufgaben (optional direkt mit Fälligkeitsdatum) oben in der Karte anlegen.
   - **Abhaken**: Aufgaben und einzelne Unteraufgaben direkt abhaken (sofortige Synchronisation mit der Tasks-Seite).
   - **Inline-Bearbeiten (`✎`)**: Titel, Fälligkeit, Priorität ändern und neue Unteraufgaben direkt in der Karte hinzufügen.
   - **Anpinnen (`★`/`☆`)**: Angepinnte Aufgaben stehen immer oben (getrennt von der Textmarker-Funktion).
   - **Detailansicht (`↗` / Klick auf Titel)**: Öffnet die vollständige Aufgabe auf der Tasks-Seite (im Dashboard-Edit-Modus deaktiviert).
3. **Datumschips (Kalendertage in konfigurierter Zeitzone)**:
   - **Grau**: später (> 3 Tage)
   - **Gelb**: nächste 3 Tage (z. B. *„Morgen“*, *„In 2 Tagen“*)
   - **Orange**: *„Heute“*
   - **Rot**: überfällig (z. B. *„2 Tage überfällig“*)
   - **Neutral**: Aufgaben ohne Datum; erledigte Aufgaben zeigen keine aktive Fälligkeitswarnung.

---

## Besitz & Zugriff auf Listen

Bei fehlendem Benutzerkontext teilen sich alle die Kennung `local`. Private Listen bieten dann keine Trennung zwischen Personen.

- Prusa Connect Local übernimmt die Authentifizierung am Host und leitet den Benutzerkontext per Header (`X-Connect-User` / `X-Prusa-User` / `X-Remote-User`) an das Backend weiter; im lokalen Einzelbenutzerbetrieb greift der Fallback `local`.
- Jede Liste besitzt einen Eigentümer (`owner`) und eine Sichtbarkeit (`visibility`):
  - **`shared`** (Standard, z. B. Liste *Allgemein*): für alle lokalen Operatoren der Instanz sichtbar und bearbeitbar.
  - **`private`**: ausschließlich für den jeweiligen Eigentümer sichtbar und bearbeitbar (Aufgaben privater Listen werden serverseitig herausgefiltert).

---

## Markdown-Konventionen & Sicherheit

- **Textmarker-Hervorhebung**: `==markierter Text==` ↔ `<mark data-task-highlight="true">…</mark>`. Überlebt verlustfrei den Wechsel zwischen **Visuell** und **Markdown** sowie den Markdown-Export.
- **Links (`Strg+K` / Toolbar / Markdown)**: Nur sichere Link-Schemata (`https:`, `http:`, `mailto:`) werden erlaubt; unsichere Schemata (`javascript:`, `data:`) sowie Skript-/Event-Attribute werden durch den Allowlist-Sanitizer entfernt.

---

## Backup und Wiederherstellung

Vor einer Neuinstallation oder einem Wechsel von einer lokal installierten Variante ein JSON-Backup speichern. Eine Wiederherstellung ersetzt den aktuellen Datenbestand. Die Marketplace-Version kann unter einer anderen Modulkennung laufen und daher einen eigenen Speicher verwenden.

## Installation und Entwicklung

Das Installationsarchiv und seine Prüfsumme stehen unter [GitHub-Releases](https://github.com/TomateMozzarella/tasks-connect/releases/latest) bereit. Die Befehle für eine native Installation und Docker stehen im [Installationsabschnitt](README.md#installation). Zum Entfernen unter **Settings → Extensions** die Option **Tasks → Remove** wählen. Vorher ein Backup herunterladen.

[Lokaler Build und Tests](README.md#build-from-source) · [Marketplace einrichten](docs/RELEASE.md) · [Änderungen](CHANGELOG.md) · [Lizenz](LICENSE)
