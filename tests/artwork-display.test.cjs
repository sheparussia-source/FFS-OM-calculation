const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
global.window={};
require('../js/presets.js');
require('../js/geometry.js');
require('../js/artwork.js');
const F=window.FFS;
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8, a+' != '+b);
function ctx(){
  let m=[1,0,0,1,0,0],stack=[],draws=[],ops=[];
  const transform=(a,b,c,d,e,f)=>{const [A,B,C,D,E,G]=m;m=[A*a+C*b,B*a+D*b,A*c+C*d,B*c+D*d,A*e+C*f+E,B*e+D*f+G];};
  return {draws,ops,globalAlpha:1,save(){stack.push([m.slice(),this.globalAlpha]);},restore(){[m,this.globalAlpha]=stack.pop();},translate(x,y){transform(1,0,0,1,x,y);},rotate(t){transform(Math.cos(t),Math.sin(t),-Math.sin(t),Math.cos(t),0,0);},scale(x,y){transform(x,0,0,y,0,0);},drawImage(...args){draws.push({args,m:m.slice(),alpha:this.globalAlpha});},fillRect(...a){ops.push(['fillRect',...a]);},beginPath(){},moveTo(){},lineTo(){},stroke(){ops.push(['stroke']);},setLineDash(){},fillText(){ops.push(['text']);},measureText(){return {width:50};},rect(){},clip(){}};
}
function at(d,u,v){const [,,,,,x,y,w,h]=d.args;const [a,b,c,e,g,k]=d.m;return [a*(x+u*w)+c*(y+v*h)+g,b*(x+u*w)+e*(y+v*h)+k];}
function order(raw){return F.sanitizeState({...F.cloneDefaultState(),...raw});}
test('artwork: crop, rotation and flip agree in 2D and texture coordinates',()=>{
 F.artwork={img:{},naturalW:2000,naturalH:1000};
 let checked=0;
 for(const B of [870,880,940,1500])for(const mirror of [false,true])for(const flip of [false,true])for(const rot of [false,true])for(const crop of [[0,0,0,0],[10,20,5,15],[46,46,46,46]]){
   const s=order({B,A:630,autoB:false,autoB4:false,mirror2d:mirror,omFlipX:flip,omRot180:rot,omCropL:crop[0],omCropR:crop[1],omCropT:crop[2],omCropB:crop[3]});
   const span=F.filmSpan(s),tw=2048,th=1024;
   const a=ctx(),b=ctx();
   F.drawArtworkOnCtx(a,mirror?span-B:0,0,B,s.A,flip!==mirror,rot,.55,s);
   F.drawArtworkOnCtx(b,0,0,tw*B/span,th,flip,rot,1,s);
   const p=a.draws[0],q=b.draws[0];
   assert.deepEqual(p.args.slice(1,5),q.args.slice(1,5));
   close(p.args[1],2000*crop[0]/100);close(p.args[2],1000*crop[2]/100);
   close(p.args[3],2000*(1-(crop[0]+crop[1])/100));close(p.args[4],1000*(1-(crop[2]+crop[3])/100));
   for(const [u,v] of [[0,0],[1,0],[0,1],[1,1],[.23,.71]]){
     const x=at(p,u,v),y=at(q,u,v);
     close(x[0],mirror?span-y[0]*span/tw:y[0]*span/tw);close(x[1],y[1]*s.A/th);checked++;
   }
   close(a.globalAlpha,1);close(b.globalAlpha,1);
 }
 console.log('ARTWORK_COORDINATES '+checked);
});
test('artwork: absent image or zero opacity does not draw',()=>{
 const c=ctx();F.artwork={img:null,naturalW:0,naturalH:0};
 F.drawArtworkOnCtx(c,0,0,100,100,false,false,1,order({}));assert.equal(c.draws.length,0);
 F.artwork={img:{},naturalW:2000,naturalH:1000};
 F.drawArtworkOnCtx(c,0,0,100,100,false,false,0,order({}));assert.equal(c.draws.length,0);
});
test('artwork: actual texture routine clean mode suppresses technical drawing only when artwork enabled',()=>{
 const c=ctx(),canvas={width:2048,height:1024,getContext:()=>c};
 global.document={createElement:()=>canvas};
 global.requestAnimationFrame=()=>1;
 const source=fs.readFileSync(path.join(__dirname,'../js/scene3d.js'),'utf8');
 // Inject an isolated texture handle into the actual closure; no WebGL is emulated.
 const instrumented=source.replace('  FFS.update3DTexture = function () {','  FFS.__testTexture = function (t) { bagTex = t; };\n  FFS.update3DTexture = function () {');
 assert.notEqual(source,instrumented);
 require('node:vm').runInThisContext(instrumented,{filename:'scene3d.js'});
 F.artwork={img:{},naturalW:2000,naturalH:1000};F.state=order({B:870,A:630,omShow3D:true,omHideLabels3D:false,S1:true,pmOn:true});
 const before=JSON.stringify(F.state),tex={needsUpdate:false};F.__testTexture(tex);
 F.ui.cleanArtwork3D=true;F.update3DTexture();
 assert.equal(c.draws.length,1);assert.equal(c.ops.filter(x=>x[0]==='stroke'||x[0]==='text').length,0);assert.equal(tex.needsUpdate,true);
 F.ui.cleanArtwork3D=false;c.ops.length=0;c.draws.length=0;F.update3DTexture();
 assert.equal(c.draws.length,1);assert.ok(c.ops.some(x=>x[0]==='stroke'));assert.ok(c.ops.some(x=>x[0]==='text'));assert.equal(JSON.stringify(F.state),before);
 F.ui.cleanArtwork3D=true;F.state.omShow3D=false;c.ops.length=0;c.draws.length=0;F.update3DTexture();assert.equal(c.draws.length,0);assert.ok(c.ops.some(x=>x[0]==='stroke'));
 // Same state and image: no Canvas repaint and no GPU texture upload.
 c.ops.length=0;c.draws.length=0;tex.needsUpdate=false;F.update3DTexture();
 assert.equal(c.ops.length,0);assert.equal(c.draws.length,0);assert.equal(tex.needsUpdate,false);
 F.state.omShow3D=true;F.update3DTexture();assert.equal(c.draws.length,1);
 c.draws.length=0;F.artwork={...F.artwork,img:{}};F.update3DTexture();assert.equal(c.draws.length,1);
 c.draws.length=0;F.state.omCropL=10;F.update3DTexture();assert.equal(c.draws.length,1);
 delete global.requestAnimationFrame;
 delete global.document;
});
