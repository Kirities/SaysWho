# SaysWho

**Which model answered?** SaysWho compares the model your ChatGPT tab requested with the IDs returned for each reply. A small indicator follows the conversation. Click it to see the evidence, compare a model's own answer or keep a report above your editor.

**[Download SaysWho 0.2.1](https://github.com/Kirities/SaysWho/raw/refs/heads/downloads/v0.2.1/SaysWho-0.2.1-All.zip)** · [Latest release](https://github.com/Kirities/SaysWho/releases/latest) · [Chinese guide](README.zh-CN.md) · [How it works](docs/EVIDENCE.md) · [Privacy](PRIVACY.md) · [Roadmap](docs/ROADMAP.md)

![SaysWho showing a simulated difference between GPT-6.3 Astra and GPT-6](docs/preview-en.png)

## Choose a version

Extract the full ZIP and open **`START-HERE.html`**. To try all six scenarios without signing in, open `SaysWho-Preview.html`. Upgrading from Scope? Disable the old version before loading SaysWho.

| Where you use ChatGPT | Start here | What you can see |
| --- | --- | --- |
| Chrome or Edge on Windows, macOS, Linux | [Browser ZIP](https://github.com/Kirities/SaysWho/raw/refs/heads/downloads/v0.2.1/SaysWho-Browser-0.2.1.zip) | Live comparisons, optional model self-reports, recent activity, notifications and a floating desktop window |
| Windows ChatGPT or Codex app | [Windows ZIP](https://github.com/Kirities/SaysWho/raw/refs/heads/downloads/v0.2.1/SaysWho-Windows-0.2.1.zip) | Experimental always-on-top observer for visible picker changes and reply badges |
| Browser with a compatible userscript manager | `SaysWho.user.js` | Page indicator and comparisons when the manager supports main-world execution at document start |
| Other clients, including native mobile or macOS apps | `Windows/SaysWho-Lab.html` in the full ZIP | An optional manual behavior test with local scoring in a JavaScript-capable browser |

SaysWho is free. Passive monitoring needs no API key, subscription to this tool, extra message, or backend. Your existing plan determines which ChatGPT features you can use. The optional behavior test uses three messages that you send yourself.

### Chrome and Edge

1. Extract the browser ZIP to a folder you will keep.
2. Open `chrome://extensions` or `edge://extensions`. Turn on **Developer mode** and choose **Load unpacked**.
3. Choose the folder containing `manifest.json`. In the all-in-one ZIP, this folder is `Browser`.
4. Reload existing ChatGPT tabs once. Send a message as usual.

Click the pill for a report. Drag the pill or title bar to move it. Open **Evidence** to see raw model IDs and copy a small JSON receipt. Open **Recent activity** to review earlier turns. The overlapping-window button floats this tab's report on supported browsers. **Escape** goes back or collapses the panel. The toolbar popup can hide the pill and opt in to desktop notifications.

### Ask once per reply

Turn on **Preferences → Ask for the model** once. On eligible plain text turns, SaysWho appends a short request to your outgoing message. The model can answer with a final line such as `SaysWho: GPT-6`. The addition can appear in your chat history and uses a few tokens in the same turn. There is no second message. The extension remembers the switch on this device. It starts off.

When you already ask for a model name in English or Chinese, SaysWho can read a direct answer without adding a question. It skips recognized attachments, retries, tool tasks and strict output formats. Turn the switch off when exact prompt text matters.

**Recent activity** shows how many finished turns had a route field, how often IDs differed and how often a self-report agreed with a comparable route. A self-report alone never triggers the route-change alert.

### Windows companion

On Windows 10 or 11 with .NET Framework 4.8, double-click `SaysWho.exe` in the extracted Windows folder. Bring a ChatGPT window to the front. Click the minus button to collapse the card, then click the pill to expand it. The tray menu controls pinning, language, theme, pause and exit. The companion is unsigned and runs as a normal user.

The companion reads visible controls. It compares a stable selection with a new reply badge after a generation cycle. A label that appears between checks is shown separately. It cannot see hidden server changes or add a model question. For live transport evidence in a desktop window, use the browser extension's floating report.

### Userscript

Open `SaysWho.user.js` in a compatible manager and save it as a new script. Reload the ChatGPT tab. Keep only one SaysWho monitor active on a page. Support depends on the manager's injection timing and the site's content policy. This build keeps preferences in memory and has no extension toolbar.

### Optional behavior test

Open `SaysWho-Lab.html` or choose **Behavior test** in the extension popup or Windows companion. Copy each prompt into a separate fresh chat using the same model and settings. Paste each number list back into SaysWho. No API credentials are needed. The prompts stay in Chinese to match the reference method. Discard any reply generated with a code tool.

The embedded [ModelTrace](https://github.com/xqy2006/ModelTrace) engine compares three samples with 23 reference labels. It can return **Inconclusive**. The result describes the test replies only. A fresh request can take a different route from yesterday's chat or even the previous message.

## What a report means

A request for `gpt-6.3-astra-wm` followed by `resolved_model_slug = gpt-6` produces **Model IDs differ**, even if the visible answer still says Astra. This is a synthetic example. When only the displayed model or an echo of the request is available, the report says so. A matching ID cannot authenticate model weights. A change alone cannot determine quality, compute budget or billing.

When ChatGPT loads a conversation again, SaysWho checks the visible branch for saved model fields. It can fill an earlier gap by matching the conversation and reply IDs. If you asked for a model name on another device, open the synced chat in your browser. A saved question and its answer can restore the self-report. Recovered labels stay separate from live alerts.

Monitoring is passive by default. SaysWho leaves model selection, refresh and retries to you. The web integration relies on undocumented fields that can change.

## Development

Use Node.js 22.12+ and npm. The Windows build also needs the .NET 8 SDK and restores Microsoft reference assemblies.

```sh
npm ci
npm run build
npm test
npx playwright install chromium --no-shell
npm run test:browser
npm run test:windows-core
npm run build:windows
npm run release
```

Load `dist/extension` for local development. Standalone HTML and userscript builds are in `dist`. The release command writes ZIPs and SHA-256 checksums to `release`. See [verification scope](docs/VERIFICATION.md) for the tested configurations.

## License

[MIT](LICENSE). ModelTrace is included under its [MIT license](vendor/modeltrace/LICENSE). See [third-party notices](THIRD_PARTY_NOTICES.md). SaysWho is an independent project with no affiliation with OpenAI. ChatGPT and Codex are trademarks of their respective owner.
