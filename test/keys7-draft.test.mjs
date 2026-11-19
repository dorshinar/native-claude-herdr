// tools/test.sh node test/keys7-draft.test.mjs
// The box emptied by a send is the kept draft at once. It became the draft only at the
// clock's next second: the app quit (or the mod saved) within that second after Enter
// brought the sent message back as a draft at the next start, and twice while the send
// was still out (once as the draft, once as the message on its way).
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide, LOST } from './stubs/far.mjs';
import { appKeeps } from './stubs/keeps.mjs';
import { context, holdClock } from './stubs/pane.mjs';

holdClock();
const { default: MyClaude } = await import('../mod/main.js');
const { forgetAll } = await import('../mod/agent.js');

const turns = async () => {
  for (let i = 0; i < 20; i += 1) await new Promise(r => setImmediate(r));
};
const TABS = ['A', 'B'];
const WORDS = 'deploy the thing';

// An app that keeps files, and a pane of it (a copy of the mod without props, in tab A).
function app() {
  const kept = appKeeps();
  globalThis.__panes = TABS.map(id => ({
    pane: `p${id}`,
    mod: 'my-claude',
    tab: id,
  }));
  globalThis.__shared = {};
  globalThis.__spaces = [
    {
      id: 'sp',
      active: true,
      folder: '/w',
      tabs: TABS.map(id => ({ id, active: id === 'A' })),
    },
  ];
  for (const f of ['send.py', 'bridge.py', 'tail.py'])
    kept.disk.files.set(`${kept.root}/mods/my-claude/${f}`, '# stand-in');
  kept.disk.makeFolders(`${kept.root}/mods/my-claude`);
  kept.pane = async () => {
    const cx = context();
    cx.started = true;
    const v = new MyClaude();
    const copy = kept.copy();
    copy.run(() => {
      v.init({}, cx);
      v.render(cx);
      cx.elapse(120);
    });
    await kept.settled();
    await turns();
    assert.equal(v.ready, true);
    return { v, cx, copy };
  };
  return kept;
}

// The words typed and kept as the draft, then Enter; the app ends before the pane's
// clock has come to its next second, and starts again. What the box holds then.
async function quitRightAfterEnter(far) {
  farSide(far);
  const kept = app();
  const a = await kept.pane();
  a.v.composer.input.text = WORDS;
  a.copy.run(() => {
    a.v.composer.changed(a.cx);
    a.cx.elapse(1000);
  });
  await kept.settled();
  assert.equal(
    kept.file(`draft-${a.v.slot}`),
    WORDS,
    'the typed words are the kept draft'
  );
  a.v.composer.input.text = `${WORDS}\n`;
  a.copy.run(() => {
    a.v.composer.submit(a.cx, { person: true });
  });
  await turns();
  await kept.settled();
  assert.equal(a.v.composer.text(), '', 'Enter emptied the box');
  const draft = kept.file(`draft-${a.v.slot}`);
  a.v.session?.close();
  forgetAll();
  kept.restart();
  const b = await kept.pane();
  const box = b.v.composer.text();
  b.v.session?.close();
  forgetAll();
  kept.end();
  return { draft, box };
}

test('a quit within a second of Enter does not bring the sent message back as a draft', async () => {
  const { draft, box } = await quitRightAfterEnter({});
  assert.ok(!draft, `no draft is kept (it was ${JSON.stringify(draft)})`);
  assert.equal(box, '');
});

test('with the send still out the words come back once (the message on its way), not twice', async () => {
  const { draft, box } = await quitRightAfterEnter({ ops: { user: LOST } });
  assert.ok(!draft, `no draft is kept (it was ${JSON.stringify(draft)})`);
  assert.equal(box, WORDS);
});
