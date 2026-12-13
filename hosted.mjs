// This entry point accepts a Bolna browser widget key only. No account secrets.
const sdkUrl='https://cdn.jsdelivr.net/gh/bolna-ai/web-call@v3.1.0/dist/bolna-web-call.min.js';
const integrity='sha384-92syNn0V4uFXLGZBTpMbQ2dGfp6qCKv9hPSJYQD7Lgj22PT+q2vaSwydI/cmvI8T';
const $=id=>document.getElementById(id);
const put=(id,value)=>$(id).textContent=value;
const host=location.hostname;
const usable=location.protocol==='https:'||['localhost','127.0.0.1'].includes(host);
const keyShape=/^pk_[A-Za-z0-9._-]{8,250}$/;
const idShape=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
let settings=null,active=null,sdkReady=null,revision=0,started=0,timer,cutoff;
function loadSDK(){
  if(sdkReady)return sdkReady;
  sdkReady=new Promise((resolve,reject)=>{
    const tag=document.createElement('script');
    const limit=setTimeout(()=>reject(Error('Timeout')),12000);
    tag.src=sdkUrl;tag.integrity=integrity;tag.crossOrigin='anonymous';tag.referrerPolicy='no-referrer';
    tag.onload=()=>{clearTimeout(limit);typeof window.BolnaWebCall==='function'?resolve():reject(Error('Missing SDK'))};
    tag.onerror=()=>{clearTimeout(limit);reject(Error('Unavailable'))};
    document.head.append(tag);
  }).catch(e=>{sdkReady=null;throw e});
  return sdkReady;
}
function time(){
  const sec=started?Math.max(0,Math.floor((Date.now()-started)/1000)):0;
  return [Math.floor(sec/60),sec%60].map(x=>String(x).padStart(2,'0')).join(':');
}
function log(text){
  const li=document.createElement('li');li.textContent=time()+'  '+text;
  $('activity').append(li);
}
function tell(phase,message){
  put('callPhase',phase);put('message',message);
}
function clearForm(){
  $('widget').value='';$('agentId').value='';put('problem','');
}
function clearTimers(){
  clearInterval(timer);clearTimeout(cutoff);$('level').style.transform='scaleX(0)';
}
function resetDesk(){
  revision++;settings=null;clearForm();clearTimers();
  const old=active;active=null;
  if(old)old.stop().catch(()=>{});
  $('callView').hidden=true;$('setupView').hidden=false;
  $('continue').disabled=!usable;$('activity').replaceChildren();
  $('muteCall').disabled=$('endCall').disabled=true;
  $('startCall').disabled=false;$('clear').disabled=false;
  put('muteCall','Mute');put('elapsed','00:00');put('agentLabel','Your agent');
  put('runLabel','Review transcripts in the agent owner’s Bolna dashboard. Widget keys can only start calls.');
  if(!usable)put('problem','Open the HTTPS site to make a Bolna call.');
}
function bad(id,reason){
  $(id).focus();put('problem',reason);
}
function guardPrivate(){
  for(const id of ['widget','agentId']){
    if(/^(?:bn-|sk-|gsk_|Bearer |eyJ)/i.test($(id).value.trim())){
      $(id).value='';
      bad(id,'Private credentials are not accepted. Use a public pk_ key from Developers → Web widget.');
      return true;
    }
  }
  return false;
}
for(const id of ['widget','agentId'])$(id).oninput=()=>{put('problem','');guardPrivate()};
$('connect').onsubmit=async e=>{
  e.preventDefault();
  if(!usable||$('continue').disabled||guardPrivate())return;
  const publicKey=$('widget').value.trim(),agentId=$('agentId').value.trim();
  if(!keyShape.test(publicKey))return bad('widget','Enter a public widget key starting with pk_.');
  if(!idShape.test(agentId))return bad('agentId','Copy the full agent ID from Agent Studio, including hyphens.');
  const ticket=++revision;
  $('continue').disabled=true;put('continue','Loading Bolna…');
  // Clear fields before loading the external script. Never use URLs, logs or browser storage for configuration.
  clearForm();
  try{
    await loadSDK();
    if(ticket!==revision)return;
    clearForm();settings={publicKey,agentId};
    $('setupView').hidden=true;$('callView').hidden=false;
    put('agentLabel','Agent '+agentId.slice(0,8)+'…'+agentId.slice(-4));
    tell('Ready to call','Bolna will check the widget key, agent and domain when you start.');
    $('callTitle').focus();
  }catch{
    if(ticket===revision)bad('widget','The Bolna SDK could not load. Check your connection or open the demo.');
  }finally{
    put('continue','Continue to call desk →');$('continue').disabled=!usable;
  }
};
function errorMessage(err){
  switch(err?.code){
    case 'at_capacity':return 'This widget reached a call limit. Check the limits in Bolna.';
    case 'microphone_denied':return 'Microphone access was denied. Check this site’s microphone permission.';
    case 'mint_failed':return 'Bolna could not start the session. Check the widget key, agent ID, balance and allowed domain '+host+'.';
    case 'autoplay_blocked':return 'Allow sound for this site, then start a new call.';
    case 'call_rejected':return 'Bolna declined the call. Check that the agent is available for web calls.';
    default:return 'Unable to connect. Check your network and Bolna’s web call settings.';
  }
}
function finish(call,phase,message,lock=false){
  if(active!==call)return;
  active=null;clearTimers();put('elapsed',time());
  $('startCall').disabled=lock;$('clear').disabled=false;
  $('muteCall').disabled=$('endCall').disabled=true;put('muteCall','Mute');
  tell(phase,message);log(phase);
}
async function end(limit=false){
  const call=active;if(!call)return;
  $('endCall').disabled=true;
  try{await call.stop()}finally{finish(call,'Call ended',limit?'Three-minute limit reached.':'You ended the call.')}
}
$('startCall').onclick=async()=>{
  if(active||!settings||$('startCall').disabled)return;
  let call;
  try{call=new window.BolnaWebCall({...settings})}
  catch{tell('Unable to start','Check the agent and widget key.');return}
  active=call;started=0;let error,limit=false;
  $('startCall').disabled=$('clear').disabled=true;
  $('endCall').disabled=false;$('activity').replaceChildren();
  put('runLabel','Waiting for the agent.');put('elapsed','00:00');
  tell('Connecting','Starting a secure voice session…');log('Session requested');
  call.on('media-permission',()=>{if(active===call)log('Microphone enabled')});
  call.on('state-change',state=>{if(active===call&&state==='ringing')tell('Ringing','Waiting for your agent…')});
  call.on('call-start',()=>{
    if(active!==call)return;
    started=Date.now();$('muteCall').disabled=false;
    tell('Connected','Speak naturally. Use Mute to pause your microphone.');log('Agent connected');
    put('runLabel','Call ID · '+call.getRunId());
    timer=setInterval(()=>put('elapsed',time()),1000);
  });
  call.on('volume-level',v=>{if(active===call)$('level').style.transform='scaleX('+Math.min(1,Math.max(0,Number(v)||0))+')'});
  function failed(){
    if(active!==call)return;
    put('runLabel','No automatic redial. Check your settings before trying again.');
    const lock=error?.code==='mint_failed'||error?.code==='at_capacity';
    if(lock)settings=null;
    finish(call,'Call failed',errorMessage(error),lock);
  }
  call.on('error',err=>{if(active===call)error=err});
  call.on('call-end',({reason})=>{
    if(reason==='failed'||error)return failed();
    finish(call,'Call ended',limit?'Three-minute limit reached.':reason==='remote-hangup'?'Your agent ended the call.':'You ended the call.');
  });
  cutoff=setTimeout(()=>{if(active===call){limit=true;end(true)}},180000);
  try{await call.start()}catch(e){error??=e;failed()}
};
$('endCall').onclick=()=>end();
$('muteCall').onclick=()=>{
  if(!active)return;
  active.setMuted(!active.isMuted());
  const muted=active.isMuted();
  put('muteCall',muted?'Unmute':'Mute');log(muted?'Microphone muted':'Microphone on');
  put('message',muted?'Your microphone is muted.':'Your microphone is on.');
};
$('clear').onclick=()=>{resetDesk();$('setupTitle').focus()};
$('demoLink').onclick=()=>clearForm();
window.addEventListener('pagehide',resetDesk);
window.addEventListener('pageshow',e=>{if(e.persisted)resetDesk()});
for(const [button,field,original] of [['copyPrompt','template','Copy prompt'],['copyEnd','completion','Copy rule']]){
  $(button).onclick=async()=>{
    try{await navigator.clipboard.writeText($(field).textContent);put(button,'Copied')}
    catch{put(button,'Select the text below to copy')}
    setTimeout(()=>put(button,original),2500);
  };
}
put('allowedHost',host||'tusharg007.github.io');
resetDesk();
