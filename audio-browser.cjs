const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const origin=process.env.MIRA_TEST_ORIGIN;
if(!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin))throw Error('Run via local-check.cjs');
function wave(){
  const wav=Buffer.alloc(44+16000*2*2);
  wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);
  wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(16000,24);wav.writeUInt32LE(32000,28);
  wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(wav.length-44,40);
  return wav;
}
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.PW_SHELL});
 try{
 const page=await browser.newPage();page.setDefaultTimeout(6500);
 const errors=[]; page.on('pageerror',e=>errors.push(e.message));
 let idx=0;
 await page.route('**/*',async r=>{
   const url=new URL(r.request().url());
   if(url.origin!==origin)return r.abort();
   if(url.pathname==='/config')return r.fulfill({json:{voice:true,model:false}});
   if(url.pathname==='/speak')return r.fulfill({body:wave(),contentType:'audio/wav'});
   if(url.pathname==='/hear'){
     if(r.request().postDataBuffer().length<24000)errors.push('clipped audio');
     return r.fulfill({json:{text:['Yes this is my order','Monday','Tuesday','yes'][idx++],confidence:.99}});
   }
   return r.continue();
 });
 await page.addInitScript(()=>{
   // The track is produced entirely in this test, with no physical device.
   Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:async()=>{
     const ctx=window.testContext=new AudioContext();
     const dest=ctx.createMediaStreamDestination();await ctx.resume();
     // Keep a live, silent channel like an actual microphone before speech starts.
     const silence=ctx.createConstantSource();silence.offset.value=0;silence.connect(dest);silence.start();
     window.mockStream=dest.stream;
     window.say=()=>{
       const osc=ctx.createOscillator();const gain=ctx.createGain();
       gain.gain.value=.08;osc.connect(gain).connect(dest);osc.start();osc.stop(ctx.currentTime+.28);
     };
     return dest.stream;
   }});
   const play=HTMLMediaElement.prototype.play;
   HTMLMediaElement.prototype.play=function(){window.output=this;return play.call(this)};
   window.stops=0;const stop=HTMLMediaElement.prototype.pause;
   HTMLMediaElement.prototype.pause=function(){window.stops++;return stop.call(this)};
 });
 await page.goto(origin);await page.locator('#auto').click();
 const status=t=>page.locator('#status').getByText(t,{exact:true}).waitFor();
 const say=async()=>{await page.evaluate(()=>window.say());await status('Listening…')};
 await status('Speaking…');await page.waitForFunction(()=>testContext.currentTime>.2 && window.output && !output.paused && output.currentTime>.18);await say();
 await page.locator('#state').getByText('Choosing').waitFor();
 await status('Speaking…');await page.waitForFunction(()=>testContext.currentTime>.2 && window.output && !output.paused && output.currentTime>.18);await say();
 await page.locator('#date').getByText('14 Dec').waitFor();
 await status('Speaking…');await page.waitForFunction(()=>testContext.currentTime>.2 && window.output && !output.paused && output.currentTime>.18);await say();
 await page.locator('#date').getByText('15 Dec').waitFor();
 assert.equal(await page.locator('#posts').innerText(),'0');
 await status('Listening…');await page.evaluate(()=>window.say());
 await page.locator('#state').getByText('Accepted').waitFor();
 assert.equal(await page.locator('#posts').innerText(),'1');
 assert.equal(await page.evaluate(()=>window.mockStream.getTracks()[0].readyState),'ended');
 assert((await page.evaluate(()=>window.stops))>=2);
 assert.deepEqual(errors,[]);assert.equal(idx,4);
 console.log('Real AudioWorklet on a synthetic stream: playback interrupted, date corrected, accepted once, mic released');
 } finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
