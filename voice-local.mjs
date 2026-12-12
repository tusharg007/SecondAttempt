import {launch} from './server.mjs';
import {speechService,voiceSettings,optionalSetting} from './speech-service.mjs';
const file=process.argv[2];
const local=new URL('./.env',import.meta.url);
const speech=speechService({...voiceSettings(file),sarvamKey:()=>process.env.SARVAM_API_KEY||optionalSetting('SARVAM_API_KEY',local)});
const key=process.env.GROQ_API_KEY||optionalSetting('GROQ_API_KEY',file);
const app=await launch({port:4180,file:'mira-voice.sqlite',key,speech});
console.log('Mira voice desk • '+app.origin+' • Ctrl+C to stop.');
console.log('Deepgram ASR → '+(key?'Groq + delivery knowledge':'local rules')+' → '+(speech.hasSarvam?'Sarvam or Deepgram':'Deepgram English / browser Hindi'));
console.log('Use fictional details. Cloud speech and model use may be billed.');

