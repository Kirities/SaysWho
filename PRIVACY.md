# Privacy

SaysWho has no analytics, hosted service, account, external fonts, or embedded remote code.

## Browser

The extension runs on the top-level pages at `https://chatgpt.com/*` and `https://chat.openai.com/*`. A main-world script observes matching first-party conversation POSTs and the relevant text frames of supported ChatGPT WebSockets. It returns the original fetch promise and reads a response clone. Request and response bytes may contain private chat text. Parsing is transient, on-device, and limited to model checks. The extension does not inspect authentication headers, request cookies, or the browser's history.

SaysWho passes model labels, an effort label, status flags, timestamps and transient correlation IDs to its page UI. It retains up to 36 observations in page memory across chats in that tab. Reload or close to drop them. **Clear history** removes the current chat's observations. A page's existing model attribute may still be visible. The userscript stores no preferences on disk. The extension stores only appearance and reminder preferences in `chrome.storage.local`.

The optional notifications permission is requested only through the toolbar control. An enabled notification can reveal model names on your desktop or lock screen. Your operating system may retain that notification. Turn it off in the popup to revoke the permission. A copied report goes to your system clipboard and is subject to clipboard history and sync settings.

## Windows

The companion checks process names and window visibility to find a ChatGPT or Codex window. It asks Windows UI Automation for visible, non-password button, split-button and combo-box properties in the matched window. Accessible names can contain arbitrary text. It keeps only recognized model names, state flags and temporary control identifiers. Up to 24 observations from the current run appear in memory. A change can be shown as a tray notification. The app reads the Windows appearance preference, makes no network calls, installs no service, changes no startup settings, and does not inspect chat databases, keys or screenshots.

## Offline pages

The preview uses synthetic data. The behavior test accepts pasted integer lists and runs the bundled scorer locally. It never reads the clipboard in the background. Closing or reloading the page clears its application state. Use a trusted local browser. Browser extensions, the operating system and other software on your device can have independent access to what you display or copy.

## Reporting problems

Share a short description, client version, and synthetic example if possible. Review copied reports before sharing them. Do not attach a HAR file, network dump, full conversation, credentials, or another person's data.
