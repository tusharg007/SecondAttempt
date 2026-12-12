import {launch} from './server.mjs';
import {start,turn,interpret,checkReceipt,sandbox} from './agent.mjs';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';

for(const r of JSON.parse(readFileSync('experiment.json')).results.filter(r=>r.variant==='B')){
  assert.equal(interpret(r.text,'confirm'),r.expected,r.text);
}
for(const text of ['yes but wait','not yet','yes?','Great. What time?','हाँ लेकिन पहले','नहीं','Haan par Monday nahi','yes only if tomorrow']){
  assert.notEqual(interpret(text,'confirm'),'approve',text);
}
const ledger=new Map();
const a=start({fault:'normal'});
const feed=async(text,readback=a.rev,model=null)=>turn(a,{text,source:'voice',version:a.version,readback},(s,op)=>sandbox(s,ledger,op),model);
await feed('yes');await feed('Monday');await feed('yes',0);
assert.equal(ledger.size,0);
await feed('Tuesday');await feed('yes',1);
assert.equal(ledger.size,0);
await feed('yes',a.rev,async()=>{throw Error('quota')});
assert.equal(ledger.size,0);
await feed('Monday');await feed('yes, only if before 9');
assert.equal(ledger.size,0);
await feed('Yes, submit it');
assert.equal(ledger.size,1);
const receipt=sandbox(a,ledger,'submit');
assert.equal(receipt.ref,a.ref);
for(const change of [{rev:99},{day:'tue'},{id:'bad'},{ref:null},{status:'pending'}])assert(!checkReceipt(a,{...receipt,...change}));
await assert.rejects(feed('yes'),/Stale turn/);
console.log('Consent, provider failure, receipt validation and language regression checks passed');

const app=await launch({file:':memory:',port:0,key:''});
try{
 const post=async(path,data)=>fetch(app.origin+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
 const create=async fault=>(await post('/start',{fault,lang:'en'})).json();
 const reply=(s,text)=>post('/turn',{id:s.id,text,source:'button',readback:s.rev,version:s.version});
 const say=async(s,text)=>(await reply(s,text)).json();
 for(const [fault,expected,writes] of [['normal','accepted',1],['lost','accepted',1],['unknown','pending',0],['limit','review',0],['invalid','review',1]]){
   let s=await create(fault);
   for(const text of ['Yes','Monday','Haan, par Monday nahi. Tuesday ko bhejna.','What time?'])s=await say(s,text);
   assert.equal(s.phase,'confirm');assert.equal(s.day,'tue');
   const responses=await Promise.all([reply(s,'Yes'),reply(s,'Yes')]);
   assert.deepEqual(responses.map(r=>r.status).sort(),[200,409]);
   const saved=await responses.find(r=>r.ok).json();
   assert.equal(saved.phase,expected);
   assert.equal(saved.events.filter(e=>e.kind==='submit').length,1);
   assert.equal(saved.events.filter(e=>e.kind==='claim').length,expected==='accepted'?1:0);
   assert.equal(app.db.prepare('SELECT COUNT(*) n FROM ledger WHERE key LIKE ?').get(s.id+'/%').n,writes);
   assert.equal((await reply(saved,'yes')).status,409);
   assert.deepEqual(await (await fetch(app.origin+'/session?id='+s.id)).json(),saved);
 }
 for(const text of ['Wrong number','End call','Nobody came']){
   const s=await say(await create('normal'),text);
   assert.equal(s.phase,text==='Nobody came'?'review':'closed');
   assert.equal(s.events.some(e=>e.kind==='submit'),false);
 }
 const scope=await (await fetch(app.origin+'/audit')).json();
 assert.equal(scope[0].calls,8);assert.equal(scope[0].calls_with_claims,2);assert.equal(scope[0].calls_to_review,0);
 assert.equal((await post('/reattempts',{})).status,403);
 assert.equal((await post('/start',{lang:'xx',fault:'normal'})).status,400);
 console.log('All five courier modes, concurrent confirmations, closed sessions and SQL scope passed');
}finally{await app.close()}
