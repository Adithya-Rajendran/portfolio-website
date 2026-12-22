// Source-to-graph connection for 22 route pages, both HTML modes and the station drawing register.
import { documents } from '../lib/page-schema.mjs';
import { pageGraph } from '../lib/page-model.mjs';
import { validatePages } from '../lib/page-certificate.mjs';

export const graphClaims=source=>pageGraph(documents(source).record);

export function pages(source){
  const {record}=documents(source);
  const t=pageGraph(record);
  source.pageEvidence=record;
  const inputs={...Object.fromEntries(source.files),...Object.fromEntries(source.programFiles)};
  t.facts=validatePages(record,inputs,p=>source.asset(p));
  return [t];
}
