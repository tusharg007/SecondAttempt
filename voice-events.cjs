// Local event-contract check. Never requests microphone or audio-device access.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const origin=process.env.MIRA_TEST_ORIGIN||'http://127.0.0.1:4178';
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
   await page.locator('#reset').click();
   await page.getByText('Yes, this is my order',{exact:true}).waitFor();
   await page.locator('#auto').click();
   const status=t=>page.locator('#status').getByText(t,{exact:true}).waitFor();
   const handsFree=async text=>{
     await finish();await status('Listening…');
     await page.evaluate(t=>window.sim.onresult({results:[Object.assign([{transcript:t}],{isFinal:false})]}),text);
     assert.equal(await page.locator('#status').textContent(),'Listening…');
     await page.evaluate(t=>window.sim.onresult({results:[Object.assign([{transcript:t}],{isFinal:true})]}),text);
     await status('Speaking…');
   };
   await handsFree("Yeah that's mine");
   await handsFree('Monday');
   await handsFree('Could it be Tuesday after lunch?');
   assert.equal(await page.locator('#date').textContent(),'15 Dec');
   assert.equal(await page.locator('#posts').textContent(),'0');
   await handsFree('yes');
   await finish();
   assert.equal(await page.locator('#state').textContent(),'Accepted');
   assert.equal(await page.locator('#auto').getAttribute('aria-pressed'),'false');
   await page.locator('#reset').click();
   await page.getByText('Yes, this is my order',{exact:true}).waitFor();
   await page.locator('#auto').click();await finish();await status('Listening…');
   await page.evaluate(()=>{window.beforeSilence=window.sim;window.sim.onerror({error:'no-speech'})});
   await page.waitForFunction(()=>window.sim!==window.beforeSilence);
   assert.equal(await page.locator('#auto').getAttribute('aria-pressed'),'true');
   await page.evaluate(()=>{window.beforeSilence=window.sim;window.sim.onend()});
   await page.waitForFunction(()=>window.sim!==window.beforeSilence);
   await page.evaluate(()=>window.sim.onresult({results:[[{transcript:'Yes this is my order'}]]}));
   await status('Speaking…');
   await page.evaluate(()=>window.sim.onresult({results:[Object.assign([{transcript:'Tuesday'}],{isFinal:false})]}));
   await status('Listening…');
   await page.evaluate(()=>window.sim.onresult({results:[[{transcript:'Tuesday'}]]}));
   await page.locator('#date').getByText('15 Dec').waitFor();
   assert.equal(await page.locator('#posts').innerText(),'0');
   await page.evaluate(()=>window.sim.onerror({error:'not-allowed'}));
   assert.equal(await page.locator('#auto').getAttribute('aria-pressed'),'false');
   assert.match(await page.locator('#note').innerText(),/denied/);
   console.log(path,'simulated speech events passed. Interrupted readback, stale completion, early yes blocked, current yes accepted.');
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e.message);process.exitCode=1})
