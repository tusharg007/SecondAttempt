import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
const read=f=>readFileSync(f,'utf8');
const script=read('agent.mjs').replace(/^export /gm,'')+'\n'+read('ui.mjs').replace(/^import .*?;\s*/,'').replace('const portable=false','const portable=true');
if(script.includes('</script>')||!script.includes('const portable=true'))throw Error('Unexpected script');
const html=read('index.html').replace('<script type="module" src="./ui.mjs"></script>',()=>'<script type="module">\n'+script+'\n</script>');
writeFileSync('SecondAttempt.html',html);

mkdirSync('docs',{recursive:true});
writeFileSync('docs/index.html',html);
