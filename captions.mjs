// Keep the interim hypothesis for each speaker separate from committed speech.
export class CaptionLines {
  final=[];partial=new Map();
  add({speaker,text,start,final}){
    this.partial.delete(speaker);
    if(!text)return;
    const line={speaker,text,start,final};
    if(!final)this.partial.set(speaker,line);
    else if(!this.final.some(l=>l.start===start&&l.speaker===speaker&&l.text===text))this.final.push(line);
  }
  rows(){return [...this.final,...this.partial.values()].sort((a,b)=>a.start-b.start)}
}

export function liveCaptions(audio,display,notice){
  const lines=new CaptionLines();
  let ctx,node,stream,caller,remote,run,muted=false,ended=false,failed=false,seq=0,queued=0;
  let chain=Promise.resolve();
  function release(){
    stream?.getTracks().forEach(track=>track.stop());
    audio.removeEventListener('playing',attach);
    caller?.disconnect();remote?.disconnect();node?.disconnect();
    if(ctx&&ctx.state!=='closed')ctx.close().catch(()=>{});
  }
  function fail(){
    if(failed)return;
    failed=true;release();
    notice('Live captions stopped. The call and Bolna transcript are independent.');
  }
  function push(buffer){
    if(failed||!run)return;
    if(++queued>20)return fail();
    chain=chain.then(async()=>{
      if(failed)return;
      const r=await fetch('/captions',{method:'POST',headers:{'X-Mira-Lab':'1','X-Caption-Run':run,
        'X-Caption-Seq':String(seq++),'Content-Type':'application/octet-stream'},body:buffer,signal:AbortSignal.timeout(4500)});
      if(!r.ok)throw Error('Caption service failed');
      const {updates}=await r.json();
      if(updates.length){
        for(const update of updates)lines.add(update);
        display(lines.rows());
      }
      queued--;
    }).catch(fail);
    return chain;
  }
  function attach(){
    if(!node||remote||failed||ended||!audio.srcObject?.getAudioTracks().length)return;
    try{
      remote=ctx.createMediaStreamSource(audio.srcObject);
      remote.connect(node,0,1);
      notice('Live · Deepgram captions may differ from Bolna’s transcript.');
    }catch{fail()}
  }
  function mute(value){
    muted=value;
    stream?.getAudioTracks().forEach(track=>track.enabled=!muted);
    node?.port.postMessage({muted});
  }
  async function begin(){
    if(ended||failed)return;
    try{
      stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:true}});
      if(ended||failed)return release();
      mute(muted);
      await ctx.audioWorklet.addModule('/caption-worklet.js');
      if(ended||failed)return;
      if(ctx.sampleRate!==16000)throw Error('Caption sample rate unsupported');
      node=new AudioWorkletNode(ctx,'mira-captions',{numberOfInputs:2,numberOfOutputs:1,outputChannelCount:[1],channelCount:1,channelCountMode:'explicit'});
      node.onprocessorerror=fail;
      node.port.onmessage=({data})=>{if(!ended&&!failed&&run)push(data)};
      caller=ctx.createMediaStreamSource(stream);caller.connect(node,0,0);node.connect(ctx.destination);
      mute(muted);audio.addEventListener('playing',attach);attach();
    }catch{fail()}
  }
  try{
    ctx=new AudioContext({sampleRate:16000});
    ctx.resume().catch(fail);
  }catch{fail()}
  return {begin,mute,start(id){run=id;attach()},async stop(){
    if(ended)return;
    ended=true;
    if(node&&run&&!failed){
      // Stop both sources immediately, then drain the last partial PCM frame.
      caller?.disconnect();remote?.disconnect();
      stream?.getTracks().forEach(track=>track.stop());
      await new Promise(resolve=>{
        const timer=setTimeout(resolve,100);
        node.port.onmessage=({data})=>{if(data==='flushed'){clearTimeout(timer);resolve()}else push(data)};
        node.port.postMessage('flush');
      });
      node.port.onmessage=null;
    }
    release();
    if(!failed&&queued+seq>0)await push(new ArrayBuffer(0));
    if(!failed)notice(lines.rows().length?'Deepgram captions · call ended':'No live captions received. See the Bolna transcript below.');
  }};
}
