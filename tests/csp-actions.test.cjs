'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const { test } = require('node:test');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('external FFS click actions preserve the tab receiver and view choice', () => {
    const html = read('index.html');
    assert.doesNotMatch(html, /\sonclick=|<script\s*>/i);
    const ids = [...html.matchAll(/data-sx-action="(\d+)"/g)].map(match=>match[1]);
    const listeners = new Map();
    const nodes = ids.map(id=>({id, addEventListener(event, callback) {
        assert.equal(event, 'click');
        listeners.set(id, callback);
    }}));
    const document = {querySelector: selector=>nodes.find(node=>selector===('[data-sx-action="'+node.id+'"]'))};
    let called;
    const FFS = {switchTab: (...args)=>{called=args;}, setViewMode: view=>{called=view;}};
    vm.runInNewContext(read('js/page-actions.js'), {document, FFS});
    assert.equal(listeners.size, 38);
    listeners.get('5').call(nodes[4]);
    assert.equal(called, '2d');
    listeners.get('11').call(nodes[10]);
    assert.deepEqual(called, ['geo', nodes[10]]);
});
