import {liveCaptions} from './captions.mjs';
let activeCaptions=null,revision=0,reviewTimer;
function renderLines(rows){
  const chat=$('lines');
  const follow=chat.scrollHeight-chat.scrollTop-chat.clientHeight<70;
  const nodes=rows.map(({speaker,text,final})=>{
    const item=document.createElement('div'),label=document.createElement('b'),words=document.createElement('span');
    item.className='line '+(speaker===1?'mira':'buyer')+(final?'':' interim');
    label.textContent=speaker===1?'Mira':'You';words.textContent=text;
    item.append(label,words);return item;
  });
  chat.replaceChildren(...nodes);
  if(follow)chat.scrollTop=chat.scrollHeight;
}
const $=id=>document.getElementById(id);
const status=text=>$('status').textContent=text;
let call,run='',timer,blocked=false,budget=0,reads=0;
async function post(path,body){
  const response=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json','X-Mira-Lab':'1'},body:JSON.stringify(body),signal:AbortSignal.timeout(13000)});
  const data=await response.json();
  if(!response.ok){
    if([401,402,403,429,503].includes(response.status)){blocked=true;$('start').disabled=true;$('review').disabled=true}
    throw Error(data.error||'Call service unavailable.');
  }
  return data;
}
$('copy').onclick=async()=>{
  try{await navigator.clipboard.writeText($('prompt').textContent);$('copy').textContent='Copied'}
  catch{$('copy').textContent='Select the text above to copy'}
};
function done(current,message){
  if(call!==current)return;
  clearTimeout(timer);call=null;
  const previous=activeCaptions;activeCaptions=null;
  previous?.stop().catch(()=>{});
  $('remote').srcObject=null;
  $('enableCaptions').disabled=!canCaption;
  if(run&&!blocked){
    $('result').textContent='Call ended. Waiting for Bolna’s transcript…';
    const ticket=revision;
    reviewTimer=setTimeout(()=>{if(ticket===revision&&!call&&!reads)loadReport(true)},2200);
  }
  $('stop').disabled=$('mute').disabled=true;
  $('mute').textContent='Mute';
  $('start').disabled=blocked||budget<=0;
  $('review').disabled=blocked||!run;
  status((message==='Call ended · remote-hangup'?'Mira ended the call.':message)+(budget<=0?' Session limit reached.':''));
}
async function end(message){
  const current=call;if(!current)return;
  $('stop').disabled=true;
  try{await current.stop()}finally{done(current,message)}
}
$('stop').onclick=()=>end('Call ended.');
$('mute').onclick=()=>{
  if(!call)return;
  call.setMuted(!call.isMuted());
  activeCaptions?.mute(call.isMuted());
  $('mute').textContent=call.isMuted()?'Unmute':'Mute';
};
window.addEventListener('pagehide',()=>end('Call ended.'));
$('start').onclick=async()=>{
  if(call||blocked||budget<1)return;
  $('start').disabled=$('review').disabled=true;
  $('transcript').hidden=true;$('transcript').textContent='';$('run').textContent='';
  $('result').textContent='End the call to request a transcript.';
  run='';reads=0;budget--;clearTimeout(reviewTimer);
  const ticket=++revision;
  const enabled=!!(canCaption&&$('enableCaptions').checked);
  $('enableCaptions').disabled=true;
  $('lines').textContent='';
  $('captionState').textContent=enabled?'Connecting captions…':'Live captions off. The transcript will load when the call ends.';
  activeCaptions=enabled?liveCaptions($('remote'),rows=>{if(ticket===revision)renderLines(rows)},msg=>{if(ticket===revision)$('captionState').textContent=msg}):null;
  let issue='';
  const current=new window.BolnaWebCall({audioElement:$('remote'),getSession:async()=>{
    try{return await post('/session',{captions:enabled})}
    catch(e){issue=e.message;throw e}
  }});
  call=current;$('stop').disabled=false;
  current.on('state-change',state=>{if(call===current)status('Bolna · '+state)});
  current.on('error',e=>{
    if(call!==current)return;
    issue=issue||(e.code==='microphone_denied'?'Microphone permission denied.':'Call error · '+e.code);
    status(issue);
  });
  current.on('media-permission',()=>{if(call===current)activeCaptions?.begin()});
  current.on('call-start',()=>{
    if(call!==current)return;
    run=current.getRunId();activeCaptions?.start(run);$('run').textContent='Run '+run;
    $('mute').disabled=false;status('Connected · speak to Mira');
  });
  current.on('call-end',({reason})=>done(current,issue||'Call ended · '+reason));
  timer=setTimeout(()=>{if(call===current)end('Time limit reached.')},180000);
  try{await current.start()}catch{done(current,issue||'Could not connect. Check your Bolna agent settings.')}
};
$('review').onclick=()=>loadReport(false);
async function loadReport(automatic){
  clearTimeout(reviewTimer);
  if(!run||call||blocked||reads>=3)return;
  reads++;$('start').disabled=$('review').disabled=true;
  $('result').textContent='Loading this execution…';
  let complete=false;
  try{
    const data=await post('/review',{id:run});
    $('transcript').textContent=data.transcript;
    $('transcript').hidden=!data.transcript;
    complete=!!data.transcript&&data.status==='completed';
    if(!complete&&automatic&&reads===1){
      const ticket=revision;
      reviewTimer=setTimeout(()=>{if(ticket===revision&&!call&&reads===1)loadReport(true)},5500);
    }
    if(!data.transcript)$('result').textContent='Status · '+data.status+'. Transcript unavailable. Check Bolna call history or try later.';
    else if(!data.turns.some(t=>t.role==='Mira'))$('result').textContent='No labelled agent turns found. Review the raw transcript.';
    else{
      $('transcript').textContent=data.turns.map((t,i)=>(data.flags.includes(i+1)?'⚑ ':'')+(i+1)+' '+t.role+' · '+t.text).join('\n\n');
      $('result').textContent=data.flags.length?'Check possible unsupported confirmations on turns '+data.flags.join(', ')+'.':'No confirmation phrases flagged in the available transcript.';
    }
  }catch(e){$('result').textContent=e.message}
  finally{$('start').disabled=blocked||budget<=0;$('review').disabled=blocked||complete||reads>=3}
};
let canCaption=false;
try{
  const config=await (await fetch('/config',{cache:'no-store'})).json();
  $('prompt').textContent=config.prompt;$('hangup').textContent=config.hangup;budget=config.remaining;
  canCaption=!!config.captions;
  $('enableCaptions').disabled=!canCaption;
  if(!canCaption)$('captionState').textContent='Set DEEPGRAM_API_KEY locally and refresh for live captions. The post-call transcript works without it.';
  $('setup').open=!config.ready;
  if(config.paused)status('Provider paused after HTTP '+config.paused+'. Check your account before restarting.');
  else if(!config.ready)status('Add your Bolna API key and test agent ID below to enable calls.');
  else if(!budget)status('Session limit reached.');
  else{
    const sdk=document.createElement('script');sdk.src=config.sdk;
    sdk.onload=()=>{
      if(typeof window.BolnaWebCall!=='function')return status('SDK unavailable.');
      $('start').disabled=false;status('Configured · ready to start a web call');
    };
    sdk.onerror=()=>status('Unable to load the Bolna SDK from jsDelivr.');
    document.head.append(sdk);
  }
}catch{status('Local service unavailable. Run Start-Bolna.cmd and refresh.')}
