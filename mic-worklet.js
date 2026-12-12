// The AudioContext runs at 16 kHz. Send only complete speech segments to the UI.
class MiraInput extends AudioWorkletProcessor {
  constructor(){
    super();
    this.frame=new Int16Array(320);
    this.offset=0;
    this.floor=.002;
    this.enabled=false;
    this.reset();
    this.port.onmessage=({data})=>{
      if(this.enabled!==data.enabled || data.reset)this.reset();
      this.enabled=data.enabled;
      this.playing=data.playing;
    };
  }
  reset(){
    this.offset=0;this.pending=[];this.active=false;this.rise=0;this.silence=0;
  }
  frameReady(){
    const block=this.frame;
    this.frame=new Int16Array(320);
    let energy=0;
    for(const value of block)energy+=(value/32768)**2;
    const rms=Math.sqrt(energy/block.length);
    const start=Math.max(.006,this.floor*3.1)*(this.playing?1.65:1);
    this.pending.push(block);
    if(!this.active){
      // Keep 300 ms of pre-roll to retain initial consonants and short answers.
      if(this.pending.length>15)this.pending.shift();
      if(!this.playing&&rms<start)this.floor=Math.max(.001,Math.min(.015,.96*this.floor+.04*rms));
      if(this.rise===0)this.overlap=this.playing;
      this.rise=rms>=start?this.rise+1:Math.max(0,this.rise-2);
      if(this.rise<(this.playing?6:3))return;
      this.active=true;
      this.port.postMessage({type:'start',overlap:this.overlap});
    }
    this.silence=rms<Math.max(.0035,this.floor*1.7)?this.silence+1:0;
    if(this.pending.length>=700){
      this.reset();this.port.postMessage({type:'long'});return;
    }
    // Preserve pauses in "yes ... but Tuesday". Never submit a truncated turn.
    if(this.silence<38)return;
    const pcm=new Int16Array(this.pending.length*block.length);
    this.pending.forEach((v,i)=>pcm.set(v,i*block.length));
    this.reset();this.enabled=false;
    this.port.postMessage({type:'turn',pcm},[pcm.buffer]);
  }
  process(inputs){
    const data=inputs[0]?.[0];
    if(data?.length&&!this.started){this.started=true;this.port.postMessage({type:'ready'})}
    if(this.enabled&&data)for(const sample of data){
      this.frame[this.offset++]=Math.round(Math.min(1,Math.max(-1,sample))*32767);
      if(this.offset===320){this.offset=0;this.frameReady()}
    }
    return true;
  }
}
registerProcessor('mira-input',MiraInput);
