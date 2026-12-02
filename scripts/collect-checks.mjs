import {createHash} from 'node:crypto';
import {readFile, writeFile, rename} from 'node:fs/promises';
import {inspectSupplier} from '../src/extract.mjs';

const raw = await readFile('data/catalog.json');
const {suppliers} = JSON.parse(raw);
const checkedAt = new Date().toISOString();
const byId = {};
for (const supplier of suppliers) {
  const checked = await inspectSupplier(supplier, fetch, checkedAt);
  byId[supplier.id] = checked.facts.map(fact => {
    if (fact.status === 'extracted') return {status:fact.status, value:fact.value, match:fact.match};
    return {status:fact.status};
  });
}
const report = {checkedAt, byId, catalogSha256:createHash('sha256').update(raw).digest('hex')};
const destination = 'data/source-checks.json';
await writeFile(destination+'.tmp', JSON.stringify(report,null,2)+'\n');
await rename(destination+'.tmp', destination);
