// Compare every pinned record to the website's own trusted Python loader on a full data checkout.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import fixture from '../lib/page-inputs.json' with {type:'json'};
import { Source, hash } from '../lib/source.mjs';
import { furnishedRooms, projectRooms } from '../lib/catalog.mjs';
import { defaultSite } from '../lib/layout.mjs';

const site=resolve(process.argv[2]??defaultSite);
const python=process.argv[3]??(process.platform==='win32'?'python':'python3');
const s=new Source(site);
const {api,digest,rooms}=furnishedRooms(s);
for(const [path,sha] of Object.entries(fixture.files))assert.equal(hash(s.read(path)),sha);
const data=JSON.parse(execFileSync(python,['-I','-B','-X','utf8',join(site,'tools','site_data.py')],{
  cwd:site,encoding:'utf8',windowsHide:true,maxBuffer:16<<20,timeout:60000,
}));
assert(!data.error,data.error);
assert.deepEqual(data,fixture.payload,'The loader output differs from the verifier input');
console.log('Full Python content records agree.',hash(JSON.stringify(data)));
const result=projectRooms(api,data);
assert.equal(result.digest,digest,'The website loader returned different room-facing fields');
console.log('Website content projection agrees.',{projects:data.projects.length,posts:data.posts.length,stops:rooms.experience.stations.length,digest});
