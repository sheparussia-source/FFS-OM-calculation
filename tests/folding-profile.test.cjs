const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
global.window = {};
require('../js/presets.js');
require('../js/geometry.js');
const F = window.FFS;
const EPS = 1e-6;
const order = values => F.sanitizeState({ ...F.cloneDefaultState(), ...values });
const cases = [
  ['REF-001', { A:630,B:870,B1:250,B2:130,B3:183,T1:8,T2:32,t1InB3:false,autoB:false,autoB4:true,S1:true,S2:false,S3:true,S3off:70 }],
  ...[880,940,1020,1030,1500].map(B => ['B'+B,{B,autoB:false,autoB4:true}]),
  ['small-gusset',{B1:210,B2:10,B3:120,B4:100,autoB:true,autoB4:false}],
  ['folded-inner-edge',{B1:210,B2:65,B3:170,B4:200,T2:32,autoB:true,autoB4:false}],
  ['wide-inner-flap',{B1:200,B2:100,B3:140,B4:410,T2:45,autoB:true,autoB4:false}],
  ['manual-tail',{B1:200,B2:100,B3:140,B4:410,T2:45,B:1500,autoB:false,autoB4:false}],
  ['fractional',{B1:250.25,B2:130.125,B3:183.2,T1:8.1,T2:32.3,B:870,autoB:false,autoB4:true}],
  ['included-lip',{B1:250,B2:130,B3:191,T1:8,T2:32,t1InB3:true,B:870,autoB:false,autoB4:true}]
];
function cuts(s,g,end) {
  const values=[0,g.s2,g.s2+s.B2/2,g.s4,g.s5,g.s5+s.B2/2,g.s7,g.s8,end,Math.max(0,g.s2-10)];
  if(g.b4Eff>s.B1) for(let x=g.s7+s.B1;x<end;x+=s.B1) values.push(x);
  return [...new Set(values.filter(x=>x>=0&&x<=end))].sort((a,b)=>a-b);
}
function point(x,f,s,g,physical) {
  const p=F.evalProfile(x,f,s,g);
  assert.ok(Number.isFinite(p.x)&&Number.isFinite(p.z)&&Number.isFinite(p.pictureZ));
  return {x:p.x,z:p.z-(physical?p.pictureZ:0)};
}
function length(xs,f,s,g,physical) {
  let total=0,maxLocal=0;
  for(let i=1;i<xs.length;i++){
    const a=point(xs[i-1],f,s,g,physical),b=point(xs[i],f,s,g,physical);
    const d=Math.hypot(a.x-b.x,a.z-b.z);
    total+=d;maxLocal=Math.max(maxLocal,Math.abs(d-(xs[i]-xs[i-1])));
  }
  return {total,maxLocal};
}
function runCase(name,raw) {
  const s=order(raw),g=F.getGeom(s),span=F.filmSpan(s,g);
  const exact=cuts(s,g,g.sumB), mesh=[...new Set(F.getProfilePanels(s).flat())].sort((a,b)=>a-b);
  const missing=cuts(s,g,span).filter(x=>!mesh.some(y=>Math.abs(x-y)<EPS));
  const stats={name,B:s.B,sumB:g.sumB,span,missingMeshVertices:missing,physicalMaxError:0,physicalMaxLocal:0,visualMaxError:0,visualMaxLocal:0,meshPhysicalMaxError:0,meshVisualMaxError:0,mirrorMaxError:0};
  for(let i=0;i<=200;i++){
    const f=i/200;
    const a=length(exact,f,s,g,true),b=length(exact,f,s,g,false);
    const c=length(mesh,f,s,g,true),d=length(mesh,f,s,g,false);
    stats.physicalMaxError=Math.max(stats.physicalMaxError,Math.abs(a.total-g.sumB));
    stats.physicalMaxLocal=Math.max(stats.physicalMaxLocal,a.maxLocal);
    stats.visualMaxError=Math.max(stats.visualMaxError,Math.abs(b.total-g.sumB));
    stats.visualMaxLocal=Math.max(stats.visualMaxLocal,b.maxLocal);
    stats.meshPhysicalMaxError=Math.max(stats.meshPhysicalMaxError,Math.abs(c.total-span));
    stats.meshVisualMaxError=Math.max(stats.meshVisualMaxError,Math.abs(d.total-span));
    const mirror={...s,mirror2d:!s.mirror2d};
    for(const x of exact){
      const p=point(x,f,s,g,false),q=point(x,f,mirror,g,false);
      stats.mirrorMaxError=Math.max(stats.mirrorMaxError,Math.abs(p.x+q.x),Math.abs(p.z-q.z));
    }
    const face=length([g.s4,g.s5],f,s,g,true);
    const left=length([g.s2,g.s2+s.B2/2,g.s4],f,s,g,true);
    const right=length([g.s5,g.s5+s.B2/2,g.s7],f,s,g,true);
    assert.ok(Math.abs(face.total-s.B1)<EPS,name+' face');
    assert.ok(Math.abs(left.total-s.B2)<EPS,name+' left gusset');
    assert.ok(Math.abs(right.total-s.B2)<EPS,name+' right gusset');
  }
  return stats;
}
test('folding: exact calculation profile conserves material; face, gussets and mirror agree',()=>{
  const results=cases.map(([name,raw])=>runCase(name,raw));
  console.log('FOLDING_AUDIT '+JSON.stringify(results));
  for(const s of results){
    assert.ok(s.physicalMaxError<EPS,JSON.stringify(s));
    assert.ok(s.physicalMaxLocal<EPS,JSON.stringify(s));
    assert.ok(s.mirrorMaxError<EPS,JSON.stringify(s));
  }
});
test('folding: material coordinate UV mapping contract (source inspection, not WebGL)',()=>{
  const source=fs.readFileSync(path.join(__dirname,'../js/scene3d.js'),'utf8');
  assert.match(source,/uvs\.push\(p\.s\s*\/\s*filmB,\s*v\)/);
  assert.match(source,/artW\s*=\s*TW\s*\*\s*\(S\.B\s*\/\s*filmB\)/);
  for(const [,raw] of cases){
    const s=order(raw),g=F.getGeom(s),span=F.filmSpan(s,g);
    for(const x of F.getProfilePanels(s).flat()){
      assert.ok(x/span>=0&&x/span<=1+EPS);
      assert.ok(Math.abs(x/span*span-x)<EPS);
    }
  }
});

test('3D-003: all rendered fold vertices exist and material length is retained',()=>{
  const results=cases.map(([name,raw])=>runCase(name,raw));
  const tail=results.find(x=>x.name==='manual-tail');
  console.log('FOLDING_FIXED '+JSON.stringify(tail));
  for(const s of results){
    assert.deepEqual(s.missingMeshVertices,[],JSON.stringify(s));
    assert.ok(s.meshPhysicalMaxError<EPS,JSON.stringify(s));
  }
});
test('folding mesh: 10,000 seeded configurations, seven folding positions',()=>{
  let seed=20261208;
  const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  const pick=(a,b)=>a+Math.floor(rand()*(b-a+1));
  let maxError=0,maxLocal=0,maxVisual=0,tailCases=0,wideCases=0,positions=0;
  const failures=[];
  for(let i=0;i<10000;i++){
    const mode=i%3;
    const s=order({B:pick(200,3000),B1:pick(80,1500),B2:pick(10,600),B3:pick(10,1200),B4:pick(0,1200),T1:pick(0,150),T2:pick(0,150),t1InB3:i%2===0,autoB:mode===0,autoB4:mode===1,mirror2d:i%2===1});
    const g=F.getGeom(s),span=F.filmSpan(s,g);
    if(span>g.sumB+EPS)tailCases++;
    if(g.b4Eff>s.B1)wideCases++;
    const mesh=[...new Set(F.getProfilePanels(s).flat())].sort((a,b)=>a-b);
    const missing=cuts(s,g,span).filter(x=>!mesh.some(y=>Math.abs(x-y)<EPS));
    if(missing.length&&failures.length<10)failures.push({i,kind:'missing',missing,s});
    for(const f of [0,.16,.24,.36,.43,.5,1]){
      const a=length(mesh,f,s,g,true),b=length(mesh,f,s,g,false);
      const err=Math.abs(a.total-span);positions++;
      maxError=Math.max(maxError,err);maxLocal=Math.max(maxLocal,a.maxLocal);maxVisual=Math.max(maxVisual,Math.abs(b.total-span));
      if((err>=EPS||a.maxLocal>=EPS)&&failures.length<10)failures.push({i,f,kind:'length',err,local:a.maxLocal,s});
    }
  }
  console.log('FOLDING_STRESS '+JSON.stringify({seed:20261208,configurations:10000,positions,tailCases,wideCases,maxError,maxLocal,maxVisual,failures}));
  assert.deepEqual(failures,[]);
  assert.ok(maxError<EPS&&maxLocal<EPS);
});

test('compact display is separate, keeps material coordinates and reduces final depth',()=>{
  for(const [name,raw] of cases){
    const s=order(raw),g=F.getGeom(s),before=JSON.stringify(s),geomBefore=JSON.stringify(g);
    const warning=F.profileCrossingWarning(s,g);
    const xs=cuts(s,g,F.filmSpan(s,g));
    for(let i=0;i<=200;i++){
      const fold=i/200;
      let total=0,prev=null;
      for(const x of xs){
        const p=F.evalProfile(x,fold,s,g);
        assert.deepEqual(F.evalDisplayProfile(x,fold,s,g,'illustrative'),p);
        assert.deepEqual(F.evalDisplayProfile(x,fold,s,g,undefined),p);
        const q=F.evalDisplayProfile(x,fold,s,g,'compact');
        const m=F.evalDisplayProfile(x,fold,{...s,mirror2d:!s.mirror2d},g,'compact');
        assert.ok(Number.isFinite(q.x)&&Number.isFinite(q.z));
        assert.ok(Math.abs(q.x+m.x)<EPS&&Math.abs(q.z-m.z)<EPS);
        if(i===0)assert.deepEqual(q,p);
        const a={x:q.x,z:q.z-q.pictureZ};
        if(prev)total+=Math.hypot(a.x-prev.x,a.z-prev.z);
        prev=a;
      }
      assert.ok(Math.abs(total-F.filmSpan(s,g))<EPS,name+' compact arc '+fold);
    }
    const a=F.evalDisplayProfile(g.s5,1,s,g,'compact');
    const b=F.evalDisplayProfile(g.s7,1,s,g,'compact');
    assert.ok(Math.abs(Math.abs(a.z-b.z)-0.6)<EPS);
    assert.equal(JSON.stringify(s),before);
    assert.equal(JSON.stringify(F.getGeom(s)),geomBefore);
    assert.deepEqual(F.profileCrossingWarning(s,g),warning);
  }
});
