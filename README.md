# SecondAttempt

**[Launch the live demo](https://tusharg007.github.io/SecondAttempt/)** | [Try Mira without a key](https://tusharg007.github.io/SecondAttempt/desk.html)

SecondAttempt is a missed-delivery voice agent for English, Hindi and Hinglish. Try the simulated courier workflow or connect your own Bolna agent for a live browser call.

[See the prompt experiment](experiment.json) · [Read the incident review](INCIDENT.md) · [Inspect the SQL](lab/audit.sql)

[![Choose between the keyless delivery demo and a Bolna web call](voice-setup.jpg)](https://tusharg007.github.io/SecondAttempt/)

## Try it in under a minute

1. Select **Open demo** on the [setup screen](https://tusharg007.github.io/SecondAttempt/) or go straight to the [keyless desk](https://tusharg007.github.io/SecondAttempt/desk.html). Choose **Start voice call** for hands-free turns, **Talk** for a single turn, or use the suggested replies. **Pause voice** stops automatic listening. Pick a voice and speed under **Voice settings**. The language and failure mode are selectable before the first reply. **New case** resets the conversation.
2. Confirm this is your order and choose Monday. Say “Haan, par Monday nahi. Tuesday ko bhejna.” A correction replaces the proposal. You can speak while Mira is talking. The browser version stops playback when recognition returns a non-echo speech result.
3. Ask “What time?” The POST count should still be zero. After the date is read back, say “Yes, submit it.”
4. Inspect the trace. The default courier saves the request but returns a simulated 504. A status lookup finds the matching receipt. There is one submission.
5. Change to **Timeout · unresolved** in a new case. Without a receipt the same conversation ends pending. Open **Case report** to export the evidence.

The workflow is inspired by [how merchants handle non-delivery reports](https://support.shiprocket.in/support/solutions/articles/43000664210-how-to-process-an-ndr-). All orders, dates and courier failures are fictional. No real courier or phone calls are involved.

### What happens when the courier times out?

The buyer switches from Monday to Tuesday. The courier saves Tuesday but its reply times out. Mira checks the receipt before confirming the date. The event trace shows one submission and a matching receipt.

![Tuesday accepted after one submission and a receipt lookup](delivery-receipt.jpg)

## Bring your own Bolna agent on GitHub Pages

The [setup screen](https://tusharg007.github.io/SecondAttempt/) also supports calls to a visitor’s own agent using [Bolna’s public widget key](https://www.bolna.ai/docs/developer-resources/sdks/web-widget). No server or software installation is required.

1. In **Bolna → Developers → Web widget**, create a public key. Allow the hostname `tusharg007.github.io` without the scheme or project path. Set conservative domain, concurrency, duration and daily limits. Other projects on the same hostname share the origin. The widget can call agents in the key owner's account.
2. Enter that `pk_` key and the agent ID from the same account. Use an isolated test agent. Expand **Build your own copy of Mira** for the prompt and hangup rule. Connecting an existing agent leaves its configuration and tools unchanged.
3. **Continue to call desk** checks the input format and loads the pinned SDK. Only **Start Bolna call** requests a session. Bolna verifies your settings then, processes audio and charges the widget owner for calls. **Clear & change setup** clears the tab’s configuration. No values are placed in URLs or saved in browser storage by the app.

Keep account API keys private. The public mode shows call activity, audio level and the execution ID. Open Bolna call history for transcripts. Live Deepgram captions and automatic transcript retrieval are available in the [local lab](#optional-bolna-web-calls). The hosted agent runs independently of the courier simulator.

## Keyless demo and local service

| | Hosted demo | Local service |
|---|---|---|
| Voice | Browser speech recognition and synthesis | Browser or Deepgram transcription with Deepgram, Sarvam or browser playback |
| Intent | Contextual date parsing and local FAQ retrieval | Local interpretation plus optional Groq dialogue and case memory |
| Courier | In-memory simulator | Loopback HTTP endpoints and SQLite |
| Investigation | Per-case trace and JSON export | Also persists sessions and provides SQL counts at `/audit` |
| Privacy | No application server. Browser speech services may process audio remotely. | Local transcript database. Groq mode sends the reply, phase, date and selected delivery facts and up to eight recent dialogue messages to Groq. |

Browser [speech recognition support varies](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition). Use a compatible Chrome installation, grant microphone access yourself and use fictional details. Voice availability depends on installed languages. Typed and suggested replies remain available. The browser mode reopens listening after brief silence or empty recognizer results, up to four consecutive restarts. Longer idle periods, hiding the tab or denying access pause the session. Browser voices and echo cancellation vary by device. Browser playback completion is a client signal, not proof the person heard the audio. This is a sandbox.

## Enhanced voice on localhost

Run `node voice-local.mjs` with `DEEPGRAM_API_KEY` and optionally `GROQ_API_KEY` in the environment, or supply a private settings file as the first argument for these two values. Open [the voice desk](http://127.0.0.1:4180) and choose **Start voice call**. The desk defaults to Deepgram and enables Groq when configured. Only use fictional details. Cloud services can incur charges.

**Indian voice option** — Add `SARVAM_API_KEY` to the project’s ignored `.env` file or set it in the server environment. Refresh after editing the file. Choose **Sarvam India** before starting voice, then use **Voice settings → Replay last reply** to compare [Simran and Aparna](https://docs.sarvam.ai/api/api-guides-tutorials/text-to-speech/voices). Sarvam receives Mira’s reply text. Deepgram still receives the microphone segments. Never put a key in client code or commit a settings file.

### What happens during a turn

1. The [audio processor](mic-worklet.js) keeps 300 ms of pre-roll, detects sustained energy during playback and ends a segment after 760 ms of quiet. The browser requests noise suppression and echo cancellation. A loud room can trigger the detector. Use a headset for interruptions.
2. [Deepgram Nova-3](https://developers.deepgram.com/reference/speech-to-text/listen-pre-recorded) transcribes each complete segment. The desk shows elapsed request times. This is a turn-based cascade, with no token or partial-transcript streaming.
3. After recipient confirmation, [Groq dialogue](dialogue.mjs) uses [delivery facts](knowledge.mjs), recent dialogue, the proposed day, prior choice and topic. For example, ask “For what?” and “Work for what reason?” Then ask “Why did delivery fail?” The first two refer to redelivery. The courier gave no cause for the earlier failure. When an answer fails the wording checks, Mira uses a local response. These checks are heuristic.
4. The [decision policy](agent.mjs) controls dates, consent, tools and receipts. An interrupted date read-back cannot authorize a submission. The model can veto an ambiguous approval. The event trace distinguishes generated answers and local wording.
5. Choose [Deepgram Aura-2](https://developers.deepgram.com/docs/tts-models) for English (Andromeda or Thalia), browser playback for Hindi, or [Sarvam Bulbul v4 Flash](https://docs.sarvam.ai/api-reference/text-to-speech/convert) for Indian English and Hindi. Audio is held in memory. Transcripts are stored locally in `mira-voice.sqlite`.

Per process, the demo allows 60 uncached synthesis requests, 100 transcriptions and 60 Groq requests. Speech authentication or rate-limit failures suspend that provider. A Groq failure switches the conversation to local rules. Launching the server alone makes no provider calls.

## Optional Bolna web calls

Use the [Bolna Web Call SDK](https://github.com/bolna-ai/web-call/tree/v3.0.1) to run an independent hosted conversation. The local voice desk keeps its own speech and courier pipeline. This companion has no access to that desk’s transcript or its courier tools.

1. Run `node bolna-local.mjs` or double-click `Start-Bolna.cmd` on Windows. Open [the call lab](http://127.0.0.1:4181/) to get the Mira prompt and greeting. You can also reach it from **Bolna call lab** on the local desk. Stop the companion with Ctrl+C.
2. In the [Bolna dashboard](https://platform.bolna.ai/), create a dedicated test agent, paste the prompt and greeting, and configure the voice and language. Leave external actions and tools disconnected. Turn on **Agent → Hangup using a prompt** and paste the [completion rule](hangup.txt). Set a short final message per language under **Engine**. Save the agent and copy its ID. Generate a key under **Developers → API Keys**.
3. Set `BOLNA_API_KEY` and `BOLNA_AGENT_ID` in the project’s ignored `.env` file or in the server environment. Refresh after editing the file. The configured page loads a pinned SDK from jsDelivr. The API key stays on the server. Keep the lab on loopback only.
4. For optional live captions, set `DEEPGRAM_API_KEY` in the environment or the private project `.env`. Alternatively set `DEEPGRAM_SETTINGS_FILE` to a private file containing that key. Refresh, then check **Live captions** before you start. This sends a separate, potentially billable two-channel stream to Deepgram. Leave unchecked to use Bolna alone.
5. Press **Start Bolna call**. The server requests a single-use session for the configured agent. Bolna processes audio, may store the call and may bill your account. Use fictional data only. Try “No, Tuesday instead” while changing dates, then “No new requests” to finish. The first reply should continue the conversation. The second should trigger the goodbye and disconnect. There is no live booking or local sandbox write.
6. When either party hangs up, the lab requests the [Bolna execution](https://www.bolna.ai/docs/api-reference/executions/get_execution) for this run and checks the agent ID. It returns the transcript and flags possible confirmation claims for human review. If processing is delayed, the lab checks once more. Use **Refresh transcript** or the run ID in Bolna call history if needed.

**Live and final transcripts.** The [Web Call SDK](https://www.bolna.ai/docs/developer-resources/sdks/web-call-api) supplies the remote audio element. The browser combines it with a second microphone stream using an AudioWorklet. Mute also silences the caption microphone. The local server forwards 16 kHz stereo audio to [Deepgram multichannel recognition](https://developers.deepgram.com/docs/multichannel) and returns interim and final lines per speaker. These captions are estimates and never drive hangup, consent or courier decisions. Bolna’s own transcript may differ. This lab keeps the audio and captions in memory only.

The browser requests hangup after three minutes. Set spending and duration limits on your provider account too. Each local process allows five session requests and up to three transcript lookups per run, including automatic checks. Authentication, permission, billing or rate-limit errors pause provider requests. Resolve the cause before restarting. Run `node bolna-test.mjs` and `node caption-test.mjs` for simulated SDK, audio and HTTP checks without credentials or a microphone. The hosted call path requires separate live verification.

## Local setup

Tested on Node 22.21.0. No npm installation needed for the application or core tests. Node may display an experimental SQLite warning.

```sh
node server.mjs
```

Visit [127.0.0.1:4178](http://127.0.0.1:4178). Stop with Ctrl+C. The database is `secondattempt.sqlite`. Bind to loopback only. Run `node pack.mjs` to build the Pages entry point in `docs/index.html`, the demo in `docs/desk.html` and the self-contained `SecondAttempt.html`. Run `node hosted-test.mjs` to check the generated entry point and simulated SDK lifecycle without a paid call.

For optional model mode, set `GROQ_API_KEY` in the server environment before starting, then choose **Groq + knowledge** before the first turn. The model can veto an interpretation or route to review. It cannot manufacture consent or a receipt. The demo caps inference at 60 calls per server process and disables the model after a provider failure. Check your available quota first.

## Prompt experiment

I tested a concrete failure hypothesis. Would examples help the classifier handle corrections, ambiguous dates and disputed attempts in a multilingual confirmation step?

| Variant | Correct intent | Incorrect decisions |
|---|---:|---|
| A · instructions only | 3/5 | Ambiguous Hindi date and disputed attempt |
| B · same instructions plus examples | 5/5 | None in these five cases |

The disputed delivery “आपका डिलीवरी वाला तो आया ही नहीं” went from **unclear** to **review**. Both variants recognized the conditional yes. [Exact prompts](model.mjs) and [raw labels, tokens and timings](experiment.json) are included. Ten live Groq text requests, GPT-OSS 20B, temperature zero, identical current proposal, alternating order. These are development examples similar to the prompt demonstrations. The sample is too small to claim a general accuracy gain. It does not measure ASR or voice quality.

## What changed after trying the demo

The first version could save Monday after the buyer asked “Could it be Tuesday after lunch?” It detected the time question first, so it never processed Tuesday. [The current interpreter](language.mjs) handles the requested day and the question independently. It resolves “the other one” from the current proposal. A similarity search over short FAQ examples can choose an answer but cannot grant approval. A change to the proposed date requires another read-back.

The initial version passed **8/30** deliberately difficult scripted conversations. The revised version passes **30/30** on those same [development cases](conversation-test.mjs). Eight additional checks inspect the actual reply and retained date. These cases informed the fix and are unsuitable as an estimate of performance on new speakers.

### Context experiment

On [ten new paired text cases](context-results.json), prompt B matched 4/10 labels. Variant C added recent history, explicit date context and more possible labels. It matched 9/10. Three cases required labels unavailable to B. On the seven comparable labels B matched 4/7 and C matched 6/7. This compares two configurations, so the change cannot be attributed to history alone. Both classified “Can you do the other one after six?” as time alone. The application separately resolves the date before asking for approval. [Evaluation code](context-eval.mjs) uses 20 provider calls and requires a new output path.

The hosted demo runs entirely in the browser apart from browser speech services. It does not call Groq. The local runtime has since moved from the C classifier to structured answers using delivery facts and memory. The historical scores measure the earlier classifiers. Browser checks use simulated speech events. Real microphone, accent, noise and audio-quality testing remain open.

## Verification

```sh
node test.mjs
node audio-test.mjs
node cascade-test.mjs
node conversation-test.mjs
node lab/check.mjs --trace
```

- [Cascade tests](cascade-test.mjs) check clarification, memory, wording and simulated Sarvam requests without network providers. The separate optional live test `node cascade-probe.mjs` requires ffmpeg and uses up to four Deepgram synthesis requests, two transcriptions and eight Groq turns. It uses synthetic speech and makes no Sarvam requests.
- [API and decision tests](test.mjs) exercise all five courier modes, stale and simultaneous confirmations, missing playback evidence, a model outage and invalid receipts.
- [Policy lab](lab/check.mjs) independently replays 19 pre-labelled scenarios. The SQLite checks detect five deliberately unsupported statements and count distinct calls despite duplicates. Open [the standalone review](REVIEW.html) locally to inspect them.
- [Optional browser test](browser-test.cjs) requires Playwright and Chromium already available. Run the server with `node server.mjs --memory`, then run `node browser-test.cjs` separately. It targets localhost only. Run `node voice-events.cjs` to simulate recognition and playback callbacks, interrupt a read-back and inject its late completion. No actual microphone is used. Alternatively, run `node local-check.cjs` to start an isolated in-memory test service and run all browser suites. The audio test supplies generated tones to an actual AudioWorklet and mocks the transcription and playback endpoints. No human speech quality score is claimed. With an explicitly configured key and ffmpeg, `node speech-probe.mjs` makes up to three billed English synthesis and transcription pairs.
- To rerun the paid/quota-consuming paired experiment, supply a Groq key and run `node compare.mjs new-results.json`. It makes up to ten requests and stops on error.

## Design boundaries

[Decision policy](agent.mjs) → [optional dialogue model](dialogue.mjs) → [courier and storage](server.mjs) → [event trace](ui.mjs). Only an explicit approval of the current proposal permits a write. The case and revision form the idempotency key. A matched receipt must precede an acceptance claim. The inferred intent and tool events are visible separately.

The system uses browser audio with optional hands-free turns, a fixed scenario clock in December 2026 and a simulated merchant workflow. It has no production identity verification, live telephony, external courier integration or guaranteed cross-process recovery. The next evaluation would use consented human calls, including noisy Hindi speech, separately scoring date accuracy, interruptions and unsupported acceptance.
