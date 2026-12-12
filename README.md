# SecondAttempt

A buyer changes Monday to Tuesday in the middle of a delivery call. The courier saves the request but the reply times out. Should the agent say it worked?

**[Try the voice desk](https://tusharg007.github.io/SecondAttempt/)** · [See the prompt experiment](experiment.json) · [Read the incident review](INCIDENT.md) · [Inspect the SQL](lab/audit.sql)

![A single Tuesday request after a missing acknowledgement](accepted.png)

## Try it in under a minute

1. Open the demo in a speech-enabled browser. Use **Talk** once per turn, or use the suggested replies. The language and failure mode are selectable before the first reply. **New case** resets the conversation.
2. Confirm this is your order and choose Monday. Say “Haan, par Monday nahi. Tuesday ko bhejna.” A correction replaces the proposal. If Mira is speaking, tap Talk to interrupt.
3. Ask “What time?” The POST count should still be zero. After the date is read back, say “Yes, submit it.”
4. Inspect the trace. The default courier saves the request but returns a simulated 504. A status lookup finds the matching receipt. There is one submission.
5. Change to **Timeout · unresolved** in a new case. Without a receipt the same conversation ends pending. Open **Case report** to export the evidence.

The workflow is inspired by [how merchants handle non-delivery reports](https://support.shiprocket.in/support/solutions/articles/43000664210-how-to-process-an-ndr-). All orders, dates and courier failures are fictional. No real courier or phone calls are involved.

## Two ways to run

| | Hosted demo | Local service |
|---|---|---|
| Voice | Browser speech recognition and synthesis | Same |
| Intent | English, Hindi and Hinglish rules | Rules or optional Groq classifier plus rules |
| Courier | In-memory simulator | Loopback HTTP endpoints and SQLite |
| Investigation | Per-case trace and JSON export | Also persists sessions and provides SQL counts at `/audit` |
| Privacy | No application server. Browser speech services may process audio remotely. | Local transcript database. Groq mode sends the current reply, phase and date to Groq. |

Browser [speech recognition support varies](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition). Use a compatible Chrome installation, grant microphone access yourself and use fictional details. Voice availability depends on installed languages. Typed and suggested replies remain available. No background listening. Browser playback completion is a client signal, not proof the person heard the audio. This is a sandbox.

## Local setup

Tested on Node 22.21.0. No npm installation needed for the application or core tests. Node may display an experimental SQLite warning.

```sh
node server.mjs
```

Visit [127.0.0.1:4178](http://127.0.0.1:4178). Stop with Ctrl+C. The database is `secondattempt.sqlite`. Bind to loopback only. For the self-contained HTML build run `node pack.mjs` and open `SecondAttempt.html`.

For optional model mode, set `GROQ_API_KEY` in the server environment before starting, then choose **Groq + rules** before the first turn. The model can veto an interpretation or route to review. It cannot manufacture consent or a receipt. The demo caps inference at ten calls per server process and disables the model after a provider failure. Check your available quota first.

## Prompt experiment

I tested a concrete failure hypothesis. Would examples help the classifier handle corrections, ambiguous dates and disputed attempts in a multilingual confirmation step?

| Variant | Correct intent | Incorrect decisions |
|---|---:|---|
| A · instructions only | 3/5 | Ambiguous Hindi date and disputed attempt |
| B · same instructions plus examples | 5/5 | None in these five cases |

The disputed delivery “आपका डिलीवरी वाला तो आया ही नहीं” went from **unclear** to **review**. Both variants recognized the conditional yes. [Exact prompts](model.mjs) and [raw labels, tokens and timings](experiment.json) are included. Ten live Groq text requests, GPT-OSS 20B, temperature zero, identical current proposal, alternating order. These are development examples similar to the prompt demonstrations. The sample is too small to claim a general accuracy gain. It does not measure ASR or voice quality.

## Verification

```sh
node test.mjs
node lab/check.mjs --trace
```

- [API and decision tests](test.mjs) exercise all five courier modes, stale and simultaneous confirmations, missing playback evidence, a model outage and invalid receipts.
- [Policy lab](lab/check.mjs) independently replays 19 pre-labelled scenarios. The SQLite checks detect five deliberately unsupported statements and count distinct calls despite duplicates. Open [the standalone review](REVIEW.html) locally to inspect them.
- [Optional browser test](browser-test.cjs) requires Playwright and Chromium already available. Run the server with `node server.mjs --memory`, then run `node browser-test.cjs` separately. It targets localhost only. Run `node voice-events.cjs` to simulate recognition and playback callbacks, interrupt a read-back and inject its late completion. No actual microphone is used.
- To rerun the paid/quota-consuming paired experiment, supply a Groq key and run `node compare.mjs new-results.json`. It makes up to ten requests and stops on error.

## Design boundaries

[Decision policy](agent.mjs) → [optional classifier](model.mjs) → [courier and storage](server.mjs) → [event trace](ui.mjs). Only an explicit approval of the current proposal permits a write. The case and revision form the idempotency key. A matched receipt must precede an acceptance claim. The inferred intent and tool events are visible separately.

The system uses tap-to-talk browser audio, a fixed scenario clock in December 2026 and a simulated merchant workflow. It has no production identity verification, live telephony, external courier integration or guaranteed cross-process recovery. The next evaluation would use consented human calls, including noisy Hindi speech, separately scoring date accuracy, interruptions and unsupported acceptance.
