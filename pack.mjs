import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {prompt} from './bolna-local.mjs';
const read=f=>readFileSync(f,'utf8').replace(/\r\n/g,'\n');
const script=['language.mjs','agent.mjs','ui.mjs'].map(f=>read(f)
  .replace(/^import .*?;[ \t]*$/gm,'')
  .replace(/^export \{interpret\};$/gm,'')
  .replace(/^export /gm,'')
  .replace('const portable=false','const portable=true')).join('\n');
if(script.includes('</script>')||!script.includes('const portable=true')||/^import /m.test(script))throw Error('Unexpected script');
const html=read('index.html').replace('<script type="module" src="./ui.mjs"></script>',()=>'<script type="module">\n'+script+'\n</script>');
mkdirSync('docs',{recursive:true});
for(const path of ['SecondAttempt.html','docs/desk.html'])writeFileSync(path,html);

const hosted=read('hosted.mjs').trim();
if(/<\/script/i.test(hosted))throw Error('Unexpected closing script tag');
const hash=createHash('sha256').update(hosted).digest('base64');
const escapeHtml=text=>text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const entry=read('hosted.html').replace('__HASH__',hash)
  .replace('__MIRA__',()=>escapeHtml(prompt))
  .replace('__HANGUP__',()=>escapeHtml(read('hangup.txt').trim()))
  .replace('__SCRIPT__',()=>hosted);
writeFileSync('docs/index.html',entry);
