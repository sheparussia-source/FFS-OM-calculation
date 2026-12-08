'use strict';
const fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../..');
const out=path.join(root,'audit/browser-output');
fs.mkdirSync(out,{recursive:true});
const results=[],errors=[],warnings=[];
const check=async(name,fn)=>{const t=Date.now();try{const data=await fn();results.push({name,ok:true,ms:Date.now()-t,data});}catch(e){results.push({name,ok:false,ms:Date.now()-t,error:String(e.stack||e)});}console.log(JSON.stringify(results.at(-1)));};
const server=http.createServer((req,res)=>{
 const file=path.resolve(root,'.'+new URL(req.url,'http://localhost').pathname.replace(/\/$/,'/index.html'));
 if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);res.end();return;}
 res.setHeader('Content-Type',({'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css; charset=utf-8'})[path.extname(file)]||'application/octet-stream');
 fs.createReadStream(file).pipe(res);
});
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 let browser,context;
 try{
 browser=await chromium.launch({headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
 context=await browser.newContext({viewport:{width:1600,height:1000},acceptDownloads:true});
 const page=await context.newPage();
 page.on('pageerror',e=>errors.push(String(e)));
 page.on('console',m=>{if(m.type()==='error')errors.push(m.text());if(m.type()==='warning')warnings.push(m.text());});
 const url='http://127.0.0.1:'+server.address().port+'/';
 const ready=async()=>{await page.goto(url);await page.waitForFunction(()=>window.FFS&&document.querySelector('#geo-summary').children.length===6);await page.evaluate(()=>FFS.presetsReady);};
 const frame=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
 const set=async(id,value)=>{const locator=page.locator('#'+id);if(await locator.getAttribute('type')==='checkbox'){await locator.setChecked(value);}else if(await locator.evaluate(e=>e.tagName)==='SELECT'){await locator.selectOption(value);}else{await locator.fill(String(value));await locator.press('Tab');}await frame();};
 const tab=async(name)=>page.locator('#tab-btn-'+name).click();
 const value=key=>page.evaluate(k=>FFS.state[k],key);
 await check('startup and real WebGL context',async()=>{
  await ready();await page.waitForSelector('#three-mount canvas',{timeout:15000});
  const data=await page.evaluate(()=>{const c=document.querySelector('#three-mount canvas');const gl=c.getContext('webgl2')||c.getContext('webgl');return {webgl:!!gl,lost:gl?.isContextLost(),width:c.width,height:c.height,canvas2d:document.querySelector('#canvas2d').width,section:document.querySelector('#canvas-xz').width};});
  assert.ok(data.webgl&&!data.lost&&data.width>0&&data.canvas2d>0);await page.screenshot({path:path.join(out,'startup.png')});return data;
 });
 await check('header layout 1920/1600/1366/1280 and view switch',async()=>{
  const sizes=[];
  for(const width of [1920,1600,1366,1280]){
   await page.setViewportSize({width,height:900});await frame();
   const a=await page.evaluate(()=>{const h=document.querySelector('header'),r=h.getBoundingClientRect();return {width:innerWidth,height:r.height,overflow:h.scrollWidth-h.clientWidth,clipped:[...h.querySelectorAll('button,select,.hdr-badges .pill')].filter(e=>e.getClientRects().length&& (e.getBoundingClientRect().right>innerWidth+1||e.getBoundingClientRect().left< -1)).map(e=>e.id||e.textContent)};});
   sizes.push(a);await page.screenshot({path:path.join(out,'header-'+width+'.png')});
  }
  for(const id of ['vm-2d','vm-3d','vm-split']){await page.locator('#'+id).click();await frame();assert.equal(await page.locator('#'+id).getAttribute('aria-pressed'),'true');}
  assert.ok(sizes.every(x=>x.overflow<=1&&x.clipped.length===0),JSON.stringify(sizes));return sizes;
 });
 await check('real input controls and independent width limit',async()=>{
  await tab('geo');await set('in-B',1600);
  assert.equal(await value('B'),1600);assert.match(await page.locator('#badge-balance').innerText(),/ошибка/);
  await set('in-B',940);await tab('proc');await page.locator('#mode-channel').check();await frame();
  assert.equal(await value('S3off'),70);
  await set('in-perfOn',true);await set('in-perfRollerId','37');await set('in-P1',310);
  await page.getByRole('button',{name:'Перфорация симметрично',exact:true}).click();await frame();
  assert.equal((await value('P'))[1],null);
  return await page.evaluate(()=>({B:FFS.state.B,S3off:FFS.state.S3off,P:FFS.state.P,note:FFS.ui.symNote}));
 });
 await check('large synthetic artwork upload and transforms',async()=>{
  const bytes=await page.evaluate(async()=>{const c=document.createElement('canvas');c.width=4096;c.height=3072;const g=c.getContext('2d');let seed=12345;const img=g.createImageData(c.width,c.height);for(let i=0;i<img.data.length;i+=4){seed=(Math.imul(seed,1664525)+1013904223)>>>0;img.data[i]=seed>>>24;img.data[i+1]=(i/4)%256;img.data[i+2]=Math.floor(i/(4*c.width))%256;img.data[i+3]=255;}g.putImageData(img,0,0);return c.toDataURL('image/png').split(',')[1];});
  const file=Buffer.from(bytes,'base64');await tab('om');await page.locator('#in-om-file').setInputFiles({name:'synthetic-4096.png',mimeType:'image/png',buffer:file});
  await page.waitForFunction(()=>FFS.hasArtwork()&&FFS.artwork.naturalW===4096,{},{timeout:30000});
  await set('in-omFlipX',true);await set('in-omRot180',true);await set('in-omCropL',5);await set('in-omCropR',7);
  const a=await page.evaluate(()=>({width:FFS.artwork.naturalW,height:FFS.artwork.naturalH,rect:FFS.getArtworkSourceRect(FFS.state),flip:FFS.state.omFlipX,rot:FFS.state.omRot180}));
  assert.equal(a.flip,true);assert.equal(a.rot,true);assert.equal(await value('omCropL'),5);assert.equal(await value('omCropR'),7);
  await page.locator('#in-clean-artwork').check();await frame();assert.equal(await page.evaluate(()=>FFS.ui.cleanArtwork3D),true);
  await page.locator('#in-compact-fold').check();await frame();assert.equal(await page.evaluate(()=>FFS.ui.foldDisplayMode),'compact');
  await page.screenshot({path:path.join(out,'large-artwork.png')});return {...a,bytes:file.length};
 });
 await check('IndexedDB save, reload, restore artwork and JSON roundtrip',async()=>{
  const saved=await page.evaluate(async()=>{const result=await FFS.saveCurrentAsPreset('Browser audit synthetic');return {stored:result.stored,id:result.preset.id,data:result.preset.data,artLength:result.preset.artwork.src.length};});
  assert.equal(saved.stored,true);await ready();
  await page.evaluate(id=>FFS.applySavedPreset(id),saved.id);
  await page.waitForFunction(()=>FFS.hasArtwork()&&FFS.artwork.naturalW===4096,{},{timeout:30000});
  const actual=await page.evaluate(()=>({data:FFS.state,artLength:FFS.artwork.source.src.length}));assert.deepEqual(actual.data,saved.data);assert.equal(actual.artLength,saved.artLength);
  const exported=await page.evaluate(()=>FFS.serializePresetsJSON());const parsed=JSON.parse(exported);assert.equal(parsed.presets.length,1);assert.deepEqual(parsed.presets[0].data,saved.data);
  const imported=await page.evaluate(async json=>{const x=JSON.parse(json);x.presets[0].name='Browser audit copy';return FFS.importPresetsFromJSON(JSON.stringify(x));},exported);
  assert.equal(imported.added,1);assert.equal(imported.stored,true);
  await ready();assert.equal(await page.evaluate(()=>FFS.savedPresets.length),2);await page.evaluate(id=>FFS.applySavedPreset(id),saved.id);await page.waitForFunction(()=>FFS.hasArtwork());
  return {stored:true,orders:2,artLength:actual.artLength};
 });
 await check('PDF print and invalid matrix',async()=>{
  await tab('proc');await set('in-cutExtOn',true);await set('in-cutExtPat','3x6abc');await page.evaluate(()=>FFS.preparePrintSheet());
  const a=await page.evaluate(()=>({checks:document.querySelector('#sym-list').textContent,print:document.querySelector('#print-sheet').textContent}));
  assert.match(a.checks,/Сетка не разобрана/);assert.doesNotMatch(a.print,/3x6abc/);
  const pdf=await page.pdf({path:path.join(out,'order.pdf'),printBackground:true,preferCSSPageSize:true});
  assert.ok(pdf.length>1000&&pdf.subarray(0,4).toString()==='%PDF');return {bytes:pdf.length};
 });
 await check('500 changes and fold frames, memory and rendering',async()=>{
  await tab('geo');const session=await context.newCDPSession(page);await session.send('Performance.enable');await session.send('HeapProfiler.collectGarbage');
  const metrics=async()=>Object.fromEntries((await session.send('Performance.getMetrics')).metrics.map(x=>[x.name,x.value]));
  const before=await metrics();
  const data=await page.evaluate(async()=>{const start=performance.now(),durations=[];for(let i=0;i<500;i++){const t=performance.now();FFS.state.B=880+(i%100);FFS.recalcBalance(FFS.state);FFS.ui.foldPct=i%101;FFS.updateAll(false);await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));durations.push(performance.now()-t);}durations.sort((a,b)=>a-b);return {steps:500,elapsedMs:performance.now()-start,p50:durations[250],p95:durations[475],max:durations.at(-1),canvasCount:document.querySelectorAll('#three-mount canvas').length,webglLost:(()=>{const c=document.querySelector('#three-mount canvas');return (c.getContext('webgl2')||c.getContext('webgl')).isContextLost();})()};});
  await session.send('HeapProfiler.collectGarbage');const after=await metrics();assert.equal(data.canvasCount,1);assert.equal(data.webglLost,false);
  return {...data,heapBefore:before.JSHeapUsedSize,heapAfter:after.JSHeapUsedSize,domBefore:before.Nodes,domAfter:after.Nodes};
 });
 await check('no uncaught browser errors',async()=>{assert.equal(errors.length,0,JSON.stringify(errors));return {warnings:warnings.slice(0,20)};});
 }finally{if(context)await context.close();if(browser)await browser.close();server.close();fs.writeFileSync(path.join(out,'report.json'),JSON.stringify({results,errors,warnings},null,2));if(results.some(r=>!r.ok))process.exitCode=1;}
})().catch(e=>{console.error(e);server.close();process.exitCode=1;});
