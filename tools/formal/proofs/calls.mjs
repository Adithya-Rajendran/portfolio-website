// All call and constructor expressions with a resolved TypeScript declaration.
import { resolveCalls } from '../lib/call-sites.mjs';
import { callTheory } from '../lib/call-certificate.mjs';

export function calls(source){
  source.callEvidence=resolveCalls(source);
  return callTheory(source.callEvidence);
}
