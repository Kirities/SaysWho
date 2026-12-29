# How SaysWho interprets evidence

A picker label, a requested model, a reported route, and a behavioral similarity score answer different questions. If two backends produce the same observable records, a local monitor cannot distinguish them from those records alone.

## Live browser observations

1. Read `model` from the actual conversation POST, along with an optional effort setting. A default from the response does not fill a missing request.
2. Observe the JSON or SSE copy, including supported delta v1 channels. Only known metadata paths are projected. User messages, assistant prose, hidden steps and tool payloads are excluded from the answer label. A text claim of identity never changes the verdict.
3. If generation moves to WebSocket, associate a text envelope using the subscribed topic, a matching input or parent message, a request ID or a known assistant message ID. Reject mismatched conversations and ambiguous matches. The latest visible chat alone cannot own a frame.
4. Prefer a unique `resolved_model_slug` over `server_ste_metadata.metadata.model_slug`. Surface an explicit difference even when the latter echoes the request. Identical server labels alone leave the route unconfirmed. Optional `openai-model` and `x-openai-model` headers provide secondary evidence where available. The browser product may expose neither.
5. Preserve raw labels. Normalize case and the common dotted or dashed version spelling. A Work suffix difference alone is a variant. Explicit auto selection, automatic reasoning hints, and recognized research or image tasks do not generate mismatch alerts. Contradictory resolved IDs, incomplete parsing and missing information cannot produce a definitive alert.
6. Display a provisional change during a stream. Notify only after a completed explicit difference. No first-party UI warning is required. Reloaded DOM labels are shown separately when live records are unavailable.

One tab can have up to 16 active observations, each with bounded channel state. Idle streams expire after ten minutes. HTTP bodies larger than 3 MiB, individual events above 384 KiB, unknown transports, encrypted application payloads, renamed fields, and unsupported custom model IDs can result in incomplete or missing observations. The observer has no privileged view into the service. A page or another extension could alter observable fields.

## Windows observations

The desktop companion uses public [Microsoft UI Automation](https://learn.microsoft.com/dotnet/framework/ui-automation/ui-automation-overview) controls. Two consistent observations of a new picker label produce a selection-change report. To compare a reply label, the tracker looks for a visible generation cycle with a stable picker and a newly appearing reply control. It never upgrades a pre-existing label into proof about a new message. Very fast turns, nonstandard apps, localized labels, minimized windows and inaccessible controls can cause missed detections. UI comparisons are best effort, including across navigation within a single window.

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
| [Model Downgrade Monitor](https://github.com/DAIORANGE/chatgpt-model-downgrade-monitor) and [Model Route Inspector](https://github.com/Liuxd-1230/model-route-inspector) | Offer a page script and readable model fields without inferring identity from response speed. |
| [ModelTrace](https://github.com/xqy2006/ModelTrace) and [Dubias](https://github.com/Ikaleio/dubias) | Behavioral sampling is an optional, separately labeled test. Repeated samples consume ordinary usage. |
| [ChatGPT Question Indexer](https://github.com/xiaojie256/chatgpt-question-indexer) and [Codex Statusbar](https://github.com/dongyue-19/codex-statusbar) | Windows accessibility can expose app controls. Available roles vary by build. |

### Problems raised by users

- [Work mode and explicit fields](https://github.com/Liu-Bot24/chatgpt-route-inspector/issues/11) led to separate tests for a Work echo and a synthetic explicit difference.
- [Self-identification across picker settings](https://github.com/Liu-Bot24/chatgpt-route-inspector/issues/8) motivated a test where generated prose contradicts routing metadata.
- [Research task attribution](https://github.com/Liu-Bot24/chatgpt-route-inspector/issues/6) and [overlay obstruction](https://github.com/Liu-Bot24/chatgpt-route-inspector/issues/1) motivated a multi-stage state and a draggable compact indicator.
- [Browser-session discrepancies](https://github.com/openai/codex/issues/39861), [Windows reports](https://github.com/openai/codex/issues/71282), and [requests for provider-reported IDs](https://github.com/openai/codex/issues/33880) illustrate why transport evidence, app controls and separate diagnostic trials must stay distinct.

For public deployments, review the [service terms](https://openai.com/policies/terms-of-use/) and applicable browser-store or workspace rules. SaysWho is an independent local diagnostic tool.
