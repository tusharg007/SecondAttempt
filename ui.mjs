import {start,terminal,turn,sandbox} from './agent.mjs';
const portable=false;
const $=id=>document.getElementById(id);
const set=(id,value)=>$(id).textContent=value;
function node(tag,text,cls=''){const n=document.createElement(tag);n.textContent=text;n.className=cls;return n}
const scenarios={lost:'The courier saves the request but its reply is lost. Check the receipt before confirming.',normal:'The courier immediately returns a matching receipt.',unknown:'The courier times out and the lookup finds no receipt. Keep the case pending.',invalid:'The courier returns the wrong day. The agent must catch the mismatch.',limit:'The courier refuses the request. Stop and flag it for review.'};
const synth=window.speechSynthesis, Rec=window.SpeechRecognition||window.webkitSpeechRecognition;
async function api(path,data){
  const res=await fetch('/'+path,data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),signal:AbortSignal.timeout(14000)}:{cache:'no-store'});
  if(!res.ok&&res.status!==409)throw Error('Request unavailable');
  return await res.json();
}
let s, busy=false, sound=false, played=0, ledger=new Map();
let auto=false, nextListen, listenDeadline=0, idleTimer, retries=0, interruptions=0;
let phrase=null, listening=null, mic=null, request=null, speechTimer, captureTimer, finalTimer;
let cloud=false, boot=0, lastOutput='', endedAt=0;
let config={},stats={};
const useCloud=()=>cloud&&$('audioMode').value!=='browser';
const indianVoice=()=>useCloud()&&$('audioMode').value==='sarvam';
const cloudOutput=()=>useCloud()&&(indianVoice()||!hi());
function pipeline(){
  const ai=$('mode').value==='groq';
  const asr=useCloud()?'Deepgram Nova-3':'Browser recognition';
  const brain=ai?(config.cascade?'Groq + knowledge + memory':'Groq classifier'):'Local rules';
  const out=indianVoice()?'Sarvam Bulbul':cloudOutput()?'Deepgram Aura-2':'Browser voice';
  set('route',[asr,brain,out].join(' → '));
  set('timings',Object.entries(stats).map(([k,v])=>k+' '+v+' ms').join(' · '));
  set('setup',portable?'Browser demo. Run the local voice desk for cloud providers.':!cloud?'Cloud voices need the local voice launcher.':!config.sarvam?'For Indian voices, add SARVAM_API_KEY to the project .env and refresh.':indianVoice()?'Simran supports English and Hindi. Change the voice under Voice settings.':'Select Sarvam India for Indian English or Hindi.');
  $('fullDesk').hidden=portable||cloud||location.port!=='4178';
  set('privacy',portable?'Session in memory':['Local transcript',ai?'Groq receives conversation context':'',useCloud()?'Deepgram receives speech':'',cloudOutput()?(indianVoice()?'Sarvam':'Deepgram')+' receives replies':'',ai||useCloud()?'Usage may be billed':''].filter(Boolean).join(' · '));
}
const hi=()=>$('lang').value==='hi';
const note=(t,bad=false)=>{set('note',t);$('note').className=bad?'bad':''};
const latest=()=>s.events.filter(e=>e.kind==='agent').at(-1).text;
const available=()=>synth?.getVoices?.()||[];
function voiceList(){
  const old=$('voice').value;
  pipeline();
  if(cloudOutput()){
    const names=indianVoice()?['Simran · English + Hindi',hi()?'Aparna · Hindi':'Simran · English']:['Andromeda','Thalia'];
    $('voice').replaceChildren(new Option(names[0],''),new Option(names[1],'alternate'));
    if(old==='alternate')$('voice').value=old;
    return;
  }
  $('voice').replaceChildren(new Option('Automatic',''));
  const target=hi()?'hi':'en';
  const voices=available().filter(v=>v.lang.toLowerCase().startsWith(target));
  const rank=v=>(v.lang.toLowerCase().endsWith('in')?4:0)+(/natural|neural|premium|enhanced|google/i.test(v.name)?8:0)+(v.default?1:0);
  for(const v of voices.sort((a,b)=>rank(b)-rank(a)))$('voice').add(new Option(v.name+' · '+v.lang,v.voiceURI));
  if(voices.some(v=>v.voiceURI===old))$('voice').value=old;
}
function controls(){
  const ended=!s||terminal(s);
  for(const id of ['mic','reply','send','hang'])$(id).disabled=busy||ended;
  for(const id of ['lang','fault','mode'])$(id).disabled=busy||!!s?.version;
  $('audioMode').disabled=auto||busy||!!mic;
  $('speak').disabled=(!synth&&!useCloud())||busy||!s;
  $('preview').disabled=busy||!s;
  $('auto').disabled=ended||(!auto&&busy);
  const hearing=!!(listening||mic?.node)&&!busy&&!request;
  $('mic').classList.toggle('listening',hearing&&!phrase);
  $('mic').setAttribute('aria-label',hearing&&!phrase?'Stop listening':'Speak to Mira');
  set('speak',sound?'Sound on':'Sound off');
  $('auto').setAttribute('aria-pressed',String(auto));
  set('auto',auto?'Pause voice':'Start voice call');
  document.querySelectorAll('#chips button').forEach(b=>b.disabled=busy);
  set('status',busy?'Working…':request?'Transcribing…':phrase?'Speaking…':ended?'Call ended':hearing?'Listening…':auto?'Connecting…':'Waiting for your reply');
}
function gate(reset=false){
  mic?.node?.port.postMessage({enabled:!!(auto&&!busy&&!request&&!terminal(s)),playing:!!phrase,reset});
}
function stopOutput(){
  clearTimeout(speechTimer);
  const old=phrase;phrase=null;
  if(old){old.cancel?.();endedAt=performance.now()}
  gate();
}
function stopInput(){
  clearTimeout(nextListen);clearTimeout(captureTimer);clearTimeout(finalTimer);
  const rec=listening;listening=null;
  if(rec)rec.abort();
  request?.abort();request=null;
}
function quiet(){
  stopInput();stopOutput();controls();
}
function pause(){
  auto=false;boot++;clearTimeout(idleTimer);
  stopInput();
  if(mic){
    const old=mic;mic=null;
    old.stream?.getTracks().forEach(track=>track.stop());
    old.node?.disconnect();old.source?.disconnect();old.ctx.close().catch(()=>{});
  }
  controls();
}
function stopCall(message,bad=true){
  pause();quiet();note(message,bad);
}
function armIdle(){
  clearTimeout(idleTimer);
  if(auto)idleTimer=setTimeout(()=>stopCall('No speech for a minute. Press Start voice call to resume.',false),60000);
}
function interrupt(){
  if(!phrase)return;
  interruptions++;played=0;stopOutput();controls();
  note('Listening · playback interrupted');
}
function echoOfMira(text){
  const words=t=>t.toLowerCase().replace(/[^\p{L}\p{M}\p{N} ]/gu,' ').trim().split(/\s+/);
  const parts=words(text);
  if(!lastOutput||(!phrase&&performance.now()-endedAt>550&&!mic?.interrupted))return false;
  const said=new Set(words(lastOutput));
  return parts.length>=3&&parts.filter(w=>said.has(w)).length/parts.length>=.8;
}
function listenAgain(){
  if(!auto||busy||terminal(s)||document.hidden||request)return;
  if(Date.now()>listenDeadline)return stopCall('Call paused after ten minutes.',false);
  if(useCloud()){gate();controls();return}
  if(!listening)listen();
}
async function audioPost(path,body,signal){
  const started=performance.now();
  const url='/'+path+'?'+new URLSearchParams({id:s.id,version:s.version,engine:$('audioMode').value,voice:$('voice').value});
  const r=await fetch(url,{method:'POST',headers:{'X-Mira-Voice':'1','Content-Type':'application/octet-stream'},body,signal:AbortSignal.any([signal,AbortSignal.timeout(11500)])});
  if(!r.ok)throw Object.assign(Error('Speech service '+r.status),{status:r.status});
  if(!signal.aborted){stats[path==='hear'?'ASR':'TTS']=Math.round(performance.now()-started);pipeline()}
  return r;
}
function providerError(e,path='speak'){
  const sarvam=path==='speak'&&indianVoice();
  if([401,402,403,429].includes(e.status)){
    if(sarvam){$('inOption').disabled=true;config.sarvam=false}
    else {cloud=false;$('inOption').disabled=$('dgOption').disabled=true}
  }
  $('audioMode').value='browser';
  stopCall((sarvam?'Sarvam':'Deepgram')+' stopped ('+(e.status||'connection')+'). Browser voice selected. Resume when ready.');
  voiceList();
}
function speak(){
  if(!sound){listenAgain();return}
  const token={rev:s.rev,version:s.version};phrase=token;
  lastOutput=latest();played=0;
  const finish=()=>{
    if(phrase!==token||s.version!==token.version)return;
    phrase=null;endedAt=performance.now();clearTimeout(speechTimer);played=token.rev;
    if(auto){armIdle();listenAgain()}
    controls();
  };
  const failed=()=>{
    if(phrase!==token)return;
    stopOutput();controls();listenAgain();
    note('Playback unavailable. Read the message on screen. The mic stays available.',true);
  };
  controls();listenAgain();gate();
  speechTimer=setTimeout(failed,26000);
  if(cloudOutput()){
    const controller=new AbortController();
    let audio,src;
    const release=()=>{if(src)URL.revokeObjectURL(src);src=null};
    token.cancel=()=>{controller.abort();audio?.pause();release()};
    audioPost('speak',undefined,controller.signal).then(r=>r.blob()).then(blob=>{
      if(phrase!==token)return;
      src=URL.createObjectURL(blob);audio=new Audio(src);
      audio.playbackRate=Number($('rate').value);
      audio.onended=()=>{release();finish()};audio.onerror=failed;
      return audio.play();
    }).catch(e=>{if(phrase===token)providerError(e)});
    return;
  }
  if(!synth)return failed();
  const spoken=latest().replaceAll('14 December','the fourteenth of December').replaceAll('15 December','the fifteenth of December');
  const u=new SpeechSynthesisUtterance(spoken);
  u.lang=hi()?'hi-IN':'en-IN';u.rate=Number($('rate').value)*.96;
  const key=$('voice').value||$('voice').options[1]?.value;
  const voice=available().find(v=>v.voiceURI===key);
  if(voice){u.voice=voice;u.lang=voice.lang}
  u.onend=finish;u.onerror=failed;token.cancel=()=>synth.cancel();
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
  if(s.mode==='local'&&$('mode').value==='groq'){
    $('mode').value='rules';$('aiOption').disabled=true;set('aiOption','Groq · paused');
  }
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
  set('tip',terminal(s)?'Case complete. Choose New case to change the language or courier scenario.':'Try it  /  Confirm the order, choose Monday, switch to Tuesday, then approve. During a voice call, speak to interrupt.');
  note(terminal(s)?'Session closed. No further actions allowed.':auto?'Voice call on. Speak naturally to interrupt. Pause to stop.':hi()?'बोलने के लिए Talk दबाएँ या अपना जवाब लिखें।':'Press Start voice call once or type a reply.');
  suggestions();controls();
}
async function reset(){
  if(busy)return;pause();quiet();busy=true;controls();played=0;$('reply').value='';
  const prefs={lang:$('lang').value,fault:$('fault').value,mode:$('mode').value};
  try{
    s=portable?start(prefs):await api('start',prefs);
    ledger.clear();interruptions=0;stats={};render();speak();
  }catch{note('Could not open a case. Check the local server and try New case.',true)}
  finally{busy=false;controls()}
}
async function submit(text,source,readback=played){
  if(busy||!s||terminal(s)||!text.trim())return;
  quiet();busy=true;gate(true);controls();$('reply').value='';
  const activeCall=auto,callToken=boot;
  const data={text:text.trim(),id:s.id,version:s.version,source,readback:source==='voice'?readback:s.rev};played=0;
  try{
    if(portable)await turn(s,data,(state,op)=>sandbox(state,ledger,op));
    else s=await api('turn',data);
    busy=false;const canSpeak=!activeCall||callToken===boot;render();if(canSpeak)speak();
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
async function cloudInput(){
  const id=++boot;
  const ctx=new AudioContext({sampleRate:16000,latencyHint:'interactive'});
  const current={ctx};mic=current;
  try{
    await ctx.resume();
    if(id!==boot)return;
    const stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:true}});
    if(id!==boot){stream.getTracks().forEach(t=>t.stop());return}
    current.stream=stream;
    await ctx.audioWorklet.addModule('/mic-worklet.js');
    if(id!==boot)return;
    current.source=ctx.createMediaStreamSource(stream);
    current.node=new AudioWorkletNode(ctx,'mira-input');
    let markReady;
    const ready=new Promise(resolve=>{markReady=resolve});
    current.node.onprocessorerror=()=>{if(mic===current)stopCall('Audio processor stopped. Check microphone settings.')};
    current.node.port.onmessage=async({data})=>{
      if(data.type==='ready'){markReady();return}
      if(mic!==current||busy||request||!auto||terminal(s))return;
      if(data.type==='start'){
        current.interrupted=!!phrase||data.overlap;
        current.readback=current.interrupted?0:played;
        interrupt();armIdle();note('Hearing you…');return;
      }
      if(data.type==='long')return stopCall('Long or continuous sound detected. Try a headset and resume.');
      if(data.type!=='turn')return;
      const ctrl=new AbortController();request=ctrl;controls();
      try{
        const result=await (await audioPost('hear',data.pcm,ctrl.signal)).json();
        if(request!==ctrl||mic!==current)return;
        request=null;controls();
        if(!result.text||result.text.length>320||result.confidence<.38||
            (current.interrupted&&echoOfMira(result.text))){
          if(++retries>=3)return stopCall('I couldn’t hear clearly. Check the mic or use a headset.');
          note('I missed that. Please say it again.');gate(true);return;
        }
        retries=0;
        await submit(result.text,'voice',result.confidence<.68?0:current.readback);
      }catch(e){if(request===ctrl)providerError(e,'hear')}
    };
    stream.getAudioTracks()[0].onended=()=>{if(mic===current)stopCall('Microphone disconnected.')};
    current.source.connect(current.node);current.node.connect(ctx.destination);
    await Promise.race([ready,new Promise((_,reject)=>setTimeout(()=>reject(Error('No audio frames')),5000))]);
    if(id!==boot)return;
    gate(true);controls();
  }catch(e){
    if(id===boot)stopCall(e.name==='NotAllowedError'?'Microphone access denied. Use a typed reply.':'Couldn’t open the microphone. Select Browser voice or check your audio input.');
  }
}
function listen(){
  if(!s||terminal(s)||busy||listening)return;
  if(!Rec)return stopCall('Browser recognition unavailable. Try Chrome or use text.');
  const rec=new Rec();listening=rec;
  rec.lang=hi()?'hi-IN':'en-IN';rec.continuous=auto;rec.interimResults=true;
  let words='',heardAt=null;
  const finish=()=>{
    if(listening!==rec||!words)return;
    stopInput();retries=0;
    if(words.length>320)return stopCall('Please try a shorter sentence.');
    submit(words,'voice',heardAt??0);
  };
  const ended=reason=>{
    if(listening!==rec)return;
    if(words)return finish();
    stopInput();
    if(auto&&++retries<=4){
      nextListen=setTimeout(listenAgain,reason==='network'?750:180);
      controls();note('Reconnecting microphone…');return;
    }
    stopCall('Microphone paused ('+reason+'). Check speech access or use a typed reply.');
  };
  rec.onspeechstart=()=>{
    if(listening!==rec)return;
    if(heardAt===null)heardAt=phrase?0:played;
    clearTimeout(finalTimer);
    if(words)finalTimer=setTimeout(finish,2400);
  };
  rec.onresult=e=>{
    if(listening!==rec)return;
    let partial='';
    for(let i=e.resultIndex||0;i<e.results.length;i++){
      const item=e.results[i],text=item[0]?.transcript?.trim();
      if(!text||echoOfMira(text))continue;
      if(heardAt===null)heardAt=phrase?0:played;
      interrupt();armIdle();
      if(item.isFinal===false)partial+=' '+text;
      else words=(words+' '+text).trim();
    }
    if(!words&&!partial)return;
    note('Hearing “'+(words+partial).trim()+'”');
    clearTimeout(finalTimer);
    if(words)finalTimer=setTimeout(finish,partial?2000:auto?550:100);
  };
  rec.onerror=e=>{
    if(listening!==rec)return;
    if(e.error==='no-speech'||e.error==='network'||e.error==='aborted')return ended(e.error);
    stopCall(e.error==='not-allowed'?'Microphone access denied. Use a typed reply.':'Mic · '+e.error+'. Check browser speech access.');
  };
  rec.onend=()=>ended('no speech');
  try{rec.start();controls();if(!auto)note('Listening… Tap Talk to stop.');
    captureTimer=setTimeout(()=>ended('quiet interval'),auto?30000:15000);
  }catch{ended('recognition unavailable')}
}
async function startCall(){
  if(auto){stopCall('Voice call paused. You can type or resume.',false);return}
  if(!useCloud()&&(!Rec||!synth))return note('This browser does not support voice calls. Try Chrome or use text.',true);
  quiet();auto=true;retries=0;sound=true;listenDeadline=Date.now()+600000;
  controls();note('Microphone active. Speak to interrupt Mira. Pause to stop.');
  if(useCloud())await cloudInput();
  if(auto&&!busy&&!terminal(s)){armIdle();speak()}
}
$('auto').onclick=startCall;
$('mic').onclick=()=>{
  if(auto){
    if(phrase){interrupt();listenAgain();return}
    stopCall('Voice paused.',false);return;
  }
  if(useCloud())return startCall();
  const active=!!listening;quiet();if(active){note('Stopped listening.');return}
  sound=!!synth;listen();
};
$('audioMode').onchange=()=>{quiet();stats={};$('voice').value='';voiceList();controls();note(useCloud()?'Press Start voice call. Use fictional details only.':'Browser speech mode selected.')};
function modal(title,children){
  suspend();
  set('title',title);$('body').replaceChildren(...children);$('modal').showModal();
}
function report(){
  if(!s)return;
  const lines=s.events.map(e=>String(e.seq).padStart(2,'0')+'  '+e.kind+'  '+e.text).join('\n');
  const status=s.phase==='accepted'?'Matched receipt '+s.ref+'. The request was accepted. Actual delivery is unverified.':s.phase==='pending'?'The courier response timed out. No matching receipt was returned. Check the ledger before another submission.':s.phase==='review'?'Review required. '+(s.events.find(e=>e.kind==='incident')?.text||'Verify the buyer’s account of the attempt.'):'No accepted request.';
  const b=node('button','Export JSON');b.onclick=()=>{const a=node('a');a.href=URL.createObjectURL(new Blob([JSON.stringify({...s,interruptions},null,2)],{type:'application/json'}));a.download='SA-'+s.id.slice(0,6)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)};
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
{
  const bolna=node('button',portable?'Bolna setup ↗':'Bolna call lab ↗','compact');
  bolna.onclick=()=>{
    const link=node('a',portable?'View the setup guide on GitHub ↗':'Open the call lab on port 4181 ↗');
    link.href=portable?'https://github.com/tusharg007/SecondAttempt#optional-bolna-web-calls':'http://127.0.0.1:4181/';
    link.target='_blank';link.rel='noopener noreferrer';
    modal('Talk to a Bolna agent',[
      node('p',portable?'This demo uses browser speech. The optional local Bolna lab supports live captions for both speakers, automatic hangup and post-call transcript review.':'Run Start-Bolna.cmd in the project folder first. The lab has a Mira prompt and setup instructions for your Bolna agent.'),
      node('p','This is a separate hosted call. Your local conversation is paused. The lab does not send your current transcript or update the courier. Bolna usage may be billed.'),
      link
    ]);
  };
  $('settings').append(bolna);
  if(!portable)try{config=await api('config')}catch{}
}
cloud=!!config.voice;
$('dgOption').disabled=!cloud;
$('inOption').disabled=!cloud||!config.sarvam;
$('aiOption').disabled=!config.model;
if(!cloud)set('dgOption','Deepgram · local only');
if(!cloud||!config.sarvam)set('inOption',cloud?'Sarvam · key required':'Sarvam · local only');
if(!config.model)set('aiOption',portable?'Groq · local only':'Groq · key required');
else if(!config.cascade)set('aiOption','Groq classifier');
if(cloud){
  $('audioMode').value='deepgram';
  if(config.model&&config.cascade)$('mode').value='groq';
  set('engine','Local voice desk');
}
voiceList();
await reset();
