'use strict';
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const { test } = require('node:test');
const source = fs.readFileSync(require('node:path').join(__dirname, '../js/presets.js'), 'utf8');
const sandbox = window => { vm.runInNewContext(source, {window, setTimeout, TextEncoder, Uint8Array, DataView, atob}); return window.FFS; };
const orders = n => JSON.stringify(Array.from({length:n}, (_, i) => ({name:'Order '+(i+1),data:{B:950}})));

test('1000 import, 100-record stages, 1001 rejected, no limit on existing count', async () => {
    const F = sandbox({localStorage:{getItem:()=>null,setItem(){}}});
    const updates=[];
    await F.importPresetsFromJSON(orders(1000), undefined, {onProgress:p=>updates.push(p)});
    assert.equal(F.savedPresets.length,1000);
    for(const stage of ['checking','preparing']) {
        assert.deepEqual(updates.filter(p=>p.stage===stage).map(p=>p.done),[100,200,300,400,500,600,700,800,900,1000]);
    }
    await assert.rejects(F.importPresetsFromJSON(orders(1001)), /1000/);
    await F.importPresetsFromJSON('[{"name":"Additional"}]');
    assert.equal(F.savedPresets.length,1001);
});

test('abort before commit and fallback quota error leave previous objects untouched', async () => {
    let writes = 0;
    const F=sandbox({localStorage:{getItem:()=>null,setItem(){writes++;throw new Error('test quota');}}});
    const abort = new AbortController();
    const before = {id:'existing',name:'Order 1',data:{B:880},artwork:null};
    F.savedPresets.push(before);
    const result = await F.importPresetsFromJSON(orders(300), () => true,
        {signal:abort.signal,onProgress:p=>{if(p.stage==='preparing') abort.abort();}});
    assert.equal(result.cancelled,true);
    assert.equal(writes,0);
    await assert.rejects(F.importPresetsFromJSON(orders(1), () => true), /quota/);
    assert.equal(writes,1);
    assert.equal(F.savedPresets.length,1);
    assert.deepEqual(before.data,{B:880});
});

test('header checks format and 32-million-pixel boundary before bitmap decode', async () => {
    const F=sandbox({});
    function png(width, height) {
        const bytes = Uint8Array.from([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82,0,0,0,0,0,0,0,0]);
        const header = new DataView(bytes.buffer);
        header.setUint32(16,width); header.setUint32(20,height);
        return bytes;
    }
    assert.equal(await F.checkArtworkBytes(png(8000,4000),'image/png'),'image/png');
    await assert.rejects(F.checkArtworkBytes(png(8000,4001),'image/png'), /32/);
    await assert.rejects(F.checkArtworkBytes(png(4,4),'image/webp'), /Тип/);
});

test('IndexedDB quota in second batch aborts the transaction', async () => {
    const committed = [{id:'old',name:'Order 1',data:{B:880},artwork:null}];
    let attempted=0;
    const db={transaction(_,mode) {
        if (mode!=='readwrite') return {objectStore:()=>({getAll() {
            const req={result:structuredClone(committed)};
            queueMicrotask(()=>req.onsuccess()); return req;
        }})};
        let stopped=false;
        const tx={abort(){stopped=true;queueMicrotask(()=>tx.onabort());},objectStore(){return {
            openCursor(){
                const req={result:{value:structuredClone(committed[0]),continue(){req.result=null;queueMicrotask(()=>req.onsuccess());}}};
                queueMicrotask(()=>req.onsuccess());return req;
            },
            put(){return this.add();},
            add(){
                const req={}; attempted++;
                const n=attempted;
                queueMicrotask(()=>{if(!stopped){if(n===101){tx.error=new Error('test IDB quota');tx.abort();}else req.onsuccess?.();}});
                return req;
            }
        };}};
        return tx;
    }};
    const F=sandbox({indexedDB:{open(){const req={result:db};queueMicrotask(()=>req.onsuccess());return req;}}});
    await assert.rejects(F.importPresetsFromJSON(orders(123),()=>true), /test IDB quota/);
    assert.equal(attempted,123);
    assert.equal(F.savedPresets.length,1);
    assert.equal(F.savedPresets[0].data.B,880);
    assert.equal(committed.length,1);
});
