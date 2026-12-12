import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {speechService} from './speech-service.mjs';
import {start,turn,sandbox} from './agent.mjs';
let Input;
const messages=[];
class Base {constructor(){this.port={postMessage:m=>{if(m.type!=='ready')messages.push(m)}}}}
vm.runInNewContext(readFileSync('mic-worklet.js','utf8'),{AudioWorkletProcessor:Base,registerProcessor:(_,c)=>{Input=c}});
const detector=new Input();
const cmd=(enabled,playing)=>detector.port.onmessage({data:{enabled,playing}});
let offset=0;
function signal(ms,level){
  const samples=Float32Array.from({length:ms*16},()=>level*Math.sin(2*Math.PI*219*offset++/16000));
  for(let i=0;i<samples.length;i+=128)detector.process([[samples.subarray(i,i+128)]]);
}
cmd(true,true);
signal(900,.002);signal(40,.11);signal(560,.002);
assert.equal(messages.length,0,'impulse must not interrupt');
signal(120,.045);
assert.equal(messages[0].type,'start');
cmd(true,false);
signal(400,0);signal(240,.018);signal(740,0);
assert.equal(messages.length,1,'keep pauses inside the utterance');
signal(20,0);
assert.equal(messages[1].type,'turn');
assert(messages[1].pcm.length>16*1550);
assert(messages[1].pcm.slice(0,4800).some(v=>v>200));
cmd(true,false);signal(150,.013);signal(900,0);
assert.equal(messages[3].type,'turn','keep short quiet word');
cmd(false,false);signal(1200,.08);assert.equal(messages.length,4);
let attempts=0;
const speech=speechService({dg:'stub'},async()=>{attempts++;return new Response('',{status:401})});
await assert.rejects(speech.speak('a','en'),/401/);
await assert.rejects(speech.hear(Buffer.alloc(4000),'en'),/paused/);
assert.equal(attempts,1);
const s=start(),ledger=new Map();
for(const text of ['Yes. This is my order.','Why not today','Monday','Yes.']){
 await turn(s,{text,version:s.version,source:'voice',readback:s.rev},(state,op)=>sandbox(state,ledger,op));
}
assert.equal(s.phase,'accepted');
assert.equal(ledger.size,1);
assert.equal(s.events.find(e=>e.kind==='intent').text,'recipient');
assert(s.events.some(e=>e.kind==='agent'&&e.text.includes('slot today')));
console.log('Audio gate, short speech, pre-roll, pause, auth circuit breaker and four-turn transcript passed');
