# Changelog

## 0.2.1 · 2026-12-30

- Read nested server summaries in conversation streams, final JSON response objects and additional delta paths.
- Surface a differing answer label even when the server echoes the requested model.
- Recover a self-report from a synced chat when the matching question and answer are still visible. Keep unasked mentions, tool results and sibling branches out of the report.
- Recognize more direct English and Chinese answers to model questions. Show a known runtime by name when the model ID is missing.

## 0.2.0 · 2026-12-30

- Renamed Scope to SaysWho across browser, desktop and standalone tools.
- Added the black and white overlapping circles icon and simplified the interactive preview.
- Followed additional turn IDs, exact stream continuation URLs and final response fields.
- Recovered missing model IDs from the current branch when the site reloads a conversation.
- Added an opt-in question to ordinary text messages, with self-reports shown alongside route evidence and an agreement count in recent activity.
- Added a sixth interactive scenario, short navigation transitions and reduced-motion support.
- Expanded Windows selector and badge recognition. Fast replies can now show a separate label without a mismatch alert. Polling slows when the app is in the background.

## 0.1.0 · 2026-12-28

Initial public-preview build.

- Chromium extension and standalone userscript for model field comparisons.
- Local per-turn reports, a draggable pill, optional notifications and document picture-in-picture.
- Experimental Windows UI Automation companion for visible model labels.
- Standalone offline ModelTrace behavior test and interactive scenario preview.
- English and Simplified Chinese UI, English documentation and a separate Chinese guide.

See [verification](docs/VERIFICATION.md) for the tested environments.
