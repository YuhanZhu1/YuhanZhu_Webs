# Decision Notes

Run from the repository root with Node 20+ and the existing server dependencies.

```sh
cd faithtalk/server
node decision-demo.js
```

Open http://127.0.0.1:3187/decision/practice for scripted UI testing. This loopback-only server uses fixed questions and sample comparisons, with no OpenAI client or dotenv loading. Stop with Ctrl+C.

For real model requests on IPv4 loopback only, run this from `faithtalk/server` with the existing OpenAI configuration.

```sh
node -r dotenv/config -e '
  const OpenAI = require("openai");
  const { createApp } = require("./server");
  const client = new OpenAI({ maxRetries: 0, timeout: 90000 });
  createApp(client).listen(3000, "127.0.0.1", () => console.log("Open http://127.0.0.1:3000/decision/"));
'
```

Open http://127.0.0.1:3000/decision/ and stop with Ctrl+C. This command uses port 3000 regardless of `PORT` and leaves `npm start` unchanged. The SDK reads the API key from the server environment. The configured model must support strict JSON schema and reasoning effort none. Requests may incur charges.

Pass the OpenAI client directly to `createApp(client)`. Wrapping it in an object causes an immediate 502 on submission.

## Languages

The interface supports English, 简体中文 and 한국어. The separate AI replies selector defaults to Auto. A manual choice of any of those three languages wins on the next request. Switching controls alone sends nothing, keeps the draft and leaves current analysis in place. Reload clears the session.

Auto follows the latest clear typed decision or answer. Short, numeric, ambiguous and button responses keep the last output language, initially the interface language. Clear script cues and high-confidence clusters of English or Spanish words can set a specific reply language. Other inputs may rely on the same model call to identify the language from the latest typed text. Detection and fluency are best effort. The interface and manual choices are English, Simplified Chinese and Korean. Practice includes a scripted Spanish follow-up for testing Auto.

The API accepts `locale` values `en`, `zh-CN`, `ko`, or `auto` with `auto: { source, fallback }`. Source identifies the decision, answer or neither (`none`). Fallback is the previous language code. Old requests without locale remain accepted.

## Trying the new controls

In practice mode, try the laptop example for two cards of quoted evidence. Answer once to see one-click choices and Other. The fourth question has a qualitative desire slider. No level submits until selected and confirmed. On the live endpoint the model chooses when to offer these controls. Numeric questions stay free text to avoid invented units or ranges.

The overview checks quotes against separate user-provided sentences or alternatives within a sentence. When categories cannot be verified, an explicit “A vs B” can still show verbatim headings with unknown fields. Shared constraints remain outside the per-option excerpts. It is supplementary to the full editable board. Editing the problem, options, facts or tradeoffs clears prior evidence. Independent preference edits keep the cards visible. Verify the meaning and attribution of quotes, which substring checks alone cannot establish. Legacy replies and unsupported controls use free text. Malformed core replies keep the previous state for retry.

A repeated question with minor wording changes may switch to a free-text question about obstacles or downsides. This is a limited text check, not a general semantic or translation detector. Errors keep the last accepted board. The response header `X-Decision-Error` on 502/504 gives a fixed stage (provider, incomplete, structure, language, question, repeat, analysis or timeout), without prompts, provider details or user content.

For a second example, paste “我在考虑周末上绘画课还是在家自学：绘画课每月300元，在家自学免费，两种都需要每周两小时。我希望有老师反馈，又在意时间灵活。” Both views keep the source-language headings and unambiguous named prices even if the model omits comparison data. Shared time and preferences stay outside the cards. Unverified fields are marked for confirmation. Pattern matching cannot parse every phrasing.

## Tests

Run `npm test` in that directory for mocked tests. For an isolated browser check, run `node decision-browser-check.js` with Chrome installed on macOS, or pass a Chrome executable path as the first argument. Run these from a full checkout. The browser check starts disposable loopback mocks and intercepts the Pages and Render requests with local fixtures in a fresh Chrome profile. No public traffic or real model is required. The intercepted home page loads just the main stylesheet and navigation script, not all site assets.

The live page sends the decision, up to six turns, current board and edited field names to POST /api/decision and OpenAI. View analysis uses the current draft without a request. Edits lock fields until unlocked. Update analysis sends the board again. Reload clears application state. No history is stored by the app. OpenAI requests set store to false, which does not guarantee zero provider retention.

Limits per request are 48 KB, 1,200 decision characters, 800 per answer, 600 per board field, 1,800 completion tokens and a 60-second model timeout. Each Decision Notes process allows 15 valid requests per address per minute, 40 total per minute, 200 per 24-hour window and four concurrent model requests. Fixed windows start at first use. Failed upstream attempts count. Restarts reset counters and extra instances have separate counters. These are not spending guarantees.

## Release checklist (pending approval)

1. Verify the Pages publishing branch and repository root, existing Render service and branch, auto-deploy rules, and rollback revision. A single push may trigger both services. Avoid publishing unrelated working-tree changes. Only publish public files. Check Pages artifact exclusions for server-only material.
2. The existing FaithTalk API URL comes from `faithtalk/index.html` and `faithtalk/assets/script.js`. Check the Render service still owns `https://yuhanzhu-webs.onrender.com`. The two apps share a process and an OpenAI client. No database or new credentials are required. Confirm the deployed project's billing organization and active credit grant in the API dashboard using account/project metadata only. Check remaining balance, expiry, paid fallback and auto-recharge. A credit grant is not a hard cap.
3. Keep the Render root at `faithtalk/server`, with Node 20+, `npm ci` for the host build, `npm start` for the server, and `/ping` for readiness. Existing variables are `OPENAI_API_KEY`, optional `OPENAI_MODEL`, platform `PORT` and optional FaithTalk `ALLOWED_ORIGINS`. Decision Notes has its own stricter origin policy. Do not put server environment values in the Pages directory.
4. Review the public client in `faithtalk/server/decision/`. Run `node decision-pages.js` from `faithtalk/server` to refresh the six explicitly listed static files in repository-root `decision/` after any frontend change. Include that directory in the Pages release. Local testing uses the Express URL above, not a static-only preview. Run both test commands before release.
5. After approval, release the backend first. Verify `/ping`, FaithTalk `/chat`, and a CORS preflight for `POST /api/decision` from the Pages origin. Then publish the root static files and homepage. Verify `https://yuhanzhu.com/decision/` with a synthetic example and check project usage. If both targets auto-deploy, stage backend and Pages changes separately. Roll back the Pages entry and snapshot first if necessary. Restoring the previous Render version also affects FaithTalk.

## Access and cost controls

Only the HTTPS apex and www Pages origins are accepted on Render. Local HTTP requests must have a matching loopback origin and host. Missing origins are rejected. The server checks before JSON parsing. CORS and Origin checks cannot authenticate non-browser clients. Use a durable shared quota and access controls before broad exposure if abuse or costs are a concern.

The default client address is the socket peer. Behind a proxy, visitors may share a limit. Do not trust arbitrary forwarded headers. Only consider the optional `DECISION_TRUST_RENDER_EDGE` flag after confirming all service traffic uses the trusted Render/Cloudflare ingress, no direct path can supply spoofed headers, and distinct test clients get separate limits. The opt-in also requires the Render platform marker, expected host, CF-Ray and a single valid CF-Connecting-IP. It does not change Express trust settings or FaithTalk limits. Do not log request bodies, answers, authorization headers or full provider errors. Check provider and platform log retention separately.
