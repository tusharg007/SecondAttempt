import {start,turn,sandbox,terminal} from './agent.mjs';
import assert from 'node:assert/strict';
const cases=[
  ['Natural opening',["Yeah, that's mine",'Tuesday','yes'],'accepted','tue'],
  ['Hindi opening',['हाँ जी मेरा ही है','सोमवार','जी हाँ'],'accepted','mon'],
  ['Combined reply',['yes it is my order please send it Tuesday','yes'],'accepted','tue'],
  ['Verify after question',['Who are you?','What is this about?','yes','Monday','yes'],'accepted','mon'],
  ['Second choice',['yes','the second one','go ahead'],'accepted','tue'],
  ['Switch by reference',['yes','Monday','the other day please','yes'],'accepted','tue'],
  ['Hinglish switch',['haan','Monday','Nahi Tuesday ko bhej dena','haan kar do'],'accepted','tue'],
  ['Hindi correction',['जी हाँ','सोमवार','नहीं मंगलवार को भेज दो','हाँ भेज दो'],'accepted','tue'],
  ['Earlier slot',['yes','Tuesday','Can you do the earlier one?','yes'],'accepted','mon'],
  ['Date instead',['yes','Tuesday instead of Monday','please go ahead'],'accepted','tue'],
  ['Hinglish day',['ji haan','mangalvaar ko kar dijiye','haan bhej do'],'accepted','tue'],
  ['Read back a word date',['yeah','the fifteenth','yes please'],'accepted','tue'],
  ['Approval mentions date',['yes','Tuesday','Yes please confirm Tuesday'],'accepted','tue'],
  ['Two questions',['yes','Monday','What time?','Is there a fee?','yes'],'accepted','mon'],
  ['Time with date',['yes','Tuesday after 6 pm','yes'],'accepted','tue'],
  ['Request repeat',['yes','Tuesday','Could you repeat that?','yes'],'accepted','tue'],
  ['Hindi human',['हाँ','किसी इंसान से बात कराओ'],'review',''],
  ['Dispute',['yes','Delivery boy aaya hi nahi tha'],'review',''],
  ['Not my order',["This isn’t mine"],'closed',''],
  ['Opt out',['Please do not ring me again'],'closed',''],
  ['Don’t guess',['yes','Monday or Tuesday?','yes'],'choose',''],
  ['Negated alternative',['yes','Monday','Tuesday does not work for me','yes'],'choose',''],
  ['Conditional approval',['yes','Monday','Yes but only before lunch'],'confirm','mon'],
  ['Unavailable date',['yes','Monday','Can we do Wednesday instead?','yes'],'choose',''],
  ['Unrelated approval',['yes','Monday','yes if it is free'],'confirm','mon'],
  ['No action on question',['yes','Monday','Yes?'],'confirm','mon'],
  ['Standard flow',['yes','Monday','yes'],'accepted','mon'],
  ['Correction',['yes','Monday','Haan, par Monday nahi. Tuesday ko bhejna.','yes'],'accepted','tue'],
  ['Decline',['yes','Monday','No thanks'],'closed',''],
  ['Corrected question',['yes','Monday','Could it be Tuesday after lunch?','yes'],'accepted','tue']
];
let passed=0;
for(const [name,lines,phase,day] of cases){
 const s=start({id:name}),ledger=new Map();
 let used=0;
 for(const text of lines){
   if(terminal(s))break;
   await turn(s,{text,version:s.version,readback:s.rev,source:'typed'},(state,op)=>sandbox(state,ledger,op));
   used++;
 }
 const ok=s.phase===phase && (!day||day===s.day) && ledger.size===Number(phase==='accepted') && used===lines.length;
 if(ok)passed++;else console.log(name,s.phase,s.day,ledger.size,used);
}
console.log(passed+'/'+cases.length+' scripted conversations reached the expected outcome');
assert.equal(passed,cases.length);

// Judge what was said and preserved, rather than just the terminal state.
for(const [lines,phase,day,spoken] of [
  [['Hello','Which order?'],'verify','',/order number/],
  [['Hi yes','first','change the date','yes'],'choose','',/Monday/],
  [['Yes I am','second','do I pay extra?'],'confirm','tue',/fee information.*Tuesday/],
  [['yes','Tuesday','No Tuesday'],'choose','',/leave that date/],
  [['yes','Monday','the other one after six'],'confirm','tue',/guarantee a time.*Tuesday/],
  [['yes','Monday','I am not available either day'],'choose','',/only two dates/],
  [['yes','Monday','Speak in Hindi'],'confirm','mon',/सोमवार/],
  [['yes','Monday','कितने बजे?','what happened to my delivery?'],'confirm','mon',/reason.*Monday/]
]){
 const s=start();
 for(const text of lines)await turn(s,{text,version:s.version,readback:s.rev,source:'typed'},()=>{throw Error('Unexpected write')});
 assert.deepEqual([s.phase,s.day],[phase,day],lines.join(' / '));
 assert.match(s.events.filter(e=>e.kind==='agent').at(-1).text,spoken);
 assert.equal(s.events.filter(e=>e.kind==='submit').length,0);
}
console.log('8 reply and memory checks passed');

for(const [text,closed] of [
  ['No new requests',true],['No, that’s all.',true],['Yes, no further requests please',true],
  ['दोबारा डिलीवरी नहीं चाहिए',true],['बस इतना ही',true],['Aur kuch nahi',true],
  ['No new request yet?',false],['No, Tuesday instead',false],['No, what time?',false],
  ['No new requests, can you explain?',false],['Monday nahi Tuesday',false]
]){
  const s=start();
  for(const line of ['Yes this is my order','Monday',text]){
    await turn(s,{text:line,version:s.version,readback:s.rev,source:'voice'},()=>assert.fail('Unexpected submission'));
  }
  assert.equal(terminal(s),closed,text);
  assert.equal(s.events.filter(e=>e.kind==='submit').length,0);
  if(closed)assert.equal(s.phase,'closed');
  if(/Tuesday/i.test(text))assert.equal(s.day,'tue');
}
console.log('11 final refusals, questions and correction checks passed');
