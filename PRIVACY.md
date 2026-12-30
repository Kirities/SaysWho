# Privacy

SaysWho has no analytics, hosted service, account, external fonts, or embedded remote code.

## Browser

The extension runs on the top-level pages at `https://chatgpt.com/*` and `https://chat.openai.com/*`. It observes the website's conversation requests, matching continuation streams, supported WebSocket frames and conversation details the site already loads. It reads a response clone. The passive path preserves the original fetch promise. The extension never requests additional conversations, inspects authentication headers or accesses browser history.

Requests and responses may contain private chat text. Parsing takes place on the device. The monitor looks for an explicit model question in an outgoing message or in the matching parent question on a saved chat's current branch. On turns with a question, it checks up to 480 trailing characters of the visible assistant response to extract a model name. If stream data is missing, it can check the final paragraph of the same rendered reply by message ID. Only the extracted name passes to the interface as a self-report. The browser can read saved model fields when it opens chats synced from another device.

**Ask for the model** starts off. Enabling it adds a short instruction to eligible outgoing text messages before ChatGPT receives them. The extra line and the model's answer may appear in history, exports or shared conversations. ChatGPT handles them under your usual account settings. Switching it off stops additions on future turns.

SaysWho passes model labels, an effort label, status flags, timestamps and transient correlation IDs to its page UI. It retains up to 36 observations in page memory across chats in that tab. Reload or close to drop them. **Clear history** removes the current chat's observations. The site can supply saved labels again after a reload. The userscript stores no preferences on disk. The extension stores only preferences, including the model-question switch, in `chrome.storage.local`.

The optional notifications permission is requested only through the toolbar control. An enabled notification can reveal model names on your desktop or lock screen. Your operating system may retain that notification. Turn it off in the popup to revoke the permission. A copied report goes to your system clipboard and is subject to clipboard history and sync settings.

## Windows

The companion checks process names and window visibility to find a ChatGPT or Codex window. It asks Windows UI Automation for visible, non-password button, split-button and combo-box properties in the matched window. Names and help text can contain arbitrary text. Only a recognized selector with a generic or absent caption uses a model name from its help text. The companion keeps recognized model names, state flags and temporary control identifiers. Up to 24 observations from the current run appear in memory. A change can be shown as a tray notification. The app reads the Windows appearance preference, makes no network calls, installs no service, changes no startup settings, and does not inspect chat databases, keys or screenshots.

## Offline pages

The preview uses synthetic data. The behavior test accepts pasted integer lists and runs the bundled scorer locally. It never reads the clipboard in the background. Closing or reloading the page clears its application state. Use a trusted local browser. Browser extensions, the operating system and other software on your device can have independent access to what you display or copy.

## Reporting problems

Share a short description, client version, and synthetic example if possible. Review copied reports before sharing them. Do not attach a HAR file, network dump, full conversation, credentials, or another person's data.
