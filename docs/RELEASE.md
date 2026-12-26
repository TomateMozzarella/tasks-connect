# Tasks im Prusa Marketplace veröffentlichen

## GitHub-Release

Unter `## <Version>` in [CHANGELOG.md](../CHANGELOG.md) die Versionshinweise eintragen und die Version in `module.yaml` prüfen. Der [GitHub-Release-Workflow](../.github/workflows/github-release.yml) startet beim Push eines passenden Tags wie `v0.2.1`. Er testet und baut Tasks, erstellt ein Installationsarchiv mit allen unterstützten Plattformen und übernimmt den Changelog-Abschnitt in die Release-Notizen. Archiv und SHA-256-Prüfsumme erscheinen unter [GitHub Releases](https://github.com/TomateMozzarella/tasks-connect/releases).

## Marketplace-Workflow

Der [Workflow](../.github/workflows/release.yml) startet ausschließlich manuell. Ein Push oder Tag löst keine Veröffentlichung aus. Der Workflow erstellt auch keinen separaten GitHub Release.

## Probelauf ohne Schlüssel

Nach dem ersten Push auf `main` die CI prüfen. Unter **Actions → Publish to Prusa Connect Marketplace → Run workflow** den Branch `main` auswählen und **Submit** deaktiviert lassen. Der [Prusa-Builder](https://github.com/prusa3d/prusa-connect-marketplace-publish/tree/56dae34cf597f36239b0fefea87d07de0c91d236) baut alle Plattformen und die UI. Ohne hinterlegten Schlüssel nutzt er im Probelauf einen temporären Schlüssel. Es erfolgt keine Einreichung.

## Einmalige Einrichtung

1. Im [GitHub-Repository](https://github.com/TomateMozzarella/tasks-connect/settings/environments) die Umgebung `release` erstellen. Wenn verfügbar, Freigabe durch einen Reviewer und Beschränkung auf Release-Tags einrichten.
2. Einen eigenen RSA-Signaturschlüssel für Tasks außerhalb des Projekts erzeugen. Das Beispiel für Git Bash setzt einen neuen, privaten Ordner voraus.

```bash
umask 077
mkdir "$HOME/tasks-connect-signing" && cd "$HOME/tasks-connect-signing" || exit 1
openssl genpkey -algorithm RSA -out private_key.pem -pkeyopt rsa_keygen_bits:3072
openssl rsa -pubout -in private_key.pem -out public_key.pem
```

3. In der Autorenkonsole des [Prusa Marketplace](https://plugin-marketplace.prusa3d.com) unter **Signing keys** den öffentlichen Schlüssel aus `public_key.pem` registrieren.
4. Den vollständigen privaten PEM-Inhalt als **Environment secret** namens `PRUSA_CONNECT_EXTENSION_SIGNING_KEY` in `release` hinterlegen. Alternativ mit angemeldeter GitHub CLI aus dem Schlüsselordner ausführen

```bash
gh secret set PRUSA_CONNECT_EXTENSION_SIGNING_KEY --repo TomateMozzarella/tasks-connect --env release < private_key.pem
```

Den privaten Schlüssel sicher sichern. Er gehört weder ins Repository noch in ein Issue oder einen Chat. Für den Upload stellt GitHub ein kurzlebiges OIDC-Token aus. Der Git-SSH-Schlüssel dient einem anderen Zweck.

5. In der Autorenkonsole unter **Trusted publishing** die Zuordnung für Tasks anlegen.

| Feld | Wert |
| --- | --- |
| Extension ID | `com.github.aux.tomatemozzarella.tasks-connect` |
| Repository | `TomateMozzarella/tasks-connect` |
| Workflow-Datei | `release.yml` |
| Environment | `release` |

## Version 0.2.1 einreichen

Die [Marketplace-Bilder und Beschreibung](marketplace/README.md) sind für die Erweiterungsseite vorbereitet. Das Titelbild steht in der Bilderliste an erster Stelle.

- Den geprüften Commit mit `v0.2.1` taggen und den Tag auf GitHub bereitstellen. Die Version muss mit `module.yaml` übereinstimmen.
- Den Workflow auf diesem Tag zuerst mit deaktiviertem **Submit** testen.
- Erst nach erfolgreichem Probelauf denselben Tag auswählen, die Änderungen aus dem [Changelog](../CHANGELOG.md) eintragen und **Submit** aktivieren. Gegebenenfalls die Umgebung freigeben.
- Der Builder übermittelt Paket und Quellcode zur Prüfung an Prusa. Den Status in der Autorenkonsole prüfen.
