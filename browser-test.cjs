// Optional development test. Only connects to the loopback sandbox.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const origin=process.env.MIRA_TEST_ORIGIN||'http://127.0.0.1:4178';
 const browser=await chromium.launch({headless:true,...(process.env.PW_SHELL?{executablePath:process.env.PW_SHELL}:{})});
 try{
  const page=await browser.newPage({viewport:{width:1360,height:880}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  page.setDefaultTimeout(4000);
  const hit=name=>page.getByRole('button',{name,exact:true}).click();
  const check=t=>page.locator('#state').getByText(t,{exact:true}).waitFor();
  for(const path of ['/','/demo']){
    await page.goto(origin+path);
    await page.getByText('Yes, this is my order',{exact:true}).waitFor();
    if(path==='/demo')await page.screenshot({path:'desk.png',fullPage:true});
    await hit('Yes, this is my order');await hit('Monday');
    await hit('Haan, par Monday nahi. Tuesday ko bhejna.');
    await page.locator('#date').getByText('15 Dec').waitFor();
    await hit('What time?');
    await page.getByText(/I can’t guarantee a time/).waitFor();
    assert.equal(await page.locator('#posts').innerText(),'0');
    await hit('Yes, submit it');await check('Accepted');
    assert.equal(await page.locator('#posts').innerText(),'1');
    if(path==='/demo')await page.screenshot({path:'accepted.png',fullPage:true});
    await hit('Case report ↗');await page.locator('dialog pre').getByText(/acknowledgement missing/).waitFor();
    await hit('Close');await hit('↻ New case');await check('Ready');
    await page.selectOption('#fault','unknown');
    await page.getByText(/lookup finds no receipt/).waitFor();
    await page.selectOption('#lang','hi');await hit('जी हाँ');await hit('सोमवार');
    await hit('सोमवार नहीं मंगलवार');await page.locator('#date').getByText('15 Dec').waitFor();
    await hit('हाँ भेज दो');await check('Pending');
    await page.setViewportSize({width:390,height:844});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    await hit('Prompt results ↗');await page.getByText(/5\/5 correct/).waitFor();await hit('Close');
    await page.setViewportSize({width:1360,height:880});
    console.log(path,'English/Hinglish, Hindi, timeout, case report, mobile width passed');
  }
  assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(e=>{console.error(e.message);process.exitCode=1});

