import test from 'node:test';
import assert from 'node:assert/strict';
import {hitFraction,sightFraction,clipCamera,chooseCamera} from '../src/camera.mjs';
const a={x:0,y:1.4,z:0},b={x:0,y:1.4,z:10};
const wall={x:0,z:5,hx:3,hz:.5,bottom:0,top:5};
test('walls clip the camera before the surface',()=>{
  assert.equal(hitFraction(a,b,wall),.45);
  assert.ok(clipCamera(a,b,[wall]).z<4.5);
  assert.deepEqual(clipCamera(a,b,[]),b);
});
test('rotated walls and overhead roofs use their actual volumes',()=>{
  const rotated={...wall,x:5,z:0,ux:0,uz:1};
  assert.equal(hitFraction(a,{x:10,y:1.4,z:0},rotated),.45);
  assert.equal(hitFraction(a,b,{...wall,bottom:3}),1);
});
test('camera can move around an obstruction',()=>{
  const p=chooseCamera(a,b,[wall]);
  assert.equal(sightFraction(a,p,[wall]),1);
  assert.ok(Math.hypot(p.x,p.z)>5);
});
