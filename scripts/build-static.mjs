import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';

const read = name => fs.readFileSync(name,'utf8');
const catalog = JSON.parse(read('data/catalog.json'));
const briefs = fs.existsSync('data/qwen-briefs.json') ? JSON.parse(read('data/qwen-briefs.json')) : {};
const prepared = Object.fromEntries(Object.entries(briefs).map(([id,{asOf,questions}])=>[id,{asOf,questions}]));
const checks = JSON.parse(read('data/source-checks.json'));
const digest = createHash('sha256').update(read('data/catalog.json')).digest('hex');
if (digest !== checks.catalogSha256) throw Error('Обновите отчёт командой node scripts/collect-checks.mjs');
const output = 'site';
fs.mkdirSync(output,{recursive:true});
for(const file of fs.readdirSync('public')){
  if(file==='clone.mjs')continue;
  const destination=path.join(output,file.replace(/\.mjs$/,'.js'));
  let source=read(path.join('public',file));
  if(file==='index.html'){
    source=source.replace('<head>','<head><meta name="proviant-static" content="1">')
      .replaceAll('href="/source/"','href="https://sourcecraft.dev/balticbridge-lg/proviant"')
      .replaceAll('href="/"','href="./"').replaceAll('href="/','href="./').replaceAll('src="/','src="./');
  }
  if(file.endsWith('.mjs')||file.endsWith('.html'))source=source.replaceAll('.mjs','.js');
  fs.writeFileSync(destination,source);
}
fs.copyFileSync('src/extract.mjs',path.join(output,'extract.js'));
fs.writeFileSync(path.join(output,'catalog.json'),JSON.stringify({...catalog,preparedBriefs:prepared,sourceChecks:checks,aiBriefAvailable:false}));
fs.mkdirSync('.sourcecraft',{recursive:true});
fs.writeFileSync('.sourcecraft/sites.yaml','site:\n  root: site\n  ref: main\n');
