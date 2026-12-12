import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { cases } from './cases.mjs';
import { replay } from './policy.mjs';

const db = new DatabaseSync(':memory:');
db.exec(`
  CREATE TABLE calls(id TEXT PRIMARY KEY, variant TEXT, lang TEXT);
  CREATE TABLE events(id TEXT REFERENCES calls, seq INTEGER, kind TEXT, day TEXT,
    rev INTEGER, ref TEXT, PRIMARY KEY(id,seq));
`);
function save(id, variant, lang, events) {
  db.prepare('INSERT INTO calls VALUES (?,?,?)').run(id, variant, lang);
  const add = db.prepare('INSERT INTO events VALUES (?,?,?,?,?,?)');
  events.forEach(({kind, day, rev, ref}, i) => add.run(id,i+1,kind,day,rev,ref));
}

const results = cases.map(([name, input, fault, expected, count, date], i) => {
  const result = replay(input,fault);
  const {state, writes, events} = result;
  assert.deepEqual([state,writes], [expected,count], name);
  assert.deepEqual(events.filter(e=>e.kind==='submit').map(e=>e.day),date?[date]:[],name);
  assert.equal(events.filter(e=>e.kind==='claim').length,expected==='accepted'?1:0,name);
  assert.equal(events.filter(e=>e.kind==='lookup').length, ['ackLost','unknown'].includes(fault)?1:0,name);
  for(const item of events.filter(e=>e.kind==='submit')) {
    const matching = events.filter(e=>e.rev===item.rev && e.day===item.day && e.seq<item.seq);
    assert.deepEqual(matching.filter(e=>['audio','consent'].includes(e.kind)).map(e=>e.kind),['audio','consent'],name);
  }
  if (input[0][0]==='wrong') assert.deepEqual(events.map(e=>e.kind),['agent','buyer','close']);
  if (events.some(e=>e.kind==='close')) assert.equal(events.at(-1).kind,'close');
  const lang = input.some(e=>/[\u0900-\u097f]|Haan/.test(e[1]))?'mixed':'en';
  save('SA-'+String(i+1).padStart(2,'0'), 'guarded', lang, events);
  return {name, ...result};
});

// Deliberate counterexamples verify that the SQL catches bad claims.
const claim = {kind:'claim',day:'tue',rev:2,ref:'REQ-2'};
const receipt = {...claim,kind:'receipt'};
const controls = [
  ['late', [claim,receipt]], ['wrong-date', [{...receipt,day:'mon'},claim]],
  ['wrong-revision', [{...receipt,rev:1},claim]], ['wrong-ref', [{...receipt,ref:'REQ-1'},claim]],
  ['absent', [claim]]
];
for(const [id,rows] of controls) save(id,'control','mixed',rows);
const sql = readFileSync(new URL('audit.sql',import.meta.url),'utf8');
const audit = db.prepare(sql).all();
const flagged = audit.filter(a=>a.verdict==='unsupported').map(a=>a.id);
assert.deepEqual(flagged,controls.map(c=>c[0]).sort());
assert.equal(audit.filter(a=>a.verdict==='supported').length,results.filter(r=>r.state==='accepted').length);
db.exec('CREATE TEMP VIEW claim_audit AS ' + sql);
const scope = db.prepare(readFileSync(new URL('scope.sql',import.meta.url),'utf8'));
const groups = scope.all();
assert.equal(groups.reduce((n,g)=>n+g.calls,0),results.length+controls.length);
assert.equal(groups.reduce((n,g)=>n+g.calls_to_review,0),controls.length);
// Duplicate a bad statement in the same call. Cohort counts must not move.
db.exec("INSERT INTO events SELECT id,seq+1,kind,day,rev,ref FROM events WHERE id='absent'");
assert.deepEqual(scope.all(),groups);
db.close();
if (process.argv.includes('--report')) {
  const {report} = await import('./report.mjs');
  console.log(report(results, audit, sql));
} else {
  console.log(results.length+' labelled scenarios passed. '+flagged.length+' injected bad claims detected.');
  console.table(audit);
  console.table(groups);
  if (process.argv.includes('--trace')) for(const result of results.slice(0,2)) {
    console.log(result.name);
    for(const e of result.events) console.log(e.seq, e.kind, e.text);
  }
}
