import {classify,modelName} from './model.mjs';
import {writeFileSync,existsSync} from 'node:fs';
const out=process.argv[2]||'context-results.json';
if(!process.env.GROQ_API_KEY||existsSync(out))throw Error('Set a key and use a fresh report file');
const trials=[
 ['mon','Can you do the other one after six?','tue'],
 ['tue','Actually make it the earlier one','mon'],
 ['mon','Monday pe nahi ho paayega, Tuesday rakh do','tue'],
 ['tue','उस दिन नहीं आ पाऊँगा','unclear'],
 ['mon','Do I need to pay extra for that?','fee'],
 ['tue','Can you say that again please','repeat'],
 ['mon','Yeah but only if it arrives before lunch','time'],
 ['tue','Why was it not delivered earlier?','why'],
 ['mon','Could I talk to a real person instead?','review'],
 ['tue','Yes please submit it','approve']
];
const results=[];
for(const [i,[day,text,expected]] of trials.entries()){
  const s={phase:'confirm',day,events:[{kind:'agent',text:'Monday 14 December or Tuesday 15 December?'},{kind:'buyer',text:day==='mon'?'Monday':'Tuesday'},{kind:'agent',text:'Should I request '+(day==='mon'?'Monday 14':'Tuesday 15')+' December?'},{kind:'buyer',text}]};
  for(const variant of (i%2?['C','B']:['B','C'])){
    try{
      const r=await classify(text,s,process.env.GROQ_API_KEY,variant);
      results.push({day,text,expected,...r,correct:r.intent===expected});
      console.log(i+1,variant,r.intent,expected,r.ms);
      writeFileSync(out,JSON.stringify({model:modelName,phase:'confirm',results},null,2));
    }catch(e){console.error('Stopped',e.status||e.cause?.code||e.name);process.exit(1)}
    if(results.length<20)await new Promise(r=>setTimeout(r,2200));
  }
}
