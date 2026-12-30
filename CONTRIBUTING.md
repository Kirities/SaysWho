# Contributing

Use English for code comments, issues, reviews and main documentation. Keep localized product strings and the separate Chinese guide up to date.

## Local checks

1. Install Node.js 22.12 or newer, npm, and the .NET 8 SDK for desktop work. Run `npm ci`.
2. Run `npm run build`. The unpacked extension is in `dist/extension`. The standalone files require no server.
3. Run `npx playwright install chromium --no-shell` followed by `npm run verify`. The suite uses a temporary browser profile and intercepted synthetic responses. It needs no account or API key. Set `CHROMIUM_PATH` only to a compatible test executable.
4. Run `npm run test:windows-core` and `npm run build:windows`. On Windows, run `windows/bin/Release/net48/SaysWho.exe --self-test` for a native WPF layout check.
5. Run `npm run release` to package the current outputs. Inspect `release/SHA256SUMS.txt` and test the extracted archives before publishing a release.

## Design constraints

- Keep monitoring passive by default. The model question requires an explicit opt-in and must stay in the same outgoing text turn. Never generate an extra probe, retry a request or modify a selection in the background.
- Label each source. Keep content, tokens, identifiers and account information out of exports.
- Build parser tests with synthetic inputs. Include an absent or contradictory case for each new positive signal.
- Keep UI Automation scoped to supported controls and processes. Document tested app versions and unverified paths separately.
- For visual changes, check narrow windows, both themes, keyboard navigation, and translated layouts. Run `node scripts/inspect.mjs` for additional screenshots.
- Include the third-party notices with redistributed copies of the lab.

## Bug reports

Describe the client, OS, version, expected result and observed result. Substitute sample model strings or use a redacted SaysWho report. Do not include real conversations, HAR files, tokens or exact account details. For a security or privacy concern, use a private reporting channel if available.
