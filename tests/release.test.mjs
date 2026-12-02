import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
const run = promisify(execFile);

test('public Git release clones over HTTP, passes git fsck and contains the source tree',async t=>{
  await run(process.execPath,['scripts/build.mjs']);
  const {default:worker}=await import(pathToFileURL(path.resolve('dist/server/index.js')));
  const server=http.createServer(async(req,res)=>{
    const response=await worker.fetch(new Request(new URL(req.url,'http://localhost'),{method:req.method}));
    res.writeHead(response.status,Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
  });
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'proviant-test-'));
  t.after(async()=>{server.closeAllConnections();await new Promise(r=>server.close(r));await fs.rm(dir,{recursive:true,force:true})});
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
  const origin='http://127.0.0.1:'+server.address().port;
  const localGit={env:{...process.env,NO_PROXY:'127.0.0.1',no_proxy:'127.0.0.1',GIT_TERMINAL_PROMPT:'0'}};
  await run('git',['clone','--quiet',origin+'/source/proviant.git',dir],localGit);
  await run('git',['-C',dir,'fsck','--full']);
  const {stdout}=await run('git',['-C',dir,'ls-files']);
  for(const name of stdout.trim().split('\n')){
    assert.ok(!name.startsWith('.openai/')&&!name.startsWith('dist/'));
    assert.deepEqual(await fs.readFile(path.join(dir,name)),await fs.readFile(name));
  }
  assert.equal((await fetch(origin+'/source/')).status,200);
  assert.equal((await fetch(origin+'/source/proviant.git/config')).status,404);
  assert.equal((await fetch(origin+'/api/catalog')).status,200);
  assert.equal((await fetch(origin+'/source/proviant.zip')).headers.get('Content-Type'),'application/zip');
});

