# Roadmap

SaysWho 0.2.0 is a public preview. The [verification log](VERIFICATION.md) lists the checks completed so far. The next priority is to find out which signals people can actually see in their everyday clients.

## Next field checks

1. **Windows 10 and 11.** Run `SaysWho.exe --self-test`, then open the ChatGPT desktop app. Check the selector, a fresh reply, a fast reply, changing chats, minimize and restore, and pause. Repeat with display scaling at 125% and 150%. Document the app version and the labels available through UI Automation.
2. **Chrome and Edge.** Try a regular chat, an automatic selection and a long answer. Record which model fields appear at completion and whether a WebSocket handoff reaches the same report. Check the floating window and opt-in desktop notification with an OS notification center.
3. **Firefox and mobile browsers.** Check userscript injection timing and the offline lab on each supported browser. Document a working installation path before listing a client as tested.

Use synthetic fixtures to reproduce issues. A useful report includes the OS, app version, observation source, expected state and actual state. Leave out chat text, account details, network logs and tokens.

## Improving detection

- Compare the local route and self-report counters across client versions and model settings with known sample sizes. Keep missing fields separate from disagreement.
- Test the optional behavior comparison with independently labeled samples and held-out models. Report false matches and inconclusive results by model and reasoning setting before making accuracy claims.
- Evaluate additional public client signals, including rerouting events where an app exposes them. Preserve the source and time of each observation. A self-reported model name in generated text cannot settle a disagreement.

## Easier installation

Explore free distribution options for signed Windows releases and browser stores. Evaluate native macOS accessibility and mobile share actions where the operating system permits them. Keep the offline test available without an API key.

Monitoring stays passive by default. Model questions remain opt-in. SaysWho leaves model selection, refresh and retries to the person using the client.
