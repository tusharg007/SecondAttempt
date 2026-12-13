import assert from 'node:assert/strict';
import {launchBolna,review} from './bolna-local.mjs';

const key='example-private',agent='test-agent';
const sample='assistant: Would Monday work?\n user: Monday nahi Tuesday\n assistant: Tuesday is confirmed.\n assistant: I have not booked anything.';
assert.deepEqual(review(sample).flags,[3]);
assert.deepEqual(review('user: have you submitted it?\nassistant: No request has been sent.').flags,[]);
assert.deepEqual(review('assistant: आपकी डिलीवरी पक्की है।').flags,[1]);
let configured=false,status=200,history=[],wrong=false;
const request=async(url,opts)=>{
  history.push(url);assert.equal(opts.headers.Authorization,'Bearer '+key);
  if(status!==200)return new Response('private error',{status});
  if(url.endsWith('/freeswitch-session')){
    assert.equal(opts.method,'POST');
    const payload=JSON.parse(opts.body);
    assert.equal(payload.agent_id,agent);
    assert.match(payload.user_data.first_option,/Monday/);
    return Response.json({agent_id:agent,run_id:'call-1',sip_username:'test',sip_password:'per-call',wss_url:'wss://example.invalid',secret:key});
  }
  assert.equal(url,'https://api.bolna.ai/executions/call-1');
  assert.equal(opts.method,'GET');
  return Response.json({id:'call-1',agent_id:wrong?'unrelated':agent,status:'completed',transcript:sample,user_number:'hidden'});
};
const app=await launchBolna({port:0,config:()=>configured?{key,agent}:{key:'',agent:''},request});
const post=(path,data={},origin=app.origin)=>fetch(app.origin+path,{method:'POST',headers:{'Content-Type':'application/json',Origin:origin,'X-Mira-Lab':'1'},body:JSON.stringify(data)});
try{
  const html=await (await fetch(app.origin)).text();
  assert.match(html,/Bolna call lab/);
  assert.equal((await post('/session')).status,503);
  configured=true;
  const cfg=await (await fetch(app.origin+'/config')).json();
  assert.equal(cfg.ready,true);
  assert.match(cfg.hangup,/No new requests/);
  assert.match(cfg.hangup,/No, Tuesday instead/);
  assert.equal(JSON.stringify(cfg).includes(key),false);
  assert.equal((await post('/session',{},'https://example.invalid')).status,403);
  assert.equal((await post('/review',{id:'other'})).status,404);
  assert.equal(history.length,0);
  const session=await (await post('/session',{agent_id:'different'})).json();
  assert.equal(session.run_id,'call-1');assert.equal(session.secret,undefined);
  const noConsent=await fetch(app.origin+'/captions',{method:'POST',headers:{Origin:app.origin,'X-Mira-Lab':'1','X-Caption-Run':session.run_id,'X-Caption-Seq':'0','Content-Type':'application/octet-stream'},body:Buffer.alloc(4)});
  assert.equal(noConsent.status,403);
  const check=()=>post('/review',{id:session.run_id});
  wrong=true;assert.equal((await check()).status,502);wrong=false;
  const data=await (await check()).json();
  assert.deepEqual(data.flags,[3]);assert.equal(data.user_number,undefined);
  status=401;
  assert.equal((await check()).status,401);
  const n=history.length;
  assert.equal((await post('/session')).status,503);
  assert.equal(history.length,n);
  console.log('PASS mock Bolna session, origin, agent isolation, transcript flags and authentication stop');
  // Run the UI against simulated DOM, SDK and local HTTP responses without a browser, CDN or microphone.
  const elements=new Map([...html.matchAll(/id="([^"]+)"/g)].map(m=>[m[1],{disabled:true,textContent:''}]));
  const el=id=>{assert(elements.has(id),id);return elements.get(id)};
  let live;
  class Call{
    handlers={};muted=false;
    constructor(opts){this.opts=opts;live=this}
    on(name,fn){this.handlers[name]=fn}
    getRunId(){return this.run}
    isMuted(){return this.muted}
    setMuted(v){this.muted=v}
    async start(){this.run=(await this.opts.getSession()).run_id;this.handlers['call-start']()}
    async stop(){this.handlers['call-end']({reason:'local-hangup'})}
  }
  const original=globalThis.fetch;
  globalThis.window={BolnaWebCall:Call,addEventListener(){}};
  globalThis.document={getElementById:el,createElement:()=>({}),head:{append(s){assert.equal(s.src,cfg.sdk);s.onload()}}};
  let reportReads=0;
  globalThis.fetch=async (path,opts)=>{
    if(path==='/review')reportReads++;
    if(path==='/session')assert.equal(JSON.parse(opts.body).captions,false);
    return Response.json({'/config':cfg,'/session':session,'/review':data}[path]);
  };
  try{
    await import('./bolna-ui.mjs');
    assert.equal(el('start').disabled,false);await el('start').onclick();
    assert.match(el('run').textContent,/call-1/);
    el('mute').onclick();assert(live.isMuted());
    await el('stop').onclick();assert.equal(el('review').disabled,false);
    await el('review').onclick();assert.match(el('result').textContent,/turns 3/);
    assert.match(el('transcript').textContent,/Tuesday is confirmed/);
    const last=live;
    await el('start').onclick();
    last.handlers['call-end']({reason:'remote-hangup'});
    assert.equal(el('stop').disabled,false);
    live.handlers['call-end']({reason:'remote-hangup'});
    assert.match(el('status').textContent,/Mira ended/);
    await new Promise(resolve=>setTimeout(resolve,2400));
    assert.equal(reportReads,2);
    assert.match(el('transcript').textContent,/Tuesday is confirmed/);
    assert.equal(el('start').disabled,false);
    console.log('PASS simulated SDK mute, local and remote hangup, stale callback, opt-out and automatic review');
  }finally{globalThis.fetch=original;await live?.stop()}
}finally{await app.close()}
