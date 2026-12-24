'use strict';

// Tests the real inline finish() from index.html without booting the UI.
// Only index.html is read; nothing is written.

const test = require('node:test');
const assert = require('node:assert');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

function extractFinish(source) {
  const start = source.indexOf('function finish(){');
  assert.ok(start >= 0, 'finish() not found in index.html');
  const end = source.indexOf('\nfunction toggleWhy', start);
  assert.ok(end > start, 'end of finish() not found in index.html');
  return source.slice(start, end);
}

const finishSource = extractFinish(html);

const FIRST_RENDER = new Error('FIRST_RENDER_SENTINEL');
const CONSENT_IDS = new Set(['consent1', 'consent2']);

// Builds an isolated context. Any getElementById call for a non-consent id
// is treated as the first result render and throws the sentinel.
function run(consent1, consent2) {
  const alerts = [];
  const resultAccess = [];
  const checked = { consent1, consent2 };

  const sandbox = {
    alert: (msg) => alerts.push(msg),
    document: {
      getElementById(id) {
        if (CONSENT_IDS.has(id)) return { checked: checked[id] };
        resultAccess.push(id);
        throw FIRST_RENDER;
      },
    },
  };
  vm.createContext(sandbox);
  vm.runInContext(
    'var data={study:2,merchant:3,trickster:1};' +
      'function next(){}' +
      finishSource,
    sandbox
  );

  let thrown = null;
  try {
    sandbox.finish();
  } catch (e) {
    thrown = e;
  }
  return { alerts, resultAccess, thrown };
}

const missing = [
  ['neither consent checked', false, false],
  ['only consent1 checked', true, false],
  ['only consent2 checked', false, true],
];

for (const [name, c1, c2] of missing) {
  test(`missing consent (${name}): alerts and does not touch result DOM`, () => {
    const { alerts, resultAccess, thrown } = run(c1, c2);
    assert.strictEqual(thrown, null);
    assert.strictEqual(alerts.length, 1);
    assert.deepStrictEqual(resultAccess, []);
  });
}

test('both consents checked: reaches first result render without alert', () => {
  const { alerts, resultAccess, thrown } = run(true, true);
  assert.strictEqual(thrown, FIRST_RENDER);
  assert.strictEqual(alerts.length, 0);
  assert.deepStrictEqual(resultAccess, ['battery']);
});
