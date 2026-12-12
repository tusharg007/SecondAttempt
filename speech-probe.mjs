// Optional live test. Only synthetic lines. No files or microphone.
import {spawnSync} from 'node:child_process';
import {speechService,voiceSettings} from './speech-service.mjs';
const service=speechService(voiceSettings(process.argv[2]));
for(const [line,lang] of [['Yes, this is my order.','en'],['Actually, Tuesday works better for me.','en'],['Yes.','en']]){
 try{
   const start=Date.now();
   const mp3=await service.speak(line,lang);
   const render=Date.now()-start;
   const {stdout, status}=spawnSync('ffmpeg',['-v','error','-f','mp3','-i','pipe:0','-ar','16000','-ac','1','-f','s16le','pipe:1'],{input:mp3,windowsHide:true,timeout:7000});
   if(status!==0)throw Error('Audio decoding unavailable');
   const pcm=Buffer.concat([Buffer.alloc(8000),stdout,Buffer.alloc(20000)]);
   const at=Date.now(),heard=await service.hear(pcm,lang);
   console.log({line,...heard,renderMs:render,asrMs:Date.now()-at,bytes:mp3.length});
 }catch(e){console.error(e.status?e.message:'Stopped: '+(e.cause?.code||e.name));process.exitCode=1;break}
}

