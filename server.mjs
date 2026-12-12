import {voiceRequest} from './speech-service.mjs';
import {createServer} from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {start,turn,sandbox,faults,terminal} from './agent.mjs';
import {converse} from './dialogue.mjs';
const read=name=>readFileSync(new URL(name,import.meta.url),'utf8');
export async function launch({port=4178,file='secondattempt.sqlite',key=process.env.GROQ_API_KEY,speech=null}={}){
  const db=new DatabaseSync(file);
  db.exec(`
    CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY, data TEXT);
    CREATE TABLE IF NOT EXISTS ledger(key TEXT PRIMARY KEY, body TEXT);
    CREATE TABLE IF NOT EXISTS calls(id TEXT PRIMARY KEY,variant TEXT,lang TEXT);
    CREATE TABLE IF NOT EXISTS events(id TEXT, seq INTEGER,kind TEXT,day TEXT,rev INTEGER,ref TEXT, PRIMARY KEY(id,seq));
    CREATE TEMP VIEW claim_audit AS ${read('./lab/audit.sql')}
  `);
  const store={
    get(k){const r=db.prepare('SELECT body FROM ledger WHERE key=?').get(k);return r&&JSON.parse(r.body)},
    set(k,r){db.prepare('INSERT OR IGNORE INTO ledger VALUES (?,?)').run(k,JSON.stringify(r))}
  };
  function save(s){
    db.exec('BEGIN IMMEDIATE');
    try{
      db.prepare('INSERT OR REPLACE INTO sessions VALUES (?,?)').run(s.id,JSON.stringify(s));
      db.prepare('INSERT OR IGNORE INTO calls VALUES (?,?,?)').run(s.id,s.mode,s.lang);
      const insert=db.prepare('INSERT OR IGNORE INTO events VALUES (?,?,?,?,?,?)');
      for(const e of s.events)insert.run(s.id,e.seq,e.kind,e.day,e.rev,e.ref);
      db.exec('COMMIT');
    }catch(e){db.exec('ROLLBACK');throw e}
  }
  const load=id=>{const row=db.prepare('SELECT data FROM sessions WHERE id=?').get(id);return row&&JSON.parse(row.data)};
  const locks=new Set(), secret=randomUUID();
  let allowance=60,origin='';
  async function tool(s,op){
    const route=op==='submit'?'/reattempts':'/reattempts/by-key';
    const res=await fetch(origin+route+'?id='+s.id+'&rev='+s.rev,{method:op==='submit'?'POST':'GET',headers:{'X-Internal':secret},signal:AbortSignal.timeout(2000)});
    return await res.json();
  }
  const server=createServer(async(req,res)=>{
    const send=(data,status=200,type='application/json')=>{
      res.writeHead(status,{'Content-Type':type+'; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; media-src 'self' blob:"});
      res.end(type==='application/json'?JSON.stringify(data):data);
    };
    try{
      if(!['127.0.0.1:'+server.address().port,'localhost:'+server.address().port].includes(req.headers.host))return send({},403);
      if(req.headers.origin&&req.headers.origin!=='http://'+req.headers.host)return send({},403);
      const url=new URL(req.url,origin), path=url.pathname;
      if(speech&&(path==='/speak'||path==='/hear'))return await voiceRequest(req,url,load,speech,send);
      if(path==='/reattempts'||path==='/reattempts/by-key'){
        if(req.headers['x-internal']!==secret)return send({},403);
        const s=load(url.searchParams.get('id'));
        if(!s||s.phase!=='confirm'||Number(url.searchParams.get('rev'))!==s.rev)return send({},409);
        const op=path==='/reattempts'?'submit':'lookup';
        if(req.method!==(op==='submit'?'POST':'GET'))return send({},405);
        const result=sandbox(s,store,op);
        return send(result,typeof result.status==='number'?result.status:200);
      }
      if(req.method==='GET'){
        if(path==='/')return send(read('./index.html'),200,'text/html');
        if(path==='/demo')return send(read('./docs/index.html'),200,'text/html');
        if(path==='/review')return send(read('./REVIEW.html'),200,'text/html');
        if(path==='/mic-worklet.js'||path==='/ui.mjs'||path==='/agent.mjs'||path==='/language.mjs')return send(read('.'+path),200,'text/javascript');
        if(path==='/config')return send({model:!!key&&allowance>0,voice:!!speech&&speech.hasDeepgram!==false,sarvam:!!speech?.hasSarvam,cascade:true});
        if(path==='/audit')return send(db.prepare(read('./lab/scope.sql')).all());
        if(path==='/session'){
          const s=load(url.searchParams.get('id'));
          return s?send(s):send({},404);
        }
        return send({},404);
      }
      if(req.method!=='POST'||req.headers['content-type']!=='application/json')return send({},400);
      let data='';
      req.setEncoding('utf8');
      for await(const chunk of req){data+=chunk;if(data.length>4096)return send({},413)}
      const b=JSON.parse(data);
      if(path==='/start'){
        if(!faults.includes(b.fault)||!['hi','en'].includes(b.lang))return send({},400);
        const s=start({lang:b.lang,fault:b.fault,mode:key&&allowance>0&&b.mode==='groq'?'groq':'local'});
        save(s);return send(s);
      }
      if(path!=='/turn'||typeof b.id!=='string'||typeof b.text!=='string'||!b.text.trim()||b.text.length>320)return send({},400);
      const s=load(b.id);
      if(!s)return send({},404);
      if(locks.has(s.id)||s.version!==b.version||terminal(s))return send(s,409);
      locks.add(s.id);
      try{
        await turn(s,b,tool,s.mode==='groq'?async(text,session,hint)=>{
          if(allowance<=0)throw Error('Limit');
          allowance--;
          try{return await converse(text,session,key,hint)}
          catch(e){allowance=0;console.warn('Model disabled after provider error',e.status||e.name);throw e}
        }:null);
        save(s);return send(s);
      }finally{locks.delete(s.id)}
    }catch(e){send({error:e instanceof SyntaxError?'Invalid JSON':'Request failed'},e instanceof SyntaxError?400:500)}
  });
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',resolve)});
  origin='http://127.0.0.1:'+server.address().port;
  return {origin,db,close:async()=>{await new Promise(resolve=>{server.close(resolve);server.closeAllConnections()});db.close()}};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const app=await launch({file:process.argv.includes('--memory')?':memory:':'secondattempt.sqlite'});
  console.log('SecondAttempt running at '+app.origin);
  if(process.argv.includes('--memory')){process.stdin.on('data',async()=>{await app.close();process.exit()})}
}
