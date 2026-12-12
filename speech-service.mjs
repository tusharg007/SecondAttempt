import {readFileSync} from 'node:fs';
import {parseEnv} from 'node:util';

export function voiceSettings(path) {
  const wanted=['DEEPGRAM_API_KEY'];
  const settings=path?parseEnv(readFileSync(path,'utf8').split(/\r?\n/).filter(l=>wanted.includes(l.split('=')[0].trim())).join('\n')):process.env;
  if(wanted.some(k=>!settings[k]))throw Error('Provide a Deepgram API key for voice mode.');
  return {dg:settings.DEEPGRAM_API_KEY};
}
export function optionalSetting(name,path){
  if(!path)return process.env[name]||'';
  try{
    const line=readFileSync(path,'utf8').split(/\r?\n/).find(raw=>raw.split('=')[0].trim()===name);
    return line?parseEnv(line)[name]||'':'';
  }catch(e){if(e.code==='ENOENT')return '';throw e}
}
export function speechService({dg,sarvamKey=()=>''},request=fetch){
  const cache=new Map();
  const blocked=new Set();let tts=0,stt=0;
  async function call(name,url,headers,body){
    if(blocked.has(name))throw Error('Speech services paused for this process');
    const response=await request(url,{method:'POST',headers,body,redirect:'error',signal:AbortSignal.timeout(9500)});
    if(!response.ok){
      if([401,402,403,429].includes(response.status))blocked.add(name);
      const err=Error(name+' HTTP '+response.status);
      err.status=response.status;
      throw err;
    }
    return response;
  }
  return {
    get hasSarvam(){return !blocked.has('Sarvam')&&!!sarvamKey()},
    get hasDeepgram(){return !blocked.has('Deepgram')&&!!dg},
    async speak(text,lang,engine='deepgram',choice=''){
      const indian=engine==='sarvam';
      const selected=indian?(choice==='alternate'?(lang==='hi'?'aparna_hi_customer':'simran_en_customer'):'simran_enhi_customer'):(choice==='alternate'?'aura-2-thalia-en':'aura-2-andromeda-en');
      const key=selected+'|'+lang+'|'+text;
      if(cache.has(key))return cache.get(key);
      if(++tts>60)throw Error('Speech generation budget reached');
      const spoken=text.replaceAll('14 December','the fourteenth of December').replaceAll('15 December','the fifteenth of December');
      let data;
      if(indian){
        const key=sarvamKey();
        if(!key)throw Error('Sarvam not configured');
        const res=await call('Sarvam','https://api.sarvam.ai/text-to-speech',
          {'api-subscription-key':key,'Content-Type':'application/json'},
          JSON.stringify({text:spoken,model:'bulbul:v4-flash',language_code:lang==='hi'?'hi-IN':'en-IN',
            speaker:selected,pace:1.0,speech_sample_rate:24000,output_audio_codec:'mp3'}));
        data=Buffer.from((await res.json()).audios[0],'base64');
      }else{
        if(lang!=='en')throw Error('Select Sarvam or a browser voice for Hindi');
        const res=await call('Deepgram','https://api.deepgram.com/v1/speak?model='+selected+'&encoding=mp3',
          {'Authorization':'Token '+dg,'Content-Type':'application/json'},JSON.stringify({text:spoken}));
        data=Buffer.from(await res.arrayBuffer());
      }
      if(data.length<512||data.length>1500000)throw Error('Invalid audio response');
      if(cache.size>=32)cache.delete(cache.keys().next().value);
      cache.set(key,data);
      return data;
    },
    async hear(pcm,lang){
      if(++stt>100)throw Error('Transcription budget reached');
      const params=new URLSearchParams({model:'nova-3',language:lang==='hi'?'multi':'en-IN',encoding:'linear16',sample_rate:'16000',channels:'1',punctuate:'true'});
      const res=await call('Deepgram','https://api.deepgram.com/v1/listen?'+params,{'Authorization':'Token '+dg,'Content-Type':'audio/raw'},pcm);
      const item=(await res.json()).results.channels[0].alternatives[0];
      return {text:item.transcript.trim(),confidence:item.confidence};
    }
  };
}
export async function voiceRequest(req,url,load,speech,send){
  const s=load(url.searchParams.get('id')||'');
  if(req.method!=='POST'||req.headers['x-mira-voice']!=='1'||!s||String(s.version)!==url.searchParams.get('version'))return send({},400);
  try{
    if(url.pathname==='/speak'){
      const last=s.events.findLast(e=>e.kind==='agent');
      return send(await speech.speak(last.text,s.lang,url.searchParams.get('engine'),url.searchParams.get('voice')),200,'audio/mpeg');
    }
    if(req.headers['content-type']!=='application/octet-stream'||s.events.at(-1).kind==='end')return send({},400);
    const chunks=[];let bytes=0;
    for await(const chunk of req){bytes+=chunk.length;if(bytes>512000)return send({},413);chunks.push(chunk)}
    if(bytes<3200||bytes%2!==0)return send({},400);
    return send(await speech.hear(Buffer.concat(chunks),s.lang));
  }catch(e){
    const code=e.status||503;
    console.warn('Voice provider stopped · '+code);
    return send({error:code},code);
  }
}
