# WordsCount

WordsCount is an Obsidian plugin for tracking writing effort while you work.
It counts newly typed words, stores session history, and lets you compose status
bar counters for daily totals, rolling ranges, note counts, vault counts, and
pace comparisons.

## Features

- Track words added during the current writing session.
- Flush session totals to `database.json` every five minutes and on unload.
- Add configurable status bar entries for session, day, week, month, year,
  rolling ranges, total history, current note, selected text, and whole vault.
- Show active-average and pace views for writing momentum.
- Import and export the word-count database from plugin settings.
- Ignore paste events and large one-change word jumps so copied text does not
  inflate effort counts.

## Development

Install dependencies:

```sh
npm install
```

Run a production build:

```sh
npm run build
```

Run TypeScript checks:

```sh
npm run typecheck
```

Run the watch build while developing:

```sh
npm run dev
```

## Obsidian Install From Source

Build the plugin, then copy these files into an Obsidian vault plugin folder,
for example `.obsidian/plugins/wordscount/`:

- `src/main.js`
- `src/manifest.json`
- `src/styles.css`

Reload Obsidian or enable the plugin from Community plugins.

## Data Storage

Plugin settings are stored through Obsidian's normal plugin data mechanism.
Writing session history is stored separately in `database.json` inside the
plugin directory so it can be backed up, imported, or exported.

## Project Status

This is an early personal/open-source plugin. Review your backups before using
it in an important vault, especially when testing import/export behavior.
