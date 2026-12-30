# How SaysWho interprets evidence

A picker label, a requested model, a reported route, and a behavioral similarity score answer different questions. If two backends produce the same observable records, a local monitor cannot distinguish them from those records alone.

## Live browser observations

1. Read `model` from the actual conversation POST, along with an optional effort setting. A default from the response does not fill a missing request.
2. Read a JSON or SSE copy, including supported delta v1 channels. Only known metadata paths can supply a route. A returned user message can supply a separate initial route if its ID matches the actual submitted input and that input did not already contain the field. Hidden steps, generated text and tool payloads cannot create a route.
3. When generation moves to WebSocket, match by topic, message, request, `turn_exchange_id` or `working_turn_id`. Reject mismatched conversations and ambiguous matches. If the server names a same-origin continuation URL, observe the site's fetch of that exact URL. SaysWho never fetches it independently.
4. Prefer a unique `resolved_model_slug` or the model in a final `response.completed` or `response.done` event or completed response object. Include `turn_analytics.server_ste_metadata` from the conversation stream when its identifiers agree with the turn. The receipt keeps the nested fields separate. A conflict between final sources prevents an alert. The server's `server_ste_metadata.metadata.model_slug` can echo the request even when the explicit route differs. A matching echo alone leaves the route unconfirmed. A differing assistant label remains visible.
5. Preserve secondary evidence, including model headers, the assistant label, initial response model, request and default labels returned by the server, and known runtime names. A runtime can host multiple models. A rendered `data-message-model-slug` can supplement a matching reply or stand alone as a page label.
6. Normalize case and the common dotted or dashed version spelling. A Work suffix or a snapshot date alone counts as a variant. Auto selection, automatic reasoning hints, recognized research or image tasks, contradictory final IDs and incomplete parses suppress route alerts.
7. Display a provisional change during a stream. Issue a route alert only for a completed explicit difference. No first-party UI warning is required.

One tab can have up to 16 active observations, each with bounded channel state. Idle streams expire after ten minutes. Large request or JSON bodies (about 3 MiB), individual SSE events above 384 KiB, unknown transports, encrypted application payloads, renamed fields and unsupported custom model IDs can cause gaps. A page or another extension could alter observable fields.

## Saved replies and model self-reports

When the page loads conversation details, follow the parent links from `current_node`. Skip hidden messages, tool results, unsuccessful turns and alternate branches. A saved route can supplement a completed live turn only if the conversation and assistant message IDs both match. A history-only row can show the server's saved request label, default and route. It cannot reconstruct the original outbound request. Recovered and historical differences do not fire new alerts.

To recover a self-report after a refresh or device sync, follow up to 16 parent links from the visible answer to its question. Stop at an intervening public answer, a missing node or a cycle. Only a matching model question permits reading the last part of the saved reply. Automatic questions require the tagged final line.

With **Ask for the model** enabled, a plain text message can receive a request for a tagged final line. The instruction allows `SaysWho: unknown`. The original request is sent once. A question the user already wrote can also qualify. Only a short, recognizable declaration counts. On a missed stream, the browser checks the same assistant message's rendered final paragraph up to four times. The name appears separately even if it disagrees with a route. A self-report alone cannot trigger a route alert.

**Recent activity** counts completed, single-stage turns in the current chat. The route count includes explicit final and recovered fields, excluding conflicting or incomplete results. Differences count live alerts and matching-history recoveries that differ from a captured request. The agreement fraction includes only turns with both a named route and a self-report. It measures consistency between two observations. Neither provides a reference label for measuring model identity accuracy.

## Windows observations

The desktop companion uses public [Microsoft UI Automation](https://learn.microsoft.com/dotnet/framework/ui-automation/ui-automation-overview) controls. Two consistent observations of a new picker label produce a selection-change report. A comparison requires a visible generation cycle with a stable picker and a newly appearing reply control. When a label appears between polls, a second observation confirms its presence and the app records it separately. Scrolling can also expose an old label. The polling interval ranges from 650 ms during generation to three seconds with no window. Pausing stops the timer. Nonstandard apps, localization, minimized windows and inaccessible controls can cause missed detections.

## Optional independent test

SaysWho uses ModelTrace's local challenge generator and default open-set decision rule. Three separate samples are required. Identical submissions, simple repeating blocks, excessive arithmetic sequences and invalid inputs are rejected before scoring. Unknown-source weight and near ties can lead to an inconclusive result. The weights are model-dependent statistical outputs, not a measured probability of which hardware or model served an earlier request. User settings, sampling, context, date, different routes between probes and missing library models affect interpretation.

## Research notes

Official documentation describes products and API contracts. Community links below document technical reports and design problems. None establish how often a particular account is rerouted.

| Source | Design implication |
| --- | --- |
| [OpenAI's model picker guide](https://help.openai.com/en/articles/20001354-choosing-a-model-in-chatgpt) | The slider, named selection and reasoning level are distinct. Automatic reasoning can be expected. |
| [Chat Completions reference](https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create) | The optional, deprecated `system_fingerprint` refers to backend configuration. It cannot identify arbitrary web replies. |
| [Codex app-server notifications](https://learn.chatgpt.com/docs/app-server) and [persistence policy](https://github.com/openai/codex/blob/8eb11e410dab255ba2cb9ab4545b73e4805a3e1a/codex-rs/rollout/src/policy.rs) | `model/rerouted` exists for supported clients and is transient. Absence in local history is inconclusive. SaysWho does not open a separate Codex session. |
| [ChatGPT Route Inspector](https://github.com/Liu-Bot24/chatgpt-route-inspector) and its [verification guide](https://github.com/Liu-Bot24/chatgpt-route-inspector/blob/e674207f35838d564b8c6a7742f5c3367cbbc643/docs/chrome-manual-verification.md) | Distinguish requested, resolved and assistant labels. The stream can hand off to a topic. |
| [ChatGPT Model Meter](https://github.com/pfz14/chatgpt-model-meter) | Check exchange and working turn IDs across transports. Keep the final response model separate from creation metadata. |
| [ChatGPT Model Resolver](https://github.com/brianbt/chatgpt_model_resolver) | The returned user message can carry a resolution field. Correlate it with the exact input and label it as initial. |
| [ChatGPT Receipts](https://github.com/Lex-au/chatgpt-receipts) | Show request, default, message and resolved names separately. |
| [ChatGPT Route & Degrade Checker](https://github.com/ktywb/ChatGPT-Route-Degrade-Checker) | Keep runtime clues separate from a named model. |
| [ChatGPT Route Checker](https://github.com/Yat-mo/chatgpt-route-checker) and [GPT-Monitor](https://github.com/Kaede-118/GPT-Monitor) | Check nested turn summaries and compare multiple fields. SaysWho only reads these summaries inside conversation data, without observing general analytics requests. |
| [Model Downgrade Monitor](https://github.com/DAIORANGE/chatgpt-model-downgrade-monitor) and [Model Route Inspector](https://github.com/Liuxd-1230/model-route-inspector) | Offer a page script and readable model fields without inferring identity from response speed. |
| [ModelTrace](https://github.com/xqy2006/ModelTrace) and [Dubias](https://github.com/Ikaleio/dubias) | Behavioral sampling is an optional, separately labeled test. Repeated samples consume ordinary usage. |
| [ChatGPT Question Indexer](https://github.com/xiaojie256/chatgpt-question-indexer) and [Codex Statusbar](https://github.com/dongyue-19/codex-statusbar) | Windows accessibility can expose app controls. Available roles vary by build. |

### Problems raised by users

- [Work mode and explicit fields](https://github.com/Liu-Bot24/chatgpt-route-inspector/issues/11) led to separate tests for a Work echo and a synthetic explicit difference.
- [Self-identification across picker settings](https://github.com/Liu-Bot24/chatgpt-route-inspector/issues/8) motivated a test where generated prose contradicts routing metadata.
- [Research task attribution](https://github.com/Liu-Bot24/chatgpt-route-inspector/issues/6) and [overlay obstruction](https://github.com/Liu-Bot24/chatgpt-route-inspector/issues/1) motivated a multi-stage state and a draggable compact indicator.
- [Browser-session discrepancies](https://github.com/openai/codex/issues/39861), [Windows reports](https://github.com/openai/codex/issues/71282), and [requests for provider-reported IDs](https://github.com/openai/codex/issues/33880) illustrate why transport evidence, app controls and separate diagnostic trials must stay distinct.

For public deployments, review the [service terms](https://openai.com/policies/terms-of-use/) and applicable browser-store or workspace rules. SaysWho is an independent local diagnostic tool.
