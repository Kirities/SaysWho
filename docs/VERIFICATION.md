# Verification for 0.2.1

Tested in a Linux build environment on 2026-12-30 with Node.js 24.22.3, the .NET 8.0.428 SDK, Playwright 1.62.1 and Chrome for Testing 151.0.7922.34.

| Check | Result |
| --- | --- |
| JavaScript unit tests | 109 passed, covering parsing, stream boundaries, transport handoff, contradictory labels, privacy, saved history, opt-in text changes, self-reports and offline scoring |
| Browser integration | The unpacked MV3 extension loaded in a new profile. Synthetic HTTPS and WebSocket fixtures covered the report, popup, browsing history isolation, desktop picture-in-picture updates, toolbar badge, unmodified response bodies and user draft, themes and language changes. |
| Same-turn question | Intercepted requests verified the default-off behavior, one addition, one send, opt-out, saved route recovery, a late rendered answer, local agreement counts and unchanged composer text. A fresh page loaded a simulated synced conversation with only a saved self-report. |
| Additional routing coverage | Replayed nested server summaries, a server echo with a differing reply label and a runtime-only summary in the browser. Unit tests covered mismatched IDs, sibling branches and intervening tool steps. |
| Standalone pages | Six preview scenarios, viewport widths from 320 to 1440 pixels, English and Chinese, both themes and motion settings. The tested dark preview had no automatic axe WCAG 2 A/AA findings. Three synthetic number sequences produced a lab report. |
| Userscript | The built script ran at document start in a separate Chromium page-world test. |
| Windows logic | 92 platform-independent C# checks passed for accessible names and help text, picker IDs, stale labels, fast and complete turns, window changes and polling intervals. |
| Windows artifact | Cross-compiled a .NET Framework 4.8 AnyCPU Windows GUI application with zero errors and zero warnings. |

The tests did not use a signed-in ChatGPT account. They do not establish current endpoint availability for a particular user, actual backend weights, classifier accuracy, production app compatibility, Windows UI rendering, real operating-system notification delivery or performance under a specific userscript manager. Chrome, Edge, native Windows clients and other browser managers can differ by release.

## Quick acceptance check on a real device

1. Load the browser extension and refresh an existing chat once. Check the indicator on an ordinary message. Verify that typing and scrolling remain unaffected.
2. Open the report. Compare the explicit field, if present, with the request. Check an automatic turn separately. Do not export raw network logs.
3. Open the floating report, switch windows and send another message in the original tab. Verify that another chat has its own activity list.
4. On Windows, try the companion with ChatGPT in the foreground. Confirm that the picker label is correct, that previous badges do not trigger an immediate difference alert and that pause and exit work. In a build with no accessible selector, expect an unavailable or ambiguous state.
5. For an offline check, open the interactive preview and choose each scenario. The preview never sends a chat request.
6. Enable **Ask for the model** for one ordinary text message. Check the final line against the report, then disable the setting. If a route appears, compare the self-report count under **Recent activity**.
