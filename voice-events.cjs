// Local event-contract check. Never requests microphone or audio-device access.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const origin='http://127.0.0.1:4178';
 const browser=await chromium.launch({headless:true,executablePath:process.env.PW_SHELL});
 try{
  const page=await browser.newPage();
  await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  page.setDefaultTimeout(3500);
  await page.addInitScript(()=>{
   class FakeRecognizer{
    start(){window.sim=this}
    abort(){}
   }
   Object.defineProperty(window,'SpeechRecognition',{value:FakeRecognizer});
   Object.defineProperty(window,'speechSynthesis',{value:{speak(u){window.last=u},cancel(){},getVoices(){return []}}});
   Object.defineProperty(window,'SpeechSynthesisUtterance',{value:class FakeSpeech{constructor(text){this.text=text}}});
  });
  for(const path of ['/','/demo']){
   await page.goto(origin+path);
   const speak=async text=>{
    await page.locator('#mic').click();
    await page.evaluate(t=>window.sim.onresult({results:[[{transcript:t}]]}),text);
    await page.locator('#status').getByText('Speaking…').waitFor();
   };
   const finish=()=>page.evaluate(()=>window.last.onend());
   await speak('yes');await finish();await speak('Monday');
   await page.evaluate(()=>window.old=window.last);
   await speak('Tuesday');
   await page.evaluate(()=>window.old.onend());
   await speak('yes');
   assert.equal(await page.locator('#posts').textContent(),'0');
   await finish();await speak('yes');
   assert.equal(await page.locator('#posts').textContent(),'1');
   assert.equal(await page.locator('#date').textContent(),'15 Dec');
   assert.equal(await page.locator('#state').textContent(),'Accepted');
   await finish();assert(await page.locator('#mic').isDisabled());
   console.log(path,'simulated speech events passed. Interrupted readback, stale completion, early yes blocked, current yes accepted.');
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e.message);process.exitCode=1})
