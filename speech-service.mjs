import {readFileSync} from 'node:fs';
import {parseEnv} from 'node:util';

export function voiceSettings(path) {
  const wanted=['DEEPGRAM_API_KEY'];
  const settings=path?parseEnv(readFileSync(path,'utf8').split(/\r?\n/).filter(l=>wanted.includes(l.split('=')[0].trim())).join('\n')):process.env;
  if(wanted.some(k=>!settings[k]))throw Error('Provide a Deepgram API key for voice mode.');
  return {dg:settings.DEEPGRAM_API_KEY};
}
export function speechService({dg},request=fetch){
  const cache=new Map();
  let blocked=false,tts=0,stt=0;
  async function call(name,url,headers,body){
    if(blocked)throw Error('Speech services paused for this process');
    const response=await request(url,{method:'POST',headers,body,redirect:'error',signal:AbortSignal.timeout(9500)});
    if(!response.ok){
      if([401,403,429].includes(response.status))blocked=true;
      const err=Error(name+' HTTP '+response.status);
      err.status=response.status;
      throw err;
    }
    return response;
  }
  return {
    async speak(text,lang){
      const key=lang+'|'+text;
      if(cache.has(key))return cache.get(key);
      if(++tts>60)throw Error('Speech generation budget reached');
      const spoken=text.replaceAll('14 December','the fourteenth of December').replaceAll('15 December','the fifteenth of December');
      if(lang!=='en')throw Error('Browser voice required for Hindi');
      const res=await call('Deepgram','https://api.deepgram.com/v1/speak?model=aura-2-andromeda-en&encoding=mp3',
        {'Authorization':'Token '+dg,'Content-Type':'application/json'},JSON.stringify({text:spoken}));
      const data=Buffer.from(await res.arrayBuffer());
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
      return send(await speech.speak(last.text,s.lang),200,'audio/mpeg');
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
