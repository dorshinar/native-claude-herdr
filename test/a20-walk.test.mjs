// tools/test.sh node test/a20-walk.test.mjs
// 20C5: one walk over a machine's layout document for the mod's panes (standin.js
// `modPanes`), where four functions walked it four ways. What no test held of the walk
// newpane.js `taken` does with it: a pane made with `new` in a tab of ANOTHER machine
// is known by its tab as the app names it ("far/tb…": the document has it bare), so
// the copy made for it says where the person was, and the pane in its place starts in
// that folder on that machine.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { context, holdClock } from './stubs/pane.mjs';

const held = holdClock();
const { Newcomer, bornAnew } = await import('../mod/newpane.js');

const turns = async () => {
  for (let turn = 0; turn < 20; turn += 1)
    await new Promise(resolve => setImmediate(resolve));
};
const hex = n => n.toString(16).padStart(2, '0').repeat(16);
const [OLD, NEW] = [`p${hex(1)}`, `p${hex(2)}`];
const [TAB, SPACE] = [`tb${hex(3)}`, `sp${hex(4)}`];
const block = (id, props) => ({
  type: 'block',
  id,
  content: { mod: 'my-claude', props },
});

test('20C5: a split key in a tab of another machine: the pane in its place is asked for by the tab’s name as the app has it, in the folder and on the machine of the space he was in', async () => {
  const names = ['__exec', '__ran', '__panes', '__spaces', '__focused'];
  const before = names.map(name => globalThis[name]);
  const asked = [];
  globalThis.__ran = [];
  globalThis.__focused = { pane: `far/${OLD}`, tab: `far/${TAB}` };
  // (A pane is not in the app's list while its `init` runs: the old one alone.)
  globalThis.__panes = [
    { pane: `far/${OLD}`, mod: 'my-claude', tab: `far/${TAB}`, focused: true },
  ];
  globalThis.__spaces = [
    {
      id: `far/${SPACE}`,
      active: true,
      machine: 'far',
      folder: '/far/work',
      tabs: [{ id: `far/${TAB}`, active: true }],
    },
  ];
  const value = {
    spaces: [
      {
        id: SPACE,
        tabs: [
          {
            id: TAB,
            root: {
              type: 'row',
              id: TAB,
              children: [
                block(OLD, { slot: 'x', cwd: '/far/work' }),
                block(NEW, { new: true }),
              ],
            },
          },
        ],
      },
    ],
  };
  globalThis.__exec = async (program, args) => {
    const { method, params } = JSON.parse(args[3]);
    asked.push([method, params.name, params.on ?? null]);
    return {
      code: 0,
      stdout: `${JSON.stringify({ result: { value, version: 1 } })}\n`,
      stderr: '',
    };
  };
  bornAnew();
  held.now += 1500; // (No pane is asked for in a module's first second.)
  const cx = context();
  const copy = new Newcomer({ tabNow: () => `far/${TAB}` }, { new: true }, cx);
  try {
    await turns();
    assert.deepEqual(asked, [['doc.get', 'herdr-app', 'far']]);
    assert.equal(globalThis.__ran.length, 1, 'one command of the app');
    const [name, args] = globalThis.__ran[0];
    const { slot, ...props } = args.props;
    assert.deepEqual(
      [name, { ...args, props }],
      [
        'pane.split',
        {
          pane: `far/${NEW}`,
          direction: 'right',
          mod: 'my-claude',
          // (24A21 turned the machine: the pane he was in has a slot of its own and a
          // folder and names no machine, so its conversation runs on this computer
          // (main.js `identity`), and the new one starts where that one is: by the
          // document, as that pane's copy would say it. No copy of it is here: it was
          // the machine of the space, as for a pane with no word of its own.)
          props: { cwd: '/far/work', machine: null, from: NEW },
        },
      ]
    );
    assert.match(slot, /^p[0-9a-f]{12}$/);
  } finally {
    copy.clock.cancel();
    bornAnew();
    names.forEach((name, i) => (globalThis[name] = before[i]));
  }
});
