import {readFile,writeFile,rename} from 'node:fs/promises';
import {inspectSupplier} from '../src/extract.mjs';
const catalog=JSON.parse(await readFile('data/catalog.json','utf8'));
const id=process.argv[2];
if(!catalog.suppliers.some(s=>s.id===id)){
  console.error('Укажите ID поставщика: '+catalog.suppliers.map(s=>s.id).join(', '));process.exit(1);
}
const current=catalog.suppliers.find(s=>s.id===id);
const checked=await inspectSupplier(current);
// Review the proposed changes before using them in a new public snapshot.
const name='review-'+id+'.json';
await writeFile(name+'.tmp',JSON.stringify(checked,null,2)+'\n');
await rename(name+'.tmp',name);
console.log(name);

