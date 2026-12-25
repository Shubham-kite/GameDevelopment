import test from 'node:test';
import assert from 'node:assert/strict';
import {createFieldTimers,REGROW_MS} from '../src/fields.mjs';

test('each harvested field regrows after two minutes',()=>{
  const fields=createFieldTimers(3), start=1000000;
  assert.equal(REGROW_MS,120000);
  assert.equal(fields.harvest(0,start),true);
  assert.equal(fields.harvest(1,start+30000),true);
  assert.equal(fields.harvest(0,start+1000),false);
  assert.equal(fields.ripe(0,start+REGROW_MS-1),false);
  assert.equal(fields.ripe(0,start+REGROW_MS),true);
  assert.equal(fields.ripe(1,start+REGROW_MS),false);
  assert.deepEqual(fields.status(start+REGROW_MS),{ready:2,next:start+30000+REGROW_MS});
  assert.equal(fields.harvest(0,start+REGROW_MS),true);
  assert.equal(fields.ripe(0,start+REGROW_MS+1),false);
});

test('reset makes every field ready',()=>{
  const fields=createFieldTimers(3);
  fields.harvest(2,1000);fields.reset();
  assert.deepEqual(fields.status(1000),{ready:3,next:null});
});
