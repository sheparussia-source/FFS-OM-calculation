const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = file => fs.readFileSync(path.join(__dirname, '../js', file), 'utf8');
test('P1–P4 badges use all working zones independently of canvas clipping', () => {
  const src = read('canvas2d.js');
  const start = src.indexOf('if (S.perfOn)', src.indexOf('// Perforation fills'));
  const end = src.indexOf('\n    }',start);
  assert.ok(start > 0 && end > start);
  const FFS = {};
  vm.runInNewContext(read('geometry.js'), {window:{FFS}, FFS});
  const ctx2d = new Proxy({}, {get:()=>()=>{}});
  for (const split of [false,true]) {
    const S = {B:880,perfOn:true,perfAllowGusset:true,perfW:95,
      perfRollerId:split?'split95':'',perfAlign:'left',P:[-20,200,810,400]};
    const deferredBadges = [];
    vm.runInNewContext(src.slice(start,end)+'\n}', {FFS,S,g:{},ctx2d,oy:0,webH:80,
      rectX:(x,right)=>({x,w:right-x}),hitZones:[],deferredBadges});
    const red = FFS.EMBOSS_ERROR_INK.line;
    assert.equal(deferredBadges.length,4);
    for (const key of ['color','stroke'])
      assert.deepEqual(deferredBadges.map(b=>b[key]),[red,'#1d4ed8',red,'#1d4ed8']);
  }
});
