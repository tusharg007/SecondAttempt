import {launch} from './server.mjs';
import {speechService,voiceSettings} from './speech-service.mjs';
const speech=speechService(voiceSettings(process.argv[2]));
const app=await launch({port:4180,file:'mira-voice.sqlite',key:'',speech});
console.log('Mira voice mode • '+app.origin+' • Ctrl+C to stop.');
console.log('Voice mode uses Deepgram for spoken turns and English replies. Use fictional details.');

