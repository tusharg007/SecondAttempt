import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
const read=f=>readFileSync(f,'utf8').replace(/\r\n/g,'\n');
const script=['language.mjs','agent.mjs','ui.mjs'].map(f=>read(f)
  .replace(/^import .*?;[ \t]*$/gm,'')
  .replace(/^export \{interpret\};$/gm,'')
  .replace(/^export /gm,'')
  .replace('const portable=false','const portable=true')).join('\n');
if(script.includes('</script>')||!script.includes('const portable=true')||/^import /m.test(script))throw Error('Unexpected script');
const html=read('index.html').replace('<script type="module" src="./ui.mjs"></script>',()=>'<script type="module">\n'+script+'\n</script>');
mkdirSync('docs',{recursive:true});
for(const path of ['SecondAttempt.html','docs/index.html'])writeFileSync(path,html);
