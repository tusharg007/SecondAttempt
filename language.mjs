// Keep topic detection independent of date selection. A question can contain a correction.
export function normalize(value){
  return value.normalize('NFKC').toLowerCase().replace(/[’‘]/gu,"'")
    .replace(/[.,!।"“”?:;…-]+/gu,' ').replace(/\s+/g,' ').trim();
}
const monday=/\b(mon(day)?|somvaar|somvar|somwaar|somwar|fourteenth|fourteen|14(th)?)\b|सोमवार|मंडे|चौदह|१४/gu;
const tuesday=/\b(tue(s(day)?)?|mangal[wv]aa?r|fifteenth|fifteen|15(th)?)\b|मंगलवार|ट्यूज़डे|ट्यूजडे|पंद्रह|पन्द्रह|१५/gu;
const unavailable=/\b(tomorrow|today|tonight|kal|aaj|wednesday|thursday|friday|saturday|sunday|next week|next month|january|february|march|april|may \d|june|july|august|september|october|november)\b|(?:^| )कल(?: |$)|आज|अगले|बुधवार|गुरुवार|शुक्रवार|शनिवार|रविवार/;
const negative=/\b(not|no|nahi[n]?|can't|cannot|won't|don't|isn't|except|unavailable|doesn't|neither)\b|नहीं|मत /;
const dayName=x=>x==='@m'?'mon':'tue';
export function resolveDay(text,day){
  const t=normalize(text);
  const marked=t.replace(monday,'@m').replace(tuesday,'@t');
  const mentions=[...marked.matchAll(/@[mt]/g)];
  const unique=[...new Set(mentions.map(m=>m[0]))];
  if(/\b(neither|not available (on )?either|both days (are )?(bad|impossible)|neither day|neither works)\b|दोनों दिन नहीं/.test(t))return 'neither';
  if(unavailable.test(t)||/\b(?:[1-9]|1[0-3])(?:st|nd|rd|th)\b/.test(t)||/\b(?:1[6-9]|2[0-9]|3[01])(?:th|st|nd|rd)\b/.test(t)||/\b(1[6-9]|2[0-9]|3[01])(?:th|st|nd|rd)?\s*(?:december|dec|$)/.test(t))return 'unavailable';
  if(unique.length===2){
    if(/\b(or|either|between|and|neither)\b| या | और |दोनों|^@. @.$/.test(marked))return 'ambiguous';
    const [a,b]=unique;
    const middle=marked.slice(marked.indexOf(a)+2,marked.lastIndexOf(b)).trim();
    const tail=marked.slice(marked.lastIndexOf(b)+2);
    if(mentions.length>2||/\b(instead of|rather than|not|nahi|नहीं)$/.test(tail.trim()))return 'ambiguous';
    if(/^(instead of|rather than|not|ki jagah|के बदले)$/.test(middle)){
      if(/^(ki jagah|के बदले)$/.test(middle))return dayName(b);
      return dayName(a);
    }
    if(/(not|instead of|can't do|cannot do|rather than|don't want) @./.test(marked.split(b)[0])||
       /nahi|नहीं|actually|sorry|make it|change|switch|move|won't|doesn't|can't|not|instead|\bno\b|\bto\b|के बजाय|की जगह|बल्कि/.test(middle))return dayName(b);
    return 'ambiguous';
  }
  if(unique.length){
    if(/^(no|nahi|नहीं) @.$/.test(marked)&&(!day||day===dayName(unique[0])))return 'rejected';
    const trimmed=marked.replace(/^(?:(?:oh|sorry|actually|nah|no|nahi[n]?|नहीं|wait|na)\s+)+(?=(?:please |make it )?@)/,'');
    if(negative.test(trimmed)||/instead of @|rather than @|@. (is )?(bad|impossible)|@. (or|ya) /.test(trimmed))return 'rejected';
    return dayName(unique[0]);
  }
  if(/change (the |my |that )?(day|date)|reschedule|different day|another date|दिन बदल|तारीख बदल/.test(t))return 'change';
  if(negative.test(t))return /not available|doesn't work|can't (make|do)|cannot (make|do)|won't work|नहीं हो पाएगा/.test(t)?'rejected':'';
  if(/other (one|day|option|date)|switch (it|days)|दूसरा वाला|दूसरे दिन/.test(t)&&day)return day==='mon'?'tue':'mon';
  if(/^first$|first (one|option|day|date)|earl(ier|iest)|pehla|pehle wala|पहला|पहले वाला/.test(t))return 'mon';
  if(/^second$|second (one|option|day|date)|later (one|date|day|option)|latter|doosra|dusra|दूसरा|बाद वाला/.test(t))return 'tue';
  return '';
}

const affirm=/^(?:oh |well |okay |ok )?(?:yes|yep|yeah|yup|sure|absolutely|correct|of course|that's right|that's correct|haan|han|haa|haan ji|ji haan|हाँ|हां|जी हाँ|जी हां|हां जी|हाँ जी)(?: |$)/;
const consent=/^(?:(?:yes|yeah|yep|sure|ok|okay) )?(?:please )?(?:go ahead(?: and (?:send|submit|confirm) (?:it|the request))?|(?:submit|send|place|confirm|book|request|schedule)(?: it| this| that| the request| that request| the delivery| the reattempt| the delivery request)?|do it|that works(?: for me)?|sounds good)(?: please| thanks| thank you)?$|^(yes|yes please|yes thanks|yes please do that|yes please do|you can send it|please do that|yes go for it|yes that's fine|yes that works|yes thank you|yeah|yep|haan|han|ji haan|हाँ|हां|जी हाँ|जी हां|हाँ जी|हां जी|कर दो)$|^(?:haan |han |ji |haan ji )?(?:bhej|kar|confirm kar|request daal) (?:do|dijiye|dena)$|^(?:(?:हाँ|हां|जी|हाँ जी|हां जी) )?(?:रिक्वेस्ट |अनुरोध )?(?:भेज|डाल|कर|कन्फर्म कर) (?:दो|दीजिए|दें|देना)$/;
function verified(t){
  return /^(?:(?:yes|yes please|yeah|yep|yup|sure|correct|absolutely|of course|ji|haan|han|haa|ji haan|haan ji|हाँ|हां|जी|जी हाँ|जी हां|हाँ जी|हां जी)(?: |$))?(?:(?:it is|it's|that is|that's|this is|this is indeed|yes it is) (?:me|my order|mine|my parcel)|this is the recipient|speaking|i am the recipient|i ordered it|mera (hi )?(order )?hai|मेरा (ही )?(ऑर्डर )?है|ये मेरा (ही )?है)(?: |$)/.test(t) ||
    /^(yes|yeah|yes please|yes it is|yes i am|i am|i did|yeah i did|yeah i am|yes i did|yes speaking|that's me|that's mine|yes that's right|yes that is correct|yes it's me|yep|yup|that's right|correct|absolutely|haan|han|ji|ji haan|haan ji|हाँ|हां|जी|जी हाँ|जी हां|हाँ जी|हां जी)$/.test(t);
}

// TF-IDF retrieval for paraphrased questions. Never grants permission or selects a date.
const topics={
  identity:['who are you','what is this call about','why are you calling me','who is speaking','is this a bot','aap kaun ho','आप कौन बोल रहे हो'],
  options:['what are my options','which days are available','when can you redeliver','what dates can i choose','kaunse din available hain','कौन से दिन मिलेंगे'],
  status:['where is my package','current status of my parcel','where is my order','has it been submitted','when was the last attempt','mera parcel kahan hai','मेरा ऑर्डर कहाँ है'],
  fee:['is there an additional charge','do i have to pay extra','what is the price','is it free','does this cost anything','kya paise lagenge','चार्ज कितना लगेगा'],
  repeat:['can you repeat yourself','say it once more','sorry i missed that','i did not catch that','phir se boliye','दोबारा बताओ'],
  why:['why did delivery fail','what happened to my delivery','reason for the failed attempt','delivery kyu fail hui','डिलीवरी क्यों नहीं हुई'],
  time:['what time will they arrive','could you give me a time window','can you promise morning delivery','kitne baje ayega','कितने बजे आएगा']
};
function features(text){
  const out=new Set();
  for(const w of normalize(text).split(' ')){
    if(w.length<3||/^(the|and|are|you|can|could|for|this|that|please|have|was|what|when|how|why|hai|will)$/.test(w))continue;
    out.add(w);
    const padded='^'+w+'$';
    for(let i=0;i<padded.length-2;i++)out.add('#'+padded.slice(i,i+3));
  }
  return out;
}
const examplesByTopic=Object.entries(topics).flatMap(([topic,lines])=>lines.map(line=>[topic,features(line)]));
const counts=new Map();
for(const [,words] of examplesByTopic)for(const word of words)counts.set(word,(counts.get(word)||0)+1);
const weight=w=>Math.log(1+examplesByTopic.length/(1+(counts.get(w)||0)))**2;
function nearest(t){
  const input=features(t);
  let best='',score=.53;
  const sum=set=>[...set].reduce((a,w)=>a+weight(w),0);
  const size=sum(input);
  for(const [topic,words] of examplesByTopic){
    const common=[...words].filter(w=>input.has(w));
    if(common.length<3)continue;
    const similarity=sum(common)/Math.sqrt(sum(words)*size);
    if(similarity>score){best=topic;score=similarity}
  }
  return best;
}
function question(t){
  // A request to explain the offer is different from a question about a past failure.
  if(/^(?:and |but |sorry |wait )?(?:(?:work |works |that works |that is |what is (?:this|that) |what are (?:these|those) (?:days|dates) )?for what(?: reason| purpose| exactly)?|what for|what do you mean|why (?:are you asking|do you need (?:a |the )?(?:day|date))|what is this about|kis liye|kisliye|kis baat ke liye|kya matlab|किस लिए|किसलिए|क्या मतलब|किस बात के लिए)$/.test(t)||/what.*dates? (?:are )?for|purpose of (this|the) call|what.*work for|why are you asking/.test(t))return 'purpose';
  if(/which (?:day|date) did i|what (?:day|date) did i|what did i (pick|choose|select|say|ask for)|what (?:was|is) my (?:first |previous |last )?(?:choice|date|day)|remind me (?:of )?(?:the|my) (choice|day|date)|maine (kya|kaun)|मैंने कौन/.test(t))return 'memory';
  if(/how.*(change|correct).*(date|day)|can i (change|edit).*(day|date)|already (sent|booked|requested)|क्या.*बदल/.test(t))return 'policy';
  if(/^(?:hi|hello|hey|hii|good morning|good afternoon|नमस्ते|हैलो|hi how are you|how are you|can you hear me)$/.test(t))return 'greet';
  if(/which (order|package|parcel)|order (id|number)|what (item|order|parcel)|what did i order|seller|what is (in|inside)|कौन सा ऑर्डर|किसका ऑर्डर/.test(t))return 'details';
  if(/miss (it|this|the delivery) again|not (there|home)|another attempt after|how many attempts|फिर से नहीं/.test(t))return 'miss';
  if(/track (it|my|the)|tracking|out for delivery|order update|mera (order|parcel) kaha/.test(t))return 'status';
  if(/what (can you|should i|am i supposed to) do|how does (it|this) work|help me|क्या कर सकते/.test(t))return 'help';
  if(/hold on|wait a (minute|second)|give me a (minute|moment)|एक मिनट|रुको/.test(t))return 'wait';
  if(/who (are|is|am)|what is this|why (are you|did you) call|are you (real|a bot|human)|kaun (ho|bol)|कौन बोल|कौन हो/.test(t))return 'identity';
  if(/extra|charge|cost|price|\bfee\b|how much|pay |paise|free of|is (it|this) free|पैसे|चार्ज|खर्च/.test(t))return 'fee';
  if(/why .*(fail|miss|deliver)|what happened|reason for|क्यों|kyu/.test(t))return 'why';
  if(/what time|kitne|guarantee|only if|before|after|agar|how late|time slot|morning|evening|afternoon|night|\d\s*(am|pm)|by \d|\bif\b|कितने|बजे|शाम|सुबह|अगर/.test(t))return 'time';
  if(/what (day|dates|options)|which (day|date)|available dates|when can|कौन से दिन/.test(t))return 'options';
  if(/where is|where's|status|already (sent|requested|confirmed)|kahan|कहाँ/.test(t))return 'status';
  if(/repeat|say (that|it) again|didn't (hear|catch)|pardon|phir se|फिर से|दोबारा बत/.test(t))return 'repeat';
  if(/call (back|later)|call me (back|later)|busy right now|baad mein|बाद में कॉल|बाद में बात/.test(t))return 'callback';
  if(/speak (in )?hindi|hindi (please|mein|me|bolo)|हिंदी में|हिन्दी में/.test(t))return 'hindi';
  if(/speak (in )?english|english (please|mein|me|bolo)|अंग्रेजी में|इंग्लिश में/.test(t))return 'english';
  return nearest(t);
}
export function understand(raw,s){
  const t=normalize(raw).replace(/^(?:hi|hey|hello|नमस्ते|हैलो) (?=yes|yeah|i am|that's|ji|haan|हाँ|हां|जी)/,''), asking=/[?？]/.test(raw);
  const result={intent:'unclear',topic:'',choice:'',recipient:false};
  const choose=intent=>({...result,intent});
  if(/\b(wrong (person|number)|not (my|mine)|isn't (mine|my)|not the recipient|never ordered|didn't order|mera nahi)\b|गलत नंबर|मेरा नहीं|गलत नम्बर/.test(t))return choose('wrong');
  if(/\b(stop|goodbye|bye|hang up|end (this |the )?call|do not (call|ring)|don't (call|ring)|call band|remove my number)\b|कॉल बंद|फोन रख|फ़ोन रख|मत कॉल/.test(t))return choose('stop');
  if(/\b(nobody|no one|never came|didn't (come|visit|show)|no attempt|fake attempt|koi (nahi|nahin|aaya hi nahi)|aaya (hi )?nahi|supervisor|agent please|speak to (a )?(person|human|agent)|real person|human agent|someone else|change (my |the )?address|address change|cancel (my |the )?order)\b|^(human|agent)$|आया ही नहीं|कोई नहीं|कोई आया|नहीं आया|बात करवा|बात करा|इंसान|ऑर्डर रद्द/.test(t))return choose('review');
  // A final refusal can close the call. A question about a pending request cannot.
  if(!asking&&/^(?:(?:yes|no|okay|ok|ji|confirmed|i confirm|please) )*(?:no (?:new|more|further|other) requests?(?: (?:needed|please|thanks|thank you))?|nothing (?:else|more)(?: (?:thanks|needed))?|that'?s all(?: thanks)?|no redelivery|bas itna hi|aur kuch nahi[n]?|koi (?:nayi|nai) request nahi[n]?|बस इतना ही|और कुछ नहीं|(?:कोई )?नई रिक्वेस्ट नहीं(?: चाहिए)?|दोबारा डिलीवरी नहीं चाहिए)$/.test(t))return choose('decline');
  if(/^(no|no thanks|no thank you|not now|nahi|nahin|नहीं|मत भेजो)$|\b(don't (send|submit|book|want)|do not (send|book|submit)|cancel|hold off|leave it|never mind)\b|मत भेज|रहने दो/.test(t))return choose('decline');
  result.choice=resolveDay(t,s.day);
  result.topic=question(t);
  if(result.topic==='memory'||result.topic==='policy')result.choice='';
  const concrete=['mon','tue'].includes(result.choice);
  if(s.phase==='verify'){
    result.recipient=!asking&&(verified(t)||(affirm.test(t)&&concrete&&!/^(sure|okay) /.test(t)));
    if(!result.recipient)return choose(result.topic||'unclear');
    // "Yes, this is my order" resembles a tracking FAQ. Explicit identity wins.
    if(result.topic==='status'&&!/where|kahan|कहाँ|status|track|already|out for delivery/.test(t))result.topic='';
    if(!concrete)return choose('recipient');
  }
  if(result.choice&&!concrete)return choose('unclear');
  if(concrete){
    const named=t.replace(monday,'day').replace(tuesday,'day');
    if(!asking&&s.phase==='confirm'&&s.day===result.choice&&!result.topic&&/^(yes |haan |please )?(please )?(confirm|book|submit|request|send it on) day( please)?$/.test(named))return choose('approve');
    return choose(result.choice);
  }
  if(result.topic)return choose(result.topic);
  if(!asking&&consent.test(t))return choose('approve');
  return result;
}
export function interpret(text,phase){return understand(text,{phase,day:''}).intent}
