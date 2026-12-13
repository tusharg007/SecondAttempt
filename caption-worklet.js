// Input zero is the caller. Input one is Mira's remote WebRTC audio.
// Keep both synchronized even while one side is silent.
class CaptionPCM extends AudioWorkletProcessor {
  constructor(){
    super();this.frame=new Int16Array(6400);this.pos=0;this.muted=false;
    this.port.onmessage=({data})=>{
      if(data==='flush'){this.flush();this.port.postMessage('flushed')}
      else {this.muted=data.muted;if(this.muted)for(let j=0;j<this.pos;j+=2)this.frame[j]=0}
    };
  }
  flush(){
    if(this.pos){
      const chunk=this.frame.slice(0,this.pos);
      this.port.postMessage(chunk.buffer,[chunk.buffer]);this.pos=0;
    }
  }
  process(inputs,outputs){
    const caller=inputs[0]?.[0],mira=inputs[1]?.[0];
    for(let i=0;i<outputs[0][0].length;i++){
      this.frame[this.pos++]=this.muted?0:Math.round(32767*Math.max(-1,Math.min(1,caller?.[i]||0)));
      this.frame[this.pos++]=Math.round(32767*Math.max(-1,Math.min(1,mira?.[i]||0)));
      if(this.pos===this.frame.length)this.flush();
    }
    return true; // Leave the output silent. The SDK handles playback.
  }
}
registerProcessor('mira-captions',CaptionPCM);
