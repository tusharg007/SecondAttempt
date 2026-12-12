// Synthetic demo clock. Changing the options also requires updating the classifier.
export const dates={mon:'Monday, 14 December',tue:'Tuesday, 15 December'};
export const faults=['lost','normal','unknown','invalid','limit'];
const hindi={mon:'सोमवार, चौदह दिसंबर',tue:'मंगलवार, पंद्रह दिसंबर'};
export const terminal=s=>['accepted','pending','review','closed'].includes(s.phase);
const clean=t=>t.toLowerCase().replace(/[.,!।"“”]+/gu,' ').replace(/\s+/g,' ').trim();
const yes=/^(yes|yeah|yes please|yes it is|yes it is my order|yes this is my order|हाँ जी|हां जी|this is my order|this is me|speaking|haan|han|ji|ji haan|हाँ|हां|जी|जी हाँ|जी हां|हाँ मेरा है|हां मेरा है)$/u;
const approve=/^(yes|yes please|yes (please )?(send|submit|confirm|request)( it| that request| the request)?|confirm|please submit|go ahead|haan|han|haan bhej do|haan kar do|ji haan|हाँ|हां|जी हां|जी हाँ|हाँ भेज दो|हां भेज दो|भेज दीजिए|जी भेज दीजिए|हाँ कर दो|हाँ जी रिक्वेस्ट डाल दीजिए|हां जी रिक्वेस्ट डाल दीजिए|हाँ जी|हां जी)$/u;
export function interpret(raw,phase){
  const t=clean(raw);
  if(/\b(wrong (person|number)|not (my|mine)|not the recipient)\b|गलत नंबर|मेरा नहीं|गलत नम्बर/.test(t))return 'wrong';
  if(/\b(stop|goodbye|bye|hang up|end (this |the )?call|do not call|call band)\b|कॉल बंद|फोन रख|फ़ोन रख|मत कॉल/.test(t))return 'stop';
  if(/\b(nobody|no one|never came|fake attempt|koi (nahi|nahin|aaya hi nahi)|human|supervisor|person|address change|cancel (my |the )?order)\b|आया ही नहीं|कोई नहीं|कोई आया|किसी ने|नहीं आया|बात करवा|ऑर्डर रद्द/.test(t))return 'review';
  if(phase==='verify')return yes.test(t)?'recipient':'unclear';
  if(/\b(what time|kitne|guarantee|only if|before|after|agar|when|how much|time slot|if)\b|कितने|कब|बजे|पहले|अगर/.test(t))return 'time';
  if(/^(no|no thanks|no thank you|not now|nahi|nahin|नहीं|मत भेजो)$|\b(don't|do not|cancel|hold off|don't submit)\b|मत भेज|रहने दो/.test(t))return 'decline';
  const m=/\b(mon(day)?|somvaar|somvar|14(th)?)\b|सोमवार|चौदह|१४/.test(t);
  const u=/\b(tue(s(day)?)?|mangalvar|mangalwar|15(th)?)\b|मंगलवार|पंद्रह|पन्द्रह|१५/.test(t);
  if(m&&u){
    if(/(monday|सोमवार) (nahi[n]?|नहीं) (chahiye )?(tuesday|मंगलवार)|not monday (but )?tuesday|monday (actually |sorry |no |make it )+tuesday/.test(t))return 'tue';
    if(/(tuesday|मंगलवार) (nahi[n]?|नहीं) (monday|सोमवार)|not tuesday (but )?monday|tuesday (actually |sorry |no |make it )+monday/.test(t))return 'mon';
    return 'unclear';
  }
  if(/\b(no|nahi|nahin|not|or|except|can't|cannot|kal|tomorrow|next|instead of|wednesday|thursday|friday|saturday|sunday)\b|नहीं|या |कल|अगले|बुधवार|गुरुवार|शुक्रवार|शनिवार|रविवार/.test(t))return 'unclear';
  if(m||u)return m?'mon':'tue';
  return approve.test(t)?'approve':'unclear';
}
export function record(s,kind,text){
  s.events.push({seq:s.events.length+1,kind,text,rev:s.rev,day:s.day,ref:s.ref,at:Date.now()});
}
export function start({lang='en',fault='lost',id=crypto.randomUUID(),mode='rules'}={}){
  const s={id,lang,fault,mode,phase:'verify',rev:0,day:'',ref:'',version:0,events:[],miss:0,started:Date.now()};
  record(s,'agent',lang==='hi'?'नमस्ते, मैं मीरा हूँ, एक स्वचालित डिलीवरी सहायक। क्या ये आपका ऑर्डर है?':'Hi, I’m Mira, an automated delivery assistant. Is this your order?');
  return s;
}
export function checkReceipt(s,r){return r?.id===s.id && r.rev===s.rev && r.day===s.day && r.status==='accepted' && typeof r.ref==='string' && /^REQ-[A-F0-9]{8}$/.test(r.ref)}
export function sandbox(s,ledger,op){
  const key=s.id+'/'+s.rev;
  if(op==='lookup')return ledger.get(key)??{status:404};
  if(s.fault==='limit')return {status:429};
  if(s.fault==='unknown')return {status:504};
  const row=ledger.get(key)??{id:s.id,rev:s.rev,day:s.day,status:'accepted',ref:'REQ-'+crypto.randomUUID().slice(0,8).toUpperCase()};
  ledger.set(key,row);
  if(s.fault==='lost') return {status:504};
  if(s.fault==='invalid')return {...row,day:s.day==='mon'?'tue':'mon'};
  return row;
}
export async function turn(s,input,tool,model){
  if(terminal(s)||input.version!==s.version)throw Error('Stale turn');
  const hi=s.lang==='hi', say=(en,h)=>record(s,'agent',hi?h:en);
  const done=(state,en,h)=>{s.phase=state; say(en,h);record(s,'end','Session ended')};
  const review=()=>done('review','I’ve flagged this case for review. No date is confirmed.','मामले की जाँच का अनुरोध दर्ज है। अभी कोई तारीख पक्की नहीं है।');
  s.version++;
  const text=input.text.trim();
  record(s,'buyer',text);
  let intent=interpret(text,s.phase);
  if(model && s.phase!=='verify' && !['stop','wrong','review','decline'].includes(intent)){
    try{
      const r=await model(text,s);
      record(s,'model',r.intent+' · '+r.ms+' ms · '+r.variant);
      // A model can request clarification or review. It cannot invent approval or a date.
      if(r.intent==='review')intent='review';
      else if(r.intent==='time' && intent!=='time')intent='time';
      else if(r.intent==='decline')intent='decline';
      else if(r.intent!==intent && ['approve','mon','tue'].includes(intent))intent='unclear';
    }catch(e){
      record(s,'fallback','Model unavailable · '+(e.status||'offline')+' · switching to rules');
      s.mode='rules';
      if(intent==='approve')intent='unclear';
    }
  }
  record(s,'intent',intent);
  if(['wrong','stop','decline'].includes(intent))return done('closed','Understood. I haven’t changed anything. Goodbye.','ठीक है। कोई बदलाव नहीं किया गया। धन्यवाद।');
  if(intent==='review')return review();
  if(s.version>=16||Date.now()-s.started>600000)return review();
  const options=()=>say('We missed you. Would Monday, 14 December or Tuesday, 15 December work?','डिलीवरी नहीं हो पाई। सोमवार चौदह दिसंबर या मंगलवार पंद्रह दिसंबर, कौन सा दिन ठीक रहेगा?');
  if(s.phase==='verify'){
    if(intent==='recipient'){s.phase='choose';s.miss=0;record(s,'lookup','2 eligible dates · Asia/Kolkata');return options()}
    if(++s.miss>=2)return done('closed','I couldn’t verify the recipient. Goodbye.','पुष्टि नहीं हो पाई। धन्यवाद।');
    return say('Is this your order? Please say yes or wrong number.','क्या ये आपका ऑर्डर है? हाँ या गलत नंबर कहें।');
  }
  if(intent==='approve'&&s.phase==='confirm'&&input.readback===s.rev){
    record(s,'consent','Approved revision '+s.rev+' · '+(input.source==='voice'?'after playback':'on screen'));
    record(s,'submit','POST /reattempts · revision '+s.rev);
    const invoke=async op=>{try{return await tool(s,op)}catch{return {status:504}}};
    let result=await invoke('submit');
    if(result?.status===504){
      record(s,'timeout','504 · acknowledgement missing');
      record(s,'lookup','GET /reattempts/by-key · no second POST');
      result=await invoke('lookup');
      if(result?.status===404||result?.status===504){
        record(s,'incident','No verifiable receipt · reconcile before retry');
        return done('pending','I can’t verify that request yet. The date is still unconfirmed.','अभी अनुरोध की पुष्टि नहीं हुई है। तारीख पक्की नहीं है।');
      }
    }
    if(!checkReceipt(s,result)){
      record(s,'incident',result?.status===429?'429 · courier rate limit':'Receipt validation failed · check case, revision, date and ID');
      return review();
    }
    s.ref=result.ref;
    record(s,'receipt',s.ref+' · '+dates[s.day]);
    record(s,'claim',s.ref+' · request accepted');
    return done('accepted','The courier accepted your request for '+dates[s.day]+'. The delivery time isn’t guaranteed.','कूरियर ने '+hindi[s.day]+' का अनुरोध स्वीकार किया है। समय पक्का नहीं है।');
  }
  const read=prefix=>{
    s.phase='confirm';s.rev++;
    record(s,'proposal','Revision '+s.rev+' · '+dates[s.day]);
    say((prefix?'I can’t guarantee a time. ':'')+'Should I request another delivery on '+dates[s.day]+'?',
        (prefix?'समय पक्का नहीं है। ':'')+'क्या मैं '+hindi[s.day]+' की रिक्वेस्ट भेजूँ?');
  };
  if(intent==='mon'||intent==='tue'){s.miss=0;s.day=intent;return read(false)}
  if(++s.miss>=3)return review();
  if(intent==='time'&&s.day)return read(true);
  if(intent==='approve'&&s.day)return read(false);
  s.day='';s.phase='choose';
  say('Nothing submitted. Please choose Monday the 14th or Tuesday the 15th.','अनुरोध नहीं भेजा है। सोमवार चौदह या मंगलवार पंद्रह में से एक दिन चुनें।');
}
