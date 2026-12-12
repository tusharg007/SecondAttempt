// Fictional delivery policy. Static facts are separate from live case state.
export const knowledge=Object.freeze({
  purpose:'The parcel did not reach the buyer. The dates are possible days for a courier to try delivering it again. The buyer may decline.',
  why:'The previous delivery did not succeed. No cause was recorded. Never blame the buyer.',
  options:'The only options are Monday 14 December and Tuesday 15 December in India. Today is unavailable. Do not invent a reason.',
  status:'The last delivery failed. No new request has been submitted during this conversation.',
  policy:'A choice can be changed before confirmation. Only explicit approval of the latest complete date authorizes a request. No cancellation or address change by voice.',
  time:'The courier accepts requests by day only. There is no time window or guaranteed time.',
  fee:'No charge or fee information is available. Ask the seller about fees. Do not say free or quote a price.',
  details:'No item name, tracking ID, seller, address, payment or order number is available. Check order history.',
  identity:'Mira is an automated delivery assistant. She can request a second delivery attempt or flag a disputed attempt for review.',
  miss:'No further attempt is guaranteed. The seller can explain their policy.',
  callback:'Mira cannot arrange a callback. The buyer can end the call.',
  memory:'Only the supplied case state describes the proposed day and previous choice. No booking exists.'
});
export function contextFor(text,s,hint){
  const history=s.events.filter(e=>e.kind==='buyer'||e.kind==='agent').slice(0,-1).slice(-8)
    .map(e=>[e.kind,e.text.slice(0,240)]);
  const selected=new Set(['purpose','options','policy',hint.topic,s.memory?.lastTopic]);
  if(!hint.topic||hint.intent==='unclear')Object.keys(knowledge).forEach(k=>selected.add(k));
  return {
    language:s.lang==='hi'?'Hindi in Devanagari':'Indian English',
    phase:s.phase,desired_day:s.day||null,previous_day:s.memory?.previousDay||null,
    purpose_questions:s.memory?.purposeCount||0,last_topic:s.memory?.lastTopic||null,revision:s.rev,request_sent:false,
    facts:Object.fromEntries(Object.entries(knowledge).filter(([k])=>selected.has(k))),
    recent:history,local_hint:hint,caller:text
  };
}
