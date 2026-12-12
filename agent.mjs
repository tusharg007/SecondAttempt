import {understand,interpret} from './language.mjs';
export {interpret};
// Synthetic demo clock. Changing the options also requires updating the classifier.
export const dates={mon:'Monday, 14 December',tue:'Tuesday, 15 December'};
export const faults=['lost','normal','unknown','invalid','limit'];
const hindi={mon:'सोमवार, चौदह दिसंबर',tue:'मंगलवार, पंद्रह दिसंबर'};
export const terminal=s=>['accepted','pending','review','closed'].includes(s.phase);
export function record(s,kind,text){
  s.events.push({seq:s.events.length+1,kind,text,rev:s.rev,day:s.day,ref:s.ref,at:Date.now()});
}
export function start({lang='en',fault='lost',id=crypto.randomUUID(),mode='local'}={}){
  const s={id,lang,fault,mode,memory:{lastTopic:'',previousDay:'',purposeCount:0},phase:'verify',rev:0,day:'',ref:'',version:0,events:[],miss:0,started:Date.now()};
  record(s,'agent',lang==='hi'?'नमस्ते, मैं मीरा हूँ, एक स्वचालित डिलीवरी सहायक। क्या ये आपका ऑर्डर है?':'Hi, I’m Mira, your automated delivery assistant. Did you place this order?');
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

const answers={
  purpose:['Those dates are for the courier to try delivering your parcel again. You can choose a day or leave it for now.','ये तारीखें आपका पार्सल दोबारा पहुँचाने के लिए हैं। अभी दिन चुनना ज़रूरी नहीं है।'],
  policy:['You can change your choice until you confirm it. I haven’t sent a request yet.','पुष्टि से पहले आप दिन बदल सकते हैं। अभी अनुरोध नहीं भेजा है।'],
  greet:['Hello! I’m here to help with a delivery.','नमस्ते! मैं डिलीवरी में मदद करने के लिए हूँ।'],
  help:['I can request a delivery date or flag a missed attempt for review.','मैं डिलीवरी का दिन चुनने या मामले की जाँच में मदद कर सकती हूँ।'],
  details:['I don’t have the item or order number. Please check your order history.','मेरे पास सामान या ऑर्डर नंबर की जानकारी नहीं है। कृपया अपने ऑर्डर देखें।'],
  miss:['I can’t promise another attempt. You can check the seller’s policy.','एक और कोशिश पक्की नहीं है। आप विक्रेता से पूछ सकते हैं।'],
  change:['No problem. Let’s pick a new date.','ठीक है, नया दिन चुन लेते हैं।'],
  neither:['Those are the only two dates I have. You can also ask for a person.','अभी ये दो ही दिन हैं। आप किसी इंसान से भी बात कर सकते हैं।'],
  wait:['Take your time. I haven’t submitted anything.','कोई जल्दी नहीं है। मैंने कुछ नहीं भेजा है।'],
  identity:['I’m Mira, an automated assistant. I help arrange another delivery.','मैं मीरा हूँ, एक ऑटोमेटेड सहायक। मैं दोबारा डिलीवरी का दिन तय करने में मदद करती हूँ।'],
  fee:['I can’t see any fee information. Please check with the seller.','मुझे चार्ज की जानकारी नहीं दिख रही। कृपया विक्रेता से पूछें।'],
  status:['The last attempt was unsuccessful. No new request has been sent.','पिछली डिलीवरी नहीं हो पाई। अभी नया अनुरोध नहीं भेजा है।'],
  why:['The courier didn’t provide a reason. If nobody came, I can flag that.','कूरियर ने वजह नहीं बताई है। अगर कोई नहीं आया था तो मैं जाँच के लिए दर्ज कर सकती हूँ।'],
  time:['I can’t guarantee a time. I can only request a day.','समय पक्का नहीं कर सकती। मैं सिर्फ़ दिन की रिक्वेस्ट भेज सकती हूँ।'],
  callback:['I can’t schedule calls here. You can end this call and try again later.','मैं कॉलबैक तय नहीं कर सकती। आप बाद में फिर कोशिश कर सकते हैं।'],
  options:['The choices are Monday the 14th and Tuesday the 15th.','सोमवार चौदह और मंगलवार पंद्रह दिसंबर उपलब्ध हैं।'],
  unavailable:['That date isn’t available.','वह दिन उपलब्ध नहीं है।'],
  rejected:['I’ll leave that date out.','ठीक है, वो दिन नहीं रखेंगे।'],
  ambiguous:['I heard two dates.','मुझे दो तारीखें सुनाई दीं।']
};
export async function turn(s,input,tool,model){
  if(terminal(s)||input.version!==s.version)throw Error('Stale turn');
  const pair=(en,h)=>s.lang==='hi'?h:en;
  const say=text=>record(s,'agent',text.trim());
  const done=(state,en,h)=>{s.phase=state;say(pair(en,h));record(s,'end','Session ended')};
  const review=reason=>{
    record(s,'review',reason+' · manual check required');
    const [en,h]=reason==='courier'
      ? ['I couldn’t verify the courier’s response. I’ve flagged it for review.','कूरियर का जवाब पक्का नहीं है। मैंने जाँच के लिए दर्ज किया है।']
      :reason==='buyer'
      ? ['I’ve marked this for a person to review. I haven’t requested another delivery.','मैंने मामला जाँच के लिए दर्ज कर दिया है। नई डिलीवरी की रिक्वेस्ट नहीं भेजी है।']
      : ['I don’t want to guess. I’ve left the case for review without sending a request.','मैंने अनुरोध नहीं भेजा है। सही जानकारी के लिए मामला जाँच में रखा है।'];
    return done('review',en,h);
  };
  s.version++;
  const text=input.text.trim();
  record(s,'buyer',text);
  let {intent,topic,choice,recipient}=understand(text,s);
  const memory=s.memory??={lastTopic:'',previousDay:'',purposeCount:0};
  let spoken='';
  if(s.phase!=='verify'&&!choice&&/^(why|why so|how come|what do you mean by that|kyun|क्यों)[?.! ]*$/i.test(text)){
    topic=intent=memory.lastTopic||'purpose';
  }
  if(model && s.phase!=='verify' && !['stop','wrong','review','decline'].includes(intent)){
    try{
      const r=await model(text,s,{intent,topic,choice});
      record(s,'model',r.intent+' · '+r.ms+' ms · '+r.variant);
      // A model may answer a side question or veto a write. Never let it select
      // an unsupported date, grant consent, or discard an explicit correction.
      if(intent==='approve'&&r.intent!=='approve')intent='unclear';
      if(!choice&&!topic&&intent==='unclear'){
        if(r.intent==='review')intent='review';
        else if(Object.hasOwn(answers,r.intent)||['memory','repeat'].includes(r.intent))intent=topic=r.intent;
      }
      if(r.fact)record(s,'knowledge',r.fact+' · '+(r.spoken?'generated answer':'verified wording'));
      if(r.spoken&&r.fact===topic&&!choice)spoken=r.spoken;
    }catch(e){
      record(s,'fallback','Model unavailable · '+(e.status||'offline')+' · switching to local interpretation');
      s.mode='local';
      if(intent==='approve')intent='unclear';
    }
  }
  record(s,'intent',intent+(topic&&topic!==intent?' + '+topic:''));
  if(['wrong','stop','decline'].includes(intent)){
    s.day='';
    return done('closed','Understood. I haven’t changed anything. Goodbye.','ठीक है। कोई बदलाव नहीं किया गया। धन्यवाद।');
  }
  if(intent==='review')return review('buyer');
  if(topic==='wait')record(s,'pause','Buyer requested a pause');
  if(s.version>=16||Date.now()-s.started>600000)return review('limit');
  if(topic==='hindi'||topic==='english')s.lang=topic==='hindi'?'hi':'en';
  const answer=key=>key&&key===topic&&spoken?spoken+' ':answers[key]?pair(...answers[key])+' ':'';
  const options=prefix=>say(prefix+pair('Would Monday the 14th or Tuesday the 15th of December work for you?','सोमवार चौदह दिसंबर या मंगलवार पंद्रह दिसंबर, कौन सा दिन ठीक रहेगा?'));
  const verifying=s.phase==='verify';
  if(verifying){
    if(!recipient){
      if(!topic&&++s.miss>=3)return done('closed','I couldn’t confirm who I’m speaking to. I’ll leave it here.','पुष्टि नहीं हो पाई। धन्यवाद।');
      const intro=topic==='purpose'?answer('help'):['identity','greet','details','help','wait'].includes(topic)?answer(topic):topic&&!['repeat','english','hindi'].includes(topic)?pair('Before I share details, I need to check. ','पहले पुष्टि करनी होगी। '):'';
      return say(intro+pair('Did you place this order?','क्या ये ऑर्डर आपने किया था?'));
    }
    s.phase='choose';s.miss=0;record(s,'lookup','2 eligible dates · Asia/Kolkata');
    if(!choice&&!topic){
      memory.lastTopic='purpose';
      return options(pair('Thanks. The courier couldn’t deliver your parcel. Let’s pick a day to try again. ','धन्यवाद। आपका पार्सल पहुँच नहीं पाया। दोबारा डिलीवरी के लिए एक दिन चुन लें। '));
    }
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
      return review("courier");
    }
    s.ref=result.ref;
    record(s,'receipt',s.ref+' · '+dates[s.day]);
    record(s,'claim',s.ref+' · request accepted');
    return done('accepted','The courier accepted your request for '+dates[s.day]+'. They haven’t confirmed a time.','कूरियर ने '+hindi[s.day]+' का अनुरोध स्वीकार किया है। समय पक्का नहीं है।');
  }

  const read=(prefix='')=>{
    s.phase='confirm';s.rev++;
    record(s,'proposal','Revision '+s.rev+' · '+dates[s.day]);
    say(prefix+pair('Shall I request '+dates[s.day]+'?', 'क्या मैं '+hindi[s.day]+' की रिक्वेस्ट भेजूँ?'));
  };
  if(choice==='mon'||choice==='tue'){
    const changed=s.day&&s.day!==choice;
    if(changed)memory.previousDay=s.day;
    memory.firstDay??=choice;
    memory.lastTopic=topic||'purpose';
    s.day=choice;s.miss=0;
    return read(answer(topic)||(changed?pair('Got it. ','ठीक है। '):''));
  }
  if(choice){
    if(s.day)memory.previousDay=s.day;
    memory.lastTopic='options';
    s.day='';s.phase='choose';
    if(choice==='unavailable'&&/\btoday\b|आज/i.test(text))return say(pair('The courier hasn’t offered a slot today. The earliest is Monday, December 14th. Would that work, or is Tuesday better?','आज का स्लॉट नहीं है। सोमवार चौदह दिसंबर या मंगलवार पंद्रह दिसंबर, कौन सा दिन ठीक रहेगा?'));
    if(choice==='neither')return say(answer(choice));
    return options(answer(choice));
  }
  if(topic){
    s.miss=0;memory.lastTopic=topic;
    if(topic==='memory'){
      const earlier=/previous|first|before|earlier|original|पहले/.test(text.toLowerCase());
      const earlierDay=/first|original/i.test(text)?memory.firstDay:memory.previousDay;
      const prior=earlier&&earlierDay?pair('Earlier you mentioned '+dates[earlierDay]+'. ','पहले आपने '+hindi[earlierDay]+' कहा था। '):'';
      if(!s.day)return say(prior+pair('You haven’t chosen a day yet.','अभी आपने कोई दिन नहीं चुना है।'));
      return read(prior+pair('Nothing has been sent yet. ','अभी अनुरोध नहीं भेजा है। '));
    }
    if(topic==='purpose'){
      memory.purposeCount++;
      const message=spoken|| (memory.purposeCount===1?answer('purpose'):pair('The parcel hasn’t reached you yet. I’m asking when you’ll be available to receive it.','पार्सल अभी आप तक नहीं पहुँचा है। मैं पूछ रही हूँ कि आप उसे किस दिन ले सकेंगे।'));
      if(s.day)return read(message.trim()+' ');
      return say(message);
    }
    if(!s.day&&['why','status','identity','fee','policy','details','miss','help','callback','wait'].includes(topic))return say(answer(topic));
    if(s.day)return read(answer(topic));
    return options(topic==='options'?'':answer(topic));
  }
  if(intent==='approve'&&s.day)return read(pair('Let me check the date first. ','पहले तारीख पक्की कर लें। '));
  if(++s.miss>=3)return review('unclear');
  if(s.day)return read(s.miss===1?pair('I didn’t catch a clear yes. ','पुष्टि साफ़ नहीं सुनाई दी। '):pair('You can also say “change the date” or “no”. ','आप दिन बदल सकते हैं या मना कर सकते हैं। '));
  if(s.miss===1)return options(pair('I still need the day. ','एक दिन चुन लें। '));
  return say(pair('Say “first” for Monday, “second” for Tuesday, or ask for a person.','सोमवार या मंगलवार बोलें। आप किसी इंसान से बात करने को भी कह सकते हैं।'));
}
