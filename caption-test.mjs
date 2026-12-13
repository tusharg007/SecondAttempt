import assert from 'node:assert/strict';
import {captionService} from './caption-service.mjs';
import {CaptionLines,liveCaptions} from './captions.mjs';
import {launchBolna} from './bolna-local.mjs';

let processor;
const frames=[];
globalThis.AudioWorkletProcessor=class{port={postMessage:msg=>frames.push(msg)}};
globalThis.registerProcessor=(name,cls)=>{processor=new cls()};
await import('./caption-worklet.js');
const render=(n,left,right)=>processor.process([[new Float32Array(n).fill(left)],[new Float32Array(n).fill(right)]],[[new Float32Array(n)]]);
render(3200,.5,-.5);
const first=new Int16Array(frames.shift());
assert.equal(first.length,6400);
assert(first[0]>16000&&first[1]<-16000);
render(180,.5,.5);
processor.port.onmessage({data:{muted:true}});
render(80,.5,.5);processor.port.onmessage({data:'flush'});
const tail=new Int16Array(frames.shift());
assert.equal(tail.length,520);
assert(tail.every((sample,i)=>i%2?sample>16000:sample===0));
assert.equal(frames.shift(),'flushed');
console.log('PASS stereo separation, muting buffered samples and partial-frame flush');

let socket,connections=0,packets=0;
class Fake extends EventTarget{
  readyState=0;bufferedAmount=0;
  send(chunk){
    if(typeof chunk==='string'){
      assert.equal(JSON.parse(chunk).type,'CloseStream');
      this.emitWords(0,'नहीं धन्यवाद',true,2);
      this.close();
    }else{assert.equal(chunk.byteLength,12800);packets++}
  }
  emitWords(speaker,transcript,is_final,start){
    this.dispatchEvent(new MessageEvent('message',{data:JSON.stringify({type:'Results',is_final,start,channel_index:[speaker,2],channel:{alternatives:[{transcript}]}})}));
  }
  close(){this.readyState=3;this.dispatchEvent(new Event('close'))}
}
const captions=captionService(()=>'dummy',(url,auth)=>{
  assert.match(url,/multichannel=true/);assert.match(url,/channels=2/);
  assert.deepEqual(auth,['token','dummy']);connections++;return socket=new Fake();
});
const agent='sample';
const app=await launchBolna({port:0,config:()=>({agent,key:'test'}),captions,request:async()=>Response.json({
  run_id:'demo',agent_id:agent,sip_username:'sip',sip_password:'test',wss_url:'wss://example.invalid'
})});
const headers={Origin:app.origin,'X-Mira-Lab':'1'};
const post=(seq,data)=>fetch(app.origin+'/captions',{method:'POST',headers:{...headers,'X-Caption-Run':'demo','X-Caption-Seq':String(seq),'Content-Type':'application/octet-stream'},body:data});
const lines=new CaptionLines();
const collect=async(seq,buf)=>{
  const r=await post(seq,buf);assert.equal(r.status,200);
  for(const event of (await r.json()).updates)lines.add(event);
};
try{
  const res=await fetch(app.origin+'/session',{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:'{"captions":true}'});
  assert.equal(res.status,200);
  assert.equal((await post(1,first)).status,400);
  assert.equal((await post(0,new Uint8Array(12801))).status,413);
  assert.equal(connections,0);
  await collect(0,first);socket.readyState=1;socket.dispatchEvent(new Event('open'));
  socket.emitWords(1,'Did you',false,0);await collect(1,first);
  assert.equal(lines.rows()[0].text,'Did you');
  socket.emitWords(1,'Did you place this order?',true,0);
  socket.emitWords(1,'Did you place this order?',true,0);
  socket.emitWords(0,'नहीं',false,2);
  await collect(2,first);await collect(3,new Uint8Array());
  assert.deepEqual(lines.rows().map(l=>l.text),['Did you place this order?','नहीं धन्यवाद']);
  assert.equal(packets,3);assert.equal(connections,1);
  assert.equal((await post(4,first)).status,503);
  assert.equal(connections,1);
}finally{await app.close()}
console.log('PASS mock streaming, one socket per run, corrections, final text and request limits');

// Exercise the call-side capture lifecycle with simulated microphone and SDK playback.
let stopped=false,contextClosed=false,port,last,closeSent=false;
const track={enabled:true,stop(){stopped=true}},fakeStream={getTracks:()=>[track],getAudioTracks:()=>[track]};
const sources=[];
Object.defineProperty(globalThis,'navigator',{configurable:true,value:{mediaDevices:{getUserMedia:async()=>fakeStream}}});
globalThis.AudioContext=class{
  sampleRate=16000;audioWorklet={addModule:async()=>{}};
  async resume(){}
  createMediaStreamSource(){return {connect:(node,index,channel)=>sources.push(channel),disconnect(){}}}
  async close(){contextClosed=true}
};
globalThis.AudioWorkletNode=class{
  constructor(){this.port=port={postMessage:msg=>{if(msg==='flush')port.onmessage({data:'flushed'})}}}
  connect(){}disconnect(){}
};
const audio=new EventTarget();audio.srcObject=fakeStream;
globalThis.fetch=async(path,opts)=>{
  assert.equal(path,'/captions');
  if(!opts.body.byteLength)closeSent=true;
  return Response.json({updates:[{speaker:1,start:0,text:closeSent?'Thank you.':'Thank',final:closeSent}]});
};
const live=liveCaptions(audio,rows=>last=rows,()=>{});
await live.begin();live.start('demo');
assert.deepEqual(sources,[0,1]);port.onmessage({data:first.buffer});
live.mute(true);assert.equal(track.enabled,false);
await live.stop();assert(stopped&&contextClosed&&closeSent);assert.equal(last[0].text,'Thank you.');
console.log('PASS simulated audio lifecycle, mute, caption drain and microphone release');
