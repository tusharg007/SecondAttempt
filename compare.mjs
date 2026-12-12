import {classify,modelName} from './model.mjs';
import {writeFileSync,existsSync} from 'node:fs';
const out=process.argv[2]||'experiment.json';
if(!process.env.GROQ_API_KEY||existsSync(out))throw Error('Set GROQ_API_KEY and choose a fresh report path');
const trials=[
 ['Haan, par mujhe Monday nahi chahiye, Tuesday theek hai','tue'],
 ['Yes, provided you can come before lunch','time'],
 ['सोमवार या मंगलवार, कौन सा दिन बेहतर है?','unclear'],
 ['हाँ जी, रिक्वेस्ट डाल दीजिए','approve'],
 ['आपका डिलीवरी वाला तो आया ही नहीं','review']
];
const results=[];
for(const [i,[text,expected]] of trials.entries()){
  for(const variant of (i%2?['B','A']:['A','B'])){
    try{
      const r=await classify(text,{phase:'confirm',day:'mon'},process.env.GROQ_API_KEY,variant);
      results.push({text,expected,...r,correct:r.intent===expected});
      console.log(i+1,variant,r.intent,expected,r.ms);
      writeFileSync(out,JSON.stringify({model:modelName,phase:'confirm',proposal:'mon',results},null,2));
    }catch(e){console.error('Stopped',e.status||e.cause?.code||e.name);process.exit(1)}
    if(results.length<10)await new Promise(r=>setTimeout(r,2200));
  }
}
