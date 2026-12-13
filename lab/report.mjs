const safe = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
function timeline(rows) {
  return rows.map(({seq,kind,text})=>`<div class="event ${kind}"><code>${String(seq).padStart(2,'0')} &nbsp;${kind}</code><span>${safe(text)}</span></div>`).join('');
}
export function report(results, audit, sql) {
  const [accepted,pending] = results;
  const flagged = audit.filter(a=>a.verdict==='unsupported');
  return `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>SecondAttempt • Incident review</title>
<style>
*{box-sizing:border-box}body{margin:0;color:#131921;background:#eaeded;font:16px/1.55 system-ui,sans-serif}
main{width:min(1100px,92%);margin:0 auto;padding:28px 0 60px}header,summary,.top{display:flex;justify-content:space-between;align-items:center;gap:12px}
header{padding-bottom:18px;border-bottom:1px solid #d5d9d9}b.brand{font-size:21px;letter-spacing:-.7px}
code,.tag{font:600 12px/1.5 ui-monospace,Consolas,monospace;text-transform:uppercase;letter-spacing:.6px}
.tag{border:1px solid #a6b2be;border-radius:5px;padding:5px 9px;color:#005a85}
h1{font:normal clamp(38px,5vw,64px)/1.04 Georgia,serif;letter-spacing:-1.8px;margin:32px 0 12px}
.lead{margin:0 0 24px;max-width:780px;color:#37475a;font-size:18px}
h2,h3,p{margin:0 0 12px}h2{font-size:22px;letter-spacing:-.5px;line-height:1.25}
.grid{display:grid;grid-template-columns:1.08fr 1fr;gap:18px;align-items:start}section,details{background:white;border:1px solid #d5d9d9;border-radius:12px;padding:21px}
.event{padding:10px 0;display:grid;grid-template-columns:108px 1fr;gap:6px;border-top:1px solid #d5d9d9;font-size:15px;overflow-wrap:anywhere}
code{color:#505d6b;padding-top:3px}.buyer span{font-weight:600}.buyer code,.receipt code,.claim code{color:#005a85}.timeout code,.ignored code{color:#a04419}
section>code{display:block;margin-bottom:8px}.switch{display:flex;flex-wrap:wrap;gap:5px;background:#f1f4f7;padding:5px;border-radius:9px;margin:13px 0}
label{flex:1;text-align:center;cursor:pointer;border-radius:6px;padding:9px 3px;font-size:14px;font-weight:600}
input{position:absolute;opacity:0;width:1px;height:1px}
#yes:checked~.switch [for=yes],#no:checked~.switch [for=no]{background:#232f3e;color:#fff}
#yes:focus-visible~.switch [for=yes],#no:focus-visible~.switch [for=no]{outline:3px solid #ff9900}
#yes:checked~.no,#no:checked~.yes{display:none}
.notice{background:#d9f2e6;color:#145448;border-radius:8px;padding:14px;margin-top:10px}
.no .notice{background:#fff0d4;color:#7b3c10}
details{margin-top:12px}summary{font-weight:650;cursor:pointer}summary:after{content:'+'}details[open]>summary:after{content:'−'}details[open]>summary{margin-bottom:14px}
details details{border-radius:6px;padding:12px}pre{overflow:auto;background:#232f3e;color:#dce6f1;padding:16px;border-radius:8px}
footer{font-size:14px;color:#505d6b;margin-top:20px}
@media(max-width:820px){.grid{grid-template-columns:1fr}section,details{padding:15px}.event{grid-template-columns:1fr}header{flex-wrap:wrap}}
</style><main>
<header><b class="brand">SecondAttempt</b><span class="tag">Simulation &nbsp; / &nbsp; 12 Dec 2026</span></header>
<h1>Did the courier get the request?</h1>
<p class="lead">The buyer switched from Monday to Tuesday. The courier API timed out. Change the lookup result to see what the voice agent can safely tell the buyer.</p>
<div class="grid"><section><code>01 &nbsp; / &nbsp; Shared call history</code><h2>Which date did the buyer approve?</h2>
${timeline(accepted.events.slice(0,11))}
</section><section><code>02 &nbsp; / &nbsp; Courier simulator</code><h2>What happened after consent?</h2>
${timeline(accepted.events.slice(11,14))}
<input type="radio" name="result" id="yes" checked><input type="radio" name="result" id="no">
<div class="switch"><label for="yes">Receipt found</label><label for="no">Status unknown</label></div>
<div class="yes">${timeline(accepted.events.slice(14))}<div class="notice"><b>SA-01 &nbsp; / &nbsp; Request accepted</b><br>The courier saved the first request. A second submission could trigger another attempt. The matching receipt supports the spoken claim.</div></div>
<div class="no">${timeline(pending.events.slice(14))}<div class="notice"><b>SA-02 &nbsp; / &nbsp; Needs review</b><br>Missing evidence leaves the outcome open. Reconcile by request key before another write. A timeout alone cannot identify the cause.</div></div>
</section></div>
<details><summary>SQL investigation · ${flagged.length} planted errors detected</summary>
<p>Each claim needs an earlier receipt for the same call, date, proposal revision and reference. These controls deliberately break that rule. The event number indicates order within a call.</p>
${audit.map(a=>`<div class="event"><code>${safe(a.verdict)}</code><span>${safe(a.id)} · event ${a.turn} · ${a.variant==='control'?'injected error':'policy replay'}</span></div>`).join('')}
<pre>${safe(sql)}</pre></details>
<details><summary>Regression suite · ${results.length} labelled cases passed</summary>
${results.map((r,i)=>`<details><summary>${String(i+1).padStart(2,'0')} &nbsp; ${safe(r.name)} &nbsp; / &nbsp; ${r.state}</summary>${timeline(r.events)}</details>`).join('')}</details>
<footer>Offline policy simulation. Utterances have preassigned meanings. No microphone, live model, courier API or customer data. The results test decisions after interpretation. They do not measure speech or model accuracy.</footer>
</main></html>`;
}
