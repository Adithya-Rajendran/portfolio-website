// Conditional access safety in the application, including individual source guards and optional calls.
import assert from 'node:assert/strict';
import { lexicalProgram } from './isolation.mjs';
import { receiverInventory, requiredRule } from '../lib/receivers.mjs';
import { receiverTheory } from '../lib/receiver-model.mjs';

export const protectedUses=[
  ['src/engine/station.ts',62,'use',128,true],
  ['src/content/navigation.ts',12,'open',11],
  ['src/content/navigation.ts',22,'querySelectorAll',55],
  ['src/engine/room/index.ts',57,'throwIfAborted',96],
  ['src/engine/governor.ts',27,'getItem',1],
];

export const preserveGuard=index=>source=>{
  const [path,line,field,ordinal,chain]=protectedUses[index];
  const {files,checker}=lexicalProgram(source);
  const rule=requiredRule(files.get(path),checker,line,field,chain);
  return receiverTheory([rule],[ordinal]);
};

export function receivers(source){
  source.receiverEvidence=receiverInventory(source);
  const {files,checker}=lexicalProgram(source);
  for(const [path,line,field,ordinal,chain] of protectedUses){
    const rule=requiredRule(files.get(path),checker,line,field,chain);
    assert.deepEqual(rule,source.receiverEvidence.rules[ordinal],'Changed receiver guard at '+path+' L'+line);
  }
  return receiverTheory(source.receiverEvidence.rules);
}
