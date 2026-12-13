import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {runInNewContext} from 'node:vm';

const page=readFileSync('docs/index.html','utf8').replaceAll('\r','');
const source=page.split('<script type="module">')[1].split('</script>')[0];
assert.equal(source,readFileSync('hosted.mjs','utf8').trim().replaceAll('\r',''));
assert(page.includes("sha256-"+createHash('sha256').update(source).digest('base64')));
assert(page.includes('href="./desk.html"'));
assert(page.includes('No new requests'));
assert(!/localStorage|sessionStorage|document\.cookie|console\.|__MIRA__|__SCRIPT__/.test(page));
assert(readFileSync('docs/desk.html','utf8').includes('const portable=true'));
const ids=new Map([...page.matchAll(/ id="([^"]+)"/g)].map(m=>[m[1],{
  value:'',style:{},append(){},replaceChildren(){},focus(){}
}]));
const el=id=>ids.get(id);
let loads=0,session,attempts=0,forbid=false,failLoad=false;
class SDK{
  constructor(options){session=this;this.options=options;this.handlers={}}
  on(event,fn){this.handlers[event]=fn}
  getRunId(){return 'test-run'}
  async start(){
    attempts++;
    if(forbid){
      const err={code:'mint_failed',message:this.options.publicKey};
      this.handlers.error(err);this.handlers['call-end']({reason:'failed'});throw err;
    }
    this.handlers['media-permission']();this.handlers['call-start']();
  }
  isMuted(){return !!this.muted}
  setMuted(val){this.muted=val}
  async stop(){this.handlers['call-end']({reason:'local-hangup'})}
}
const hooks={};
const window={addEventListener:(name,handler)=>{hooks[name]=handler}};
const document={getElementById:el,createElement:()=>({}),head:{append(script){
  loads++;
  assert.equal(el('widget').value,'');
  assert.equal(el('agentId').value,'');
  assert.match(script.src,/^https:\/\/cdn\.jsdelivr\.net\/gh\/bolna-ai\/web-call@v3\.1\.0/);
  assert.match(script.integrity,/^sha384-/);
  if(failLoad)return script.onerror();
  window.BolnaWebCall=SDK;script.onload();
}}};
runInNewContext(source,{window,document,location:{hostname:'tusharg007.github.io',protocol:'https:'},setTimeout,clearTimeout,setInterval,clearInterval});
const key='pk_test_widget_123',id='00000000-0000-4000-8000-000000000001';
const submit=async(k=key,a=id)=>{
  el('widget').value=k;el('agentId').value=a;
  await el('connect').onsubmit({preventDefault(){}});
};
assert.equal(el('callView').hidden,true);
await submit('bn-'+'private');
assert.equal(el('widget').value,'');
await submit('');await submit(key,'agent name');
assert.equal(loads,0);
failLoad=true;await submit();assert(el('problem').textContent.includes('SDK'));failLoad=false;
await submit();assert.equal(attempts,0);assert.equal(el('callView').hidden,false);
await el('startCall').onclick();await el('startCall').onclick();
assert.equal(attempts,1);assert.equal(session.options.publicKey,key);assert.equal(session.options.agentId,id);
assert(!('apiKey' in session.options));assert.match(el('runLabel').textContent,/test-run/);
el('muteCall').onclick();assert(session.isMuted());
const old=session;session.handlers['call-end']({reason:'remote-hangup'});
assert.match(el('message').textContent,/agent ended/);
await el('startCall').onclick();old.handlers['call-end']({reason:'failed'});
assert.equal(el('callPhase').textContent,'Connected');
await el('endCall').onclick();
assert.equal(el('callPhase').textContent,'Call ended');
forbid=true;await el('startCall').onclick();await el('startCall').onclick();
assert.equal(attempts,3);assert.equal(el('startCall').disabled,true);
assert(!el('message').textContent.includes(key));
el('clear').onclick();assert(el('callView').hidden);assert.equal(el('widget').value,'');
await submit();hooks.pagehide();assert(el('callView').hidden);
assert.equal(el('agentId').value,'');
console.log('PASS public setup, private key rejection, CSP, SDK outage, start, mute, hangup, no retries and clearing.');
