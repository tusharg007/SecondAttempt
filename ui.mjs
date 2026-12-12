import {start,terminal,turn,sandbox} from './agent.mjs';
const portable=false;
const $=id=>document.getElementById(id);
const set=(id,value)=>$(id).textContent=value;
function node(tag,text,cls=''){const n=document.createElement(tag);n.textContent=text;n.className=cls;return n}
const scenarios={lost:'The courier saves the request but its reply is lost. Check the receipt before confirming.',normal:'The courier immediately returns a matching receipt.',unknown:'The courier times out and the lookup finds no receipt. Keep the case pending.',invalid:'The courier returns the wrong day. The agent must catch the mismatch.',limit:'The courier refuses the request. Stop and flag it for review.'};
const synth=window.speechSynthesis, Rec=window.SpeechRecognition||window.webkitSpeechRecognition;
let s, busy=false, sound=false, listening=null, phrase=null, played=0, timeout, ledger=new Map();
const hi=()=>$('lang').value==='hi';
const note=(t,bad=false)=>{set('note',t);$('note').className=bad?'bad':''};
const latest=()=>s.events.filter(e=>e.kind==='agent').at(-1).text;
async function api(path,data){
  const res=await fetch('/'+path,data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),signal:AbortSignal.timeout(14000)}:{cache:'no-store'});
  if(!res.ok&&res.status!==409)throw Error('Request unavailable');
  return await res.json();
}
function controls(){
  const ended=!s||terminal(s);
  for(const id of ['mic','reply','send','hang'])$(id).disabled=busy||ended;
  for(const id of ['lang','fault','mode'])$(id).disabled=busy||!!s?.version;
  $('reset').disabled=busy;
  $('speak').disabled=!synth||busy||!s;
  set('speak',sound?'Sound on':'Sound off');
  document.querySelectorAll('#chips button').forEach(b=>b.disabled=busy);
  set('status',busy?'Working…':listening?'Listening…':phrase?'Speaking…':ended?'Call ended':'Waiting for your reply');
}
function quiet(){
  clearTimeout(timeout);
  if(phrase){phrase=null;synth.cancel()}
  if(listening){const rec=listening;listening=null;rec.abort()}
  controls();
}
function speak(){
  quiet();if(!sound||!synth)return;
  const u=new SpeechSynthesisUtterance(latest());phrase=u;u.lang=hi()?'hi-IN':'en-IN';u.rate=1;
  const voice=synth.getVoices().find(v=>v.lang.replace('_','-')===u.lang);if(voice)u.voice=voice;
  controls();
  u.onend=()=>{if(phrase!==u)return;phrase=null;clearTimeout(timeout);played=s.rev;controls()};
  u.onerror=()=>{if(phrase!==u)return;phrase=null;clearTimeout(timeout);note('Voice unavailable. Read the message and use the reply buttons.',true);controls()};
  timeout=setTimeout(()=>{if(phrase===u){quiet();note('Audio stopped. You can still confirm on screen.',true)}},20000);
  synth.speak(u);
}
function suggestions(){
  const c=$('chips');c.replaceChildren();
  let list=[];
  if(s.phase==='verify')list=hi()?['जी हाँ','गलत नंबर']:['Yes, this is my order','Wrong number'];
  if(s.phase==='choose')list=hi()?['सोमवार','मंगलवार','कोई आया ही नहीं']:['Monday','Tuesday','Nobody came'];
  if(s.phase==='confirm')list=hi()?['हाँ भेज दो',s.day==='mon'?'सोमवार नहीं मंगलवार':'मंगलवार नहीं सोमवार','कितने बजे?','नहीं']:['Yes, submit it',s.day==='mon'?'Haan, par Monday nahi. Tuesday ko bhejna.':'Monday','What time?','No'];
  for(const text of list){const b=node('button',text);b.onclick=()=>submit(text,'button');c.append(b)}
  if(terminal(s)){const b=node('button','Read case report ↗');b.onclick=report;c.append(b)}
}
function render(){
  set('caseid','SA-'+s.id.slice(0,6).toUpperCase());
  set('scenario',scenarios[s.fault]);
  set('state',({verify:'Ready',choose:'Choosing',confirm:'Awaiting yes',accepted:'Accepted',pending:'Pending',review:'Review',closed:'Closed'})[s.phase]);
  set('date',({mon:'14 Dec',tue:'15 Dec'})[s.day]||'—');
  set('posts',s.events.filter(e=>e.kind==='submit').length);
  const chat=$('history'),logs=$('logs');chat.replaceChildren();logs.replaceChildren();
  for(const e of s.events){
    if(['agent','buyer'].includes(e.kind)){
      const bubble=node('div','','bubble '+e.kind);
      bubble.append(node('small',e.kind==='buyer'?'You':'Mira'),node('p',e.text));chat.append(bubble);
    }else{
      const l=node('div','',['timeout','incident','fallback'].includes(e.kind)?'log warn':'log');
      l.append(node('i',String(e.seq).padStart(2,'0')),node('code',e.kind),node('span',e.text));logs.append(l);
    }
  }
  if(!logs.children.length)logs.append(node('p','Waiting for the recipient to confirm. No order details disclosed.','muted'));
  chat.scrollTop=chat.scrollHeight;logs.scrollTop=logs.scrollHeight;
  set('tip',terminal(s)?'Case complete. Choose New case to change the language or courier scenario.':'Try it  /  Confirm the order, choose Monday, switch to Tuesday, then approve. Tap Talk to interrupt Mira.');
  note(terminal(s)?'Session closed. No further actions allowed.':hi()?'बोलने के लिए Talk दबाएँ या अपना जवाब लिखें।':'Tap Talk for each turn, type a reply or use a suggestion.');
  suggestions();controls();
}
async function reset(){
  if(busy)return;quiet();busy=true;controls();played=0;$('reply').value='';
  const prefs={lang:$('lang').value,fault:$('fault').value,mode:$('mode').value};
  try{
    s=portable?start(prefs):await api('start',prefs);
    ledger.clear();render();speak();
  }catch{note('Could not open a case. Check the local server and try New case.',true)}
  finally{busy=false;controls()}
}
async function submit(text,source){
  if(busy||!s||terminal(s)||!text.trim())return;
  quiet();busy=true;controls();$('reply').value='';
  const data={text:text.trim(),id:s.id,version:s.version,source,readback:source==='voice'?played:s.rev};played=0;
  try{
    if(portable)await turn(s,data,(state,op)=>sandbox(state,ledger,op));
    else s=await api('turn',data);
    render();speak();
  }catch{
    try{if(!portable){s=await api('session?id='+s.id);render()}}catch{}
    note('Connection interrupted. Check the case report before continuing.',true);
  }finally{busy=false;controls()}
}
$('form').onsubmit=e=>{e.preventDefault();submit($('reply').value,'typed')};
$('hang').onclick=()=>submit(hi()?'कॉल बंद करो':'End call','button');
$('speak').onclick=()=>{sound=!sound;quiet();if(sound)speak()};
$('mic').onclick=()=>{
  const wasListening=!!listening;quiet();if(wasListening){note('Stopped listening.');return}
  if(!Rec)return note('Speech recognition unavailable. Use Chrome or type your reply.',true);
  sound=!!synth;
  try{
    const rec=new Rec();listening=rec;rec.lang=hi()?'hi-IN':'en-IN';rec.continuous=false;rec.interimResults=false;
    rec.onresult=e=>{if(listening!==rec)return;listening=null;clearTimeout(timeout);const text=e.results[0][0].transcript;submit(text,'voice')};
    rec.onerror=e=>{if(listening!==rec)return;listening=null;clearTimeout(timeout);controls();note('Mic · '+e.error+'. Use a typed reply or suggestion.',true)};
    rec.onend=()=>{if(listening===rec){listening=null;clearTimeout(timeout);controls();note('No speech received. Try typing instead.')}};
    rec.start();controls();note('Listening… Tap Talk again to cancel.');
    timeout=setTimeout(()=>{if(listening===rec){quiet();note('Listening stopped. Try a typed reply.')}},14000);
  }catch{listening=null;controls();note('Unable to start recognition. Use the reply buttons.',true)}
};
function modal(title,children){
  set('title',title);$('body').replaceChildren(...children);$('modal').showModal();
}
function report(){
  if(!s)return;
  const lines=s.events.map(e=>String(e.seq).padStart(2,'0')+'  '+e.kind+'  '+e.text).join('\n');
  const status=s.phase==='accepted'?'Matched receipt '+s.ref+'. The request was accepted. Actual delivery is unverified.':s.phase==='pending'?'The courier response timed out. No matching receipt was returned. Check the ledger before another submission.':s.phase==='review'?'Review required. '+(s.events.find(e=>e.kind==='incident')?.text||'Verify the buyer’s account of the attempt.'):'No accepted request.';
  const b=node('button','Export JSON');b.onclick=()=>{const a=node('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(s,null,2)],{type:'application/json'}));a.download='SA-'+s.id.slice(0,6)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)};
  modal('Case report · '+$('caseid').textContent,[node('h3','Buyer update'),node('p',latest()),node('h3','Investigation'),node('p',status),node('p','Injected scenario · '+$('fault').selectedOptions[0].text+' · '+s.mode+' · '+s.lang),b,node('pre',lines)]);
}
$('rca').onclick=report;
$('evidence').onclick=()=>modal('Prompt comparison',[
  node('p','Groq GPT-OSS 20B · 10 live text requests · 5 paired examples. Each included the same Monday proposal.'),
  node('h3','A · Instructions only — 3/5 correct'),node('h3','B · Instructions with examples — 5/5 correct'),
  node('p','“सोमवार या मंगलवार, कौन सा दिन बेहतर है?”'),node('p','A classified it as a time question. B correctly left the date undecided.'),
  node('p','“आपका डिलीवरी वाला तो आया ही नहीं”'),node('p','A returned unclear. B routed the disputed attempt to review.'),
  node('small','Small development sample with related examples. These scores measure intent classification, not voice accuracy. This demo starts in rules mode.')
]);
$('dismiss').onclick=()=>$('modal').close();
for(const id of ['fault','lang','mode'])$(id).onchange=reset;
$('reset').onclick=reset;
window.addEventListener('pagehide',quiet);
set('engine',portable?'Portable demo · Rules':'Local server · SQLite');
set('privacy',portable?'Session in memory':'Transcript stored in local SQLite');
if(!portable){try{$('mode').hidden=!(await api('config')).model}catch{}}
await reset();
