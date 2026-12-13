// Each consented Bolna run gets at most one upstream socket. Keep the key on localhost.
const url='wss://api.deepgram.com/v1/listen?'+new URLSearchParams({
  model:'nova-3',language:'multi',encoding:'linear16',sample_rate:'16000',channels:'2',
  multichannel:'true',interim_results:'true',endpointing:'350',punctuate:'true'
});
export function captionService(keyForCall,connect=(url,protocols)=>new WebSocket(url,protocols)){
  let blocked=false;
  const active=new Set();
  function open(run){
    const key=keyForCall();
    if(blocked||!key)throw Error('Captions unavailable');
    const socket=connect(url,['token',key]);
    let pending=[],updates=[],timer,finished=false,closing=false,complete;
    const closed=new Promise(resolve=>{complete=resolve});
    function stop(failed=false){
      if(finished)return;
      finished=true;clearTimeout(timer);active.delete(stop);pending=[];
      if(failed)blocked=true; // Failed handshakes may indicate bad credentials. Never reconnect.
      if(socket.readyState<2)socket.close();
      complete();
    }
    active.add(stop);
    const deadline=ms=>{clearTimeout(timer);timer=setTimeout(()=>stop(!closing),ms);timer.unref?.()};
    deadline(8000);
    socket.addEventListener('open',()=>{
      if(finished)return;
      for(const packet of pending)socket.send(packet);
      pending=[];
      if(closing)socket.send('{"type":"CloseStream"}');
    });
    socket.addEventListener('message',event=>{
      if(finished)return;
      try{
        const msg=JSON.parse(event.data);
        if(msg.type==='Error')return stop(true);
        if(msg.type!=='Results')return;
        const speaker=msg.channel_index?.[0],alt=msg.channel?.alternatives?.[0];
        if(![0,1].includes(speaker)||!alt||typeof alt.transcript!=='string')return;
        const start=alt.words?.[0]?.start??msg.start;
        if(!Number.isFinite(start))return;
        updates.push({speaker,start,text:alt.transcript.trim().slice(0,1500),final:!!msg.is_final});
        if(updates.length>100)stop(true);
      }catch{stop(true)}
    });
    socket.addEventListener('error',()=>stop(true));
    socket.addEventListener('close',()=>stop(!closing));
    run.feed=async(bytes,end)=>{
      if(finished||closing)throw Error('Stream closed');
      if(end){
        closing=true;
        if(socket.readyState===1)socket.send('{"type":"CloseStream"}');
        deadline(2200);await closed;
      }else{
        if(socket.readyState===0&&pending.length<32)pending.push(bytes);
        else if(socket.readyState===1&&socket.bufferedAmount<256000)socket.send(bytes);
        else{stop(true);throw Error('Stream unavailable')}
        if(socket.readyState===1)deadline(7000);
      }
      return updates.splice(0);
    };
  }
  return {
    available:()=>!blocked&&!!keyForCall(),
    close:()=>{for(const stop of active)stop()},
    async receive(req,run,send){
      const fail=status=>send({error:'Captions unavailable'},status);
      if(!run?.captions||blocked||Date.now()-run.created>210000||run.receiving)return fail(403);
      const seq=Number(req.headers['x-caption-seq']);
      if(seq!==run.seq||seq>1100||req.headers['content-type']!=='application/octet-stream')return fail(400);
      run.receiving=true;
      try{
        let size=0;const parts=[];
        for await(const part of req){size+=part.length;if(size>12800)return fail(413);parts.push(part)}
        if(size%4||run.bytes+size>16000*4*181)return fail(400);
        if(!size&&!run.feed)return fail(400);
        if(!run.feed)open(run);
        run.bytes+=size;run.seq++;
        const updates=await run.feed(Buffer.concat(parts),!size);
        return send({updates});
      }catch{return fail(503)}
      finally{run.receiving=false}
    }
  };
}
