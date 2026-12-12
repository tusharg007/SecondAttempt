// Explicit, billed integration test. No microphone, no recordings, no Sarvam requests.
import {launch} from './server.mjs';
import {speechService,voiceSettings,optionalSetting} from './speech-service.mjs';
import {spawnSync} from 'node:child_process';
const file=process.argv[2];
const key=optionalSetting('GROQ_API_KEY',file);
if(!key)throw Error('Missing Groq configuration');
const speech=speechService(voiceSettings(file));
const app=await launch({file:':memory:',port:0,key,speech});
const json=async(route,body,headers={'Content-Type':'application/json'})=>{
 const res=await fetch(app.origin+route,{method:'POST',headers,body});
 if(!res.ok)throw Error('Stopped at '+route.split('?')[0]+' HTTP '+res.status);
 return res;
};
const headers={'X-Mira-Voice':'1','Content-Type':'application/octet-stream'};
try{
 let s=await (await json('/start',JSON.stringify({mode:'groq',lang:'en',fault:'lost'}))).json();
 let at=0;
 for(const line of ['Yes this is my order','For what','Work for what reason','Why did the previous delivery fail?','Monday','Actually make it Tuesday','What was my previous choice?','Is there a fee?','Yes']){
   const query=()=>'?id='+s.id+'&version='+s.version;
   const audio=at===1||at===2;
   let text=line;
   if(audio){
     const sample=await speech.speak(line+'?','en','deepgram','alternate');
     const {stdout,status}=spawnSync('ffmpeg',['-v','error','-f','mp3','-i','pipe:0','-ar','16000','-ac','1','-f','s16le','pipe:1'],{input:sample,windowsHide:true,timeout:7000});
     if(status!==0)throw Error('Audio decoder unavailable');
     const segment=Buffer.concat([Buffer.alloc(8000),stdout,Buffer.alloc(18000)]);
     const heard=await (await json('/hear'+query(),segment,headers)).json();
     text=heard.text; console.log('ASR',heard);
   }
   const count=s.events.length;
   s=await (await json('/turn',JSON.stringify({text,id:s.id,version:s.version,source:audio?'voice':'typed',readback:s.rev}))).json();
   const events=s.events.slice(count);
   console.log(at,events.map(e=>e.kind+'='+e.text).join(' / '));
   if(events.some(e=>e.kind==='fallback'))throw Error('Model stopped. No further requests.');
   if(audio){
     const bytes=await (await json('/speak'+query(),undefined,headers)).arrayBuffer();
     console.log('Synthesized reply',bytes.byteLength);
   }
   at++;
 }
 console.log('Result',s.phase,s.day,s.events.filter(e=>e.kind==='submit').length);
}finally{await app.close()}
