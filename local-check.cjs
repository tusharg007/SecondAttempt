// One in-memory instance. Never load an API key for UI tests.
const {spawn}=require('node:child_process');
(async()=>{
 const {launch}=await import('./server.mjs');
 const app=await launch({file:':memory:',key:''});
 try{
  for(const file of ['browser-test.cjs','voice-events.cjs']){
   const result=await new Promise((resolve,reject)=>spawn(process.execPath,[file],{stdio:'inherit',windowsHide:true}).on('error',reject).on('exit',resolve));
   if(result!==0)throw Error(file+' failed');
  }
 }finally{await app.close()}
})().catch(e=>{console.error(e.message);process.exitCode=1})
