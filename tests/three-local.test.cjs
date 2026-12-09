const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');
const source = readFileSync(require('node:path').join(__dirname, '../js/three-loader.js'), 'utf8');

function fixture() {
    const calls = [];
    const elements = [];
    const mount = { replaceChildren: status => calls.push(status.textContent) };
    const document = {
        createElement: tag => ({ tag, remove() {}, setAttribute() {} }),
        head: { appendChild: script => elements.push(script) }
    };
    const window = { FFS: { $: id => id === 'three-mount' && mount } };
    runInNewContext(source, { window, document });
    window.FFS.loadThree(() => calls.push('ready'), () => calls.push('2D'));
    return { calls, elements, window };
}

test('loads only the packaged Three.js', () => {
    const { calls, elements, window } = fixture();
    assert.equal(elements[0].src, './lib/three.min.js');
    window.THREE = {};
    elements[0].onload();
    assert.deepEqual(calls, ['ready']);
    assert.equal(elements.length, 1);
});

for (const event of ['onerror', 'onload']) {
    test('missing Three.js object after ' + event + ' preserves 2D start', () => {
        const { calls, elements } = fixture();
        elements[0][event]();
        assert.match(calls[0], /3D недоступно/);
        assert.equal(calls[1], '2D');
        assert.equal(elements.length, 1);
    });
}
