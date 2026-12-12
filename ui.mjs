import {start,terminal,turn,sandbox} from './agent.mjs';
const portable=false;
const $=id=>document.getElementById(id);
const set=(id,value)=>$(id).textContent=value;
function node(tag,text,cls=''){const n=document.createElement(tag);n.textContent=text;n.className=cls;return n}
const scenarios={lost:'The courier saves the request but its reply is lost. Check the receipt before confirming.',normal:'The courier immediately returns a matching receipt.',unknown:'The courier times out and the lookup finds no receipt. Keep the case pending.',invalid:'The courier returns the wrong day. The agent must catch the mismatch.',limit:'The courier refuses the request. Stop and flag it for review.'};
const synth=window.speechSynthesis, Rec=window.SpeechRecognition||window.webkitSpeechRecognition;
let s, busy=false, sound=false, listening=null, phrase=null, played=0, timeout, ledger=new Map();
let auto=false,nextListen,listenDeadline=0;
const available=()=>synth?.getVoices?.()||[];
function voiceList(){
  const old=$('voice').value;
  $('voice').replaceChildren(new Option('Automatic',''));
  const target=hi()?'hi':'en';
  const voices=available().filter(v=>v.lang.toLowerCase().startsWith(target));
  const rank=v=>(v.lang.toLowerCase().endsWith('in')?5:0)+(/natural|neural|premium|enhanced/i.test(v.name)?4:0)+(v.default?1:0);
  for(const v of voices.sort((a,b)=>rank(b)-rank(a)))$('voice').add(new Option(v.name+' · '+v.lang,v.voiceURI));
  if(voices.some(v=>v.voiceURI===old))$('voice').value=old;
}
function pause(){
  auto=false;clearTimeout(nextListen);
  set('auto','Start voice call');$('auto').setAttribute('aria-pressed','false');
}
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
  $('preview').disabled=busy||!s||!synth;
  $('auto').disabled=ended||(!auto&&busy);
  $('mic').classList.toggle('listening',!!listening);
  $('mic').setAttribute('aria-label',listening?'Stop listening':'Speak to Mira');
  set('speak',sound?'Sound on':'Sound off');
  document.querySelectorAll('#chips button').forEach(b=>b.disabled=busy);
  set('status',busy?'Working…':listening?'Listening…':phrase?'Speaking…':ended?'Call ended':'Waiting for your reply');
}
function quiet(){
  clearTimeout(nextListen);
  clearTimeout(timeout);
  if(phrase){phrase=null;synth.cancel()}
  if(listening){const rec=listening;listening=null;rec.abort()}
  controls();
}
function speak(){
  quiet();if(!sound||!synth)return;
  const u=new SpeechSynthesisUtterance(latest());phrase=u;u.lang=hi()?'hi-IN':'en-IN';u.rate=Number($('rate').value);
  const key=$('voice').value||$('voice').options[1]?.value;
  const voice=available().find(v=>v.voiceURI===key);
  if(voice){u.voice=voice;u.lang=voice.lang}
  const version=s.version,revision=s.rev;
  controls();
  u.onend=()=>{
    if(phrase!==u||s.version!==version)return;
    phrase=null;clearTimeout(timeout);played=revision;controls();
    if(auto&&!terminal(s))nextListen=setTimeout(()=>{if(auto&&!busy&&!phrase&&!listening)listen()},300);
  };
  const failed=()=>{
    if(phrase!==u)return;
    pause();quiet();note('Audio unavailable. Choose a different voice or use the reply buttons.',true);
  };
  u.onerror=failed;timeout=setTimeout(failed,20000);
  try{synth.speak(u)}catch{failed()}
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
  $('lang').value=s.lang;
  voiceList();
  if(terminal(s)||s.events.filter(e=>e.kind==='intent').at(-1)?.text==='wait')pause();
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
  note(terminal(s)?'Session closed. No further actions allowed.':auto?'Voice call on. Mira listens after each reply. Tap Talk to interrupt.':hi()?'बोलने के लिए Talk दबाएँ या अपना जवाब लिखें।':'Start a voice call, tap Talk once per turn or type a reply.');
  suggestions();controls();
}
async function reset(){
  if(busy)return;pause();quiet();busy=true;controls();played=0;$('reply').value='';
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
    pause();try{if(!portable){s=await api('session?id='+s.id);render()}}catch{}
    note('Connection interrupted. Check the case report before continuing.',true);
  }finally{busy=false;controls()}
}
$('form').onsubmit=e=>{e.preventDefault();submit($('reply').value,'typed')};
$('hang').onclick=()=>submit(hi()?'कॉल बंद करो':'End call','button');
$('speak').onclick=()=>{pause();sound=!sound;quiet();if(sound)speak()};
$('preview').onclick=()=>{pause();sound=true;speak()};
synth?.addEventListener?.('voiceschanged',voiceList);
$('auto').onclick=()=>{
  if(auto){pause();quiet();note('Voice call paused. You can type or resume.');return}
  if(!Rec||!synth)return note('This browser does not support voice calls. Try Chrome or use text.',true);
  auto=true;sound=true;listenDeadline=Date.now()+180000;
  set('auto','Pause voice');$('auto').setAttribute('aria-pressed','true');
  note('Mira listens after each reply. Pause to stop or tap Talk to interrupt.');
  speak();
};
$('mic').onclick=()=>{
  const wasListening=!!listening;
  quiet();if(wasListening){pause();note('Stopped listening.');return}
  listen();
};
function listen(){
  if(!s||terminal(s)||busy)return;
  if(auto&&(Date.now()>listenDeadline||document.hidden)){pause();return note('Voice call paused. Resume when ready.')}
  if(!Rec)return note('Speech recognition unavailable. Try Chrome or use text.',true);
  sound=!!synth;
  try{
    const rec=new Rec();listening=rec;rec.lang=hi()?'hi-IN':'en-IN';rec.continuous=false;rec.interimResults=true;
    const stop=message=>{if(listening!==rec)return;pause();quiet();note(message,true)};
    rec.onresult=e=>{
      if(listening!==rec)return;
      const result=e.results[e.resultIndex||0],text=result?.[0]?.transcript?.trim();
      if(result?.isFinal===false){if(text)note('Hearing “'+text+'”');return}
      if(!text)return stop('No speech received. Tap Talk or type your reply.');
      listening=null;clearTimeout(timeout);
      if(text.length>320){pause();controls();note('Please try a shorter sentence.',true);return}
      submit(text,'voice');
    };
    rec.onerror=e=>stop(e.error==='not-allowed'?'Microphone access denied. Use a typed reply.':'Mic · '+e.error+'. Try a typed reply or suggestion.');
    rec.onend=()=>stop('No speech received. Tap Talk or type your reply.');
    rec.start();controls();note('Listening… Tap Talk to stop.');
    timeout=setTimeout(()=>stop('Listening stopped. Resume when ready.'),15000);
  }catch{listening=null;pause();controls();note('Unable to start recognition. Use the reply buttons.',true)}
}
function modal(title,children){
  suspend();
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
  node('h3','Follow-up · context and more intents'),
  node('p','On ten harder text replies, B matched 4/10 and C matched 9/10. Three labels were new. On the seven shared labels the scores were 4/7 and 6/7. Both missed a combined date and time change.'),
  node('small','Small development sample with related examples. These scores measure intent classification, not voice accuracy. The public demo uses local language processing.')
]);
$('dismiss').onclick=()=>$('modal').close();
for(const id of ['fault','lang','mode'])$(id).onchange=reset;
$('reset').onclick=reset;
function suspend(){pause();quiet()}
window.addEventListener('pagehide',suspend);
document.addEventListener('visibilitychange',()=>{if(document.hidden)suspend()});
set('engine',portable?'Browser · Local':'Local server · SQLite');
set('privacy',portable?'Session in memory':'Transcript stored in local SQLite');
if(!portable){try{$('mode').hidden=!(await api('config')).model}catch{}}
await reset();
