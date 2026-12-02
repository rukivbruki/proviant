import http from 'node:http';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {existsSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
if(!existsSync('dist/server/index.js'))execFileSync(process.execPath,['scripts/build.mjs'],{stdio:'inherit'});
const {default:worker}=await import(pathToFileURL(path.resolve('dist/server/index.js')));
const portIndex=process.argv.indexOf('--port');
const port=Number(process.env.PORT||(portIndex>=0?process.argv[portIndex+1]:null)||3000);
http.createServer(async(req,res)=>{
  try{
    const init = {method:req.method, headers:req.headers};
    if (!['GET','HEAD'].includes(req.method) && (Number(req.headers['content-length']) > 0 || req.headers['transfer-encoding'])) {
      init.body=req;
      init.duplex='half';
    }
    const request=new Request(new URL(req.url,'http://localhost'),init);
    const response=await worker.fetch(request, {
      YANDEX_API_KEY:process.env.YANDEX_API_KEY, YANDEX_FOLDER_ID:process.env.YANDEX_FOLDER_ID
    });
    res.writeHead(response.status,Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
  }catch{res.writeHead(500);res.end('Ошибка обработки запроса')}
}).listen(port,'0.0.0.0',()=>console.log('Провиант доступен на порту '+port));

