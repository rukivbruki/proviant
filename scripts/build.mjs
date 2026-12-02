import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
const root=process.cwd();
const text=p=>fs.readFileSync(p,'utf8');
const git=(cwd,...args)=>execFileSync('git',['-C',cwd,...args],{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
const publicEntries=['public','src','scripts','tests','data','package.json','README.md','.gitignore'];
const files=(dir)=>fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>{
  const p=path.join(dir,e.name);return e.isDirectory()?files(p):e.isFile()?[p]:[];
});
const assets=Object.create(null);
const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.svg':'image/svg+xml'};
for(const p of files('public'))assets['/'+path.relative('public',p)]=[mime[path.extname(p)]||'text/plain',text(p)];
assets['/']=assets['/index.html'];
const stage=fs.mkdtempSync(path.join(os.tmpdir(),'proviant-release-'));
try{
  const repo=path.join(stage,'working'), bare=path.join(stage,'public.git');
  fs.mkdirSync(repo);
  for(const entry of publicEntries)fs.cpSync(entry,path.join(repo,entry),{recursive:true});
  git(repo,'init','--initial-branch=main','--quiet');
  git(repo,'config','user.name','Proviant');
  git(repo,'config','user.email','release@proviant.invalid');
  git(repo,'add','--all');
  git(repo,'-c','commit.gpgsign=false','commit','-qm','Public prototype and verified supplier catalog');
  execFileSync('git',['clone','--quiet','--bare','--no-local',repo,bare]);
  git(bare,'repack','-adq');
  git(bare,'update-server-info');
  // Serve only the standard read-only dumb HTTP transport files, never local Git config.
  const allowed=['HEAD','info/refs','objects/info/packs',...files(path.join(bare,'objects/pack')).map(p=>path.relative(bare,p)).filter(p=>/\.(pack|idx)$/.test(p))];
  for(const file of allowed){
    const binary=/\.(idx|pack)$/.test(file);
    assets['/source/proviant.git/'+file]=[binary?'application/octet-stream':'text/plain',fs.readFileSync(path.join(bare,file),binary?'base64':'utf8'),binary];
  }
  const zip=path.join(stage,'source.zip');
  git(repo,'archive','--format=zip','--prefix=proviant/','--output='+zip,'HEAD');
  assets['/source/proviant.zip']=['application/zip',fs.readFileSync(zip,'base64'),true];
  const tracked=git(repo,'ls-files').split('\n');
  for(const f of tracked)assets['/source/files/'+f]=['text/plain; charset=utf-8',text(path.join(repo,f))];
  const sha=git(repo,'rev-parse','--short','HEAD');
  const html=text('src/source-page.html').replace('<!--FILES-->',tracked.map(f=>'<li><a href="/source/files/'+f+'">'+f+'</a></li>').join('')).replace('COMMIT_ID',sha);
  for(const p of ['/source','/source/','/source/proviant.git','/source/proviant.git/']) assets[p]=['text/html; charset=utf-8',html];
}finally{fs.rmSync(stage,{recursive:true,force:true})}
const catalog=JSON.parse(text('data/catalog.json'));
if(fs.existsSync('data/qwen-briefs.json'))catalog.preparedBriefs=JSON.parse(text('data/qwen-briefs.json'));
const parts=[text('src/extract.mjs'),text('src/yandex-brief.mjs'),text('src/service.mjs'),'const handle=createService('+JSON.stringify(catalog)+','+JSON.stringify(assets)+',inspectSupplier,createYandexBrief());','export default {fetch: handle};'];
fs.mkdirSync('dist/server',{recursive:true});fs.writeFileSync('dist/server/index.js',parts.join('\n'));
console.log('Built '+catalog.suppliers.length+' supplier cards and a cloneable Git release.');

