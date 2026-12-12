# SecondAttempt

A buyer changes Monday to Tuesday in the middle of a delivery call. The courier saves the request but the reply times out. Should the agent say it worked?

**[Try the voice desk](https://tusharg007.github.io/SecondAttempt/)** · [See the prompt experiment](experiment.json) · [Read the incident review](INCIDENT.md) · [Inspect the SQL](lab/audit.sql)

![A single Tuesday request after a missing acknowledgement](accepted.png)

## Try it in under a minute

1. Open the demo in a speech-enabled browser. Choose **Start voice call** for hands-free turns, **Talk** for a single turn, or use the suggested replies. **Pause voice** stops automatic listening. Pick a voice and speed under **Voice settings**. The language and failure mode are selectable before the first reply. **New case** resets the conversation.
2. Confirm this is your order and choose Monday. Say “Haan, par Monday nahi. Tuesday ko bhejna.” A correction replaces the proposal. You can speak while Mira is talking. The browser version stops playback when recognition returns a non-echo speech result.
3. Ask “What time?” The POST count should still be zero. After the date is read back, say “Yes, submit it.”
4. Inspect the trace. The default courier saves the request but returns a simulated 504. A status lookup finds the matching receipt. There is one submission.
5. Change to **Timeout · unresolved** in a new case. Without a receipt the same conversation ends pending. Open **Case report** to export the evidence.

The workflow is inspired by [how merchants handle non-delivery reports](https://support.shiprocket.in/support/solutions/articles/43000664210-how-to-process-an-ndr-). All orders, dates and courier failures are fictional. No real courier or phone calls are involved.

## Two ways to run

| | Hosted demo | Local service |
|---|---|---|
| Voice | Browser speech recognition and synthesis | Browser or opt-in Deepgram speech mode |
| Intent | Contextual date parsing and local FAQ retrieval | Local interpretation plus optional Groq C classifier |
| Courier | In-memory simulator | Loopback HTTP endpoints and SQLite |
| Investigation | Per-case trace and JSON export | Also persists sessions and provides SQL counts at `/audit` |
| Privacy | No application server. Browser speech services may process audio remotely. | Local transcript database. Groq mode sends the reply, phase, date and up to four recent dialogue messages to Groq. |

Browser [speech recognition support varies](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition). Use a compatible Chrome installation, grant microphone access yourself and use fictional details. Voice availability depends on installed languages. Typed and suggested replies remain available. The browser mode reopens listening after brief silence or empty recognizer results, up to four consecutive restarts. Longer idle periods, hiding the tab or denying access pause the session. Browser voices and echo cancellation vary by device. Browser playback completion is a client signal, not proof the person heard the audio. This is a sandbox.

## Enhanced voice on localhost

For English audio, configure a Deepgram API key in your server environment as `DEEPGRAM_API_KEY`. Run `node voice-local.mjs`, then open [the enhanced voice desk](http://127.0.0.1:4180) and press **Start voice call**. You can instead pass a private settings file as the first argument. The launcher reads only the Deepgram setting into the service. Never commit that file.

- This mode sends detected utterances to [Deepgram Nova-3](https://developers.deepgram.com/reference/speech-to-text/listen-pre-recorded) and uses [Aura-2 Andromeda](https://developers.deepgram.com/docs/tts-models) for English replies. Hindi mode uses multilingual transcription and browser speech synthesis. Usage can incur charges. Session transcripts are saved in a separate local SQLite database. Microphone audio is held in memory only by this app.
- The browser requests echo cancellation and noise suppression. The [audio processor](mic-worklet.js) keeps 300 ms of pre-roll, detects sustained energy during playback and ends a segment after 760 ms of quiet. It is an adaptive energy detector, so a loud environment can trigger it. A headset reduces feedback. The server transcribes each complete segment. Speech over the read-back cannot approve the request.
- There is a per-process limit of 60 new synthesis requests and 100 transcriptions. Synthesized replies are cached in memory. An authentication or rate-limit failure disables provider requests in the running process.
- The browser-only public demo does not use the paid speech service. The Groq intent demo runs separately on port 4178.

## Local setup

Tested on Node 22.21.0. No npm installation needed for the application or core tests. Node may display an experimental SQLite warning.

```sh
node server.mjs
```

Visit [127.0.0.1:4178](http://127.0.0.1:4178). Stop with Ctrl+C. The database is `secondattempt.sqlite`. Bind to loopback only. For the self-contained HTML build run `node pack.mjs` and open `SecondAttempt.html`.

For optional model mode, set `GROQ_API_KEY` in the server environment before starting, then choose **Groq + local** before the first turn. The model can veto an interpretation or route to review. It cannot manufacture consent or a receipt. The demo caps inference at ten calls per server process and disables the model after a provider failure. Check your available quota first.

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

The hosted demo runs entirely in the browser apart from browser speech services. It does not call Groq. The local version can use C for side questions and to veto ambiguous approvals. Browser checks use simulated speech events. Real microphone, accent, noise and audio-quality testing remain open.

## Verification

```sh
node test.mjs
node audio-test.mjs
node conversation-test.mjs
node lab/check.mjs --trace
```

- [API and decision tests](test.mjs) exercise all five courier modes, stale and simultaneous confirmations, missing playback evidence, a model outage and invalid receipts.
- [Policy lab](lab/check.mjs) independently replays 19 pre-labelled scenarios. The SQLite checks detect five deliberately unsupported statements and count distinct calls despite duplicates. Open [the standalone review](REVIEW.html) locally to inspect them.
- [Optional browser test](browser-test.cjs) requires Playwright and Chromium already available. Run the server with `node server.mjs --memory`, then run `node browser-test.cjs` separately. It targets localhost only. Run `node voice-events.cjs` to simulate recognition and playback callbacks, interrupt a read-back and inject its late completion. No actual microphone is used. Alternatively, run `node local-check.cjs` to start an isolated in-memory test service and run all browser suites. The audio test supplies generated tones to an actual AudioWorklet and mocks the transcription and playback endpoints. No human speech quality score is claimed. With an explicitly configured key and ffmpeg, `node speech-probe.mjs` makes up to three billed English synthesis and transcription pairs.
- To rerun the paid/quota-consuming paired experiment, supply a Groq key and run `node compare.mjs new-results.json`. It makes up to ten requests and stops on error.

## Design boundaries

[Decision policy](agent.mjs) → [optional classifier](model.mjs) → [courier and storage](server.mjs) → [event trace](ui.mjs). Only an explicit approval of the current proposal permits a write. The case and revision form the idempotency key. A matched receipt must precede an acceptance claim. The inferred intent and tool events are visible separately.

The system uses browser audio with optional hands-free turns, a fixed scenario clock in December 2026 and a simulated merchant workflow. It has no production identity verification, live telephony, external courier integration or guaranteed cross-process recovery. The next evaluation would use consented human calls, including noisy Hindi speech, separately scoring date accuracy, interruptions and unsupported acceptance.
