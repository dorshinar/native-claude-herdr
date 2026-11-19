// The drawing code, run in node against stand-ins for the app's kit. Nothing is looked at:
// what these catch is a name that does not exist, a value read from nothing, a throw on
// some real row. Every recorded conversation is drawn, folded and unfolded, at every point
// where it asks the person something.
import './stubs/register.mjs';

import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { anything, chain } from './stubs/chain.mjs';

const mod = name => import(`../mod/${name}.js`);
const fixtures = fs
  .readdirSync(new URL('../fixtures/', import.meta.url))
  .filter(name => name.endsWith('.jsonl'));
const linesOf = name =>
  fs
    .readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8')
    .split('\n')
    .filter(Boolean);

// A pane to draw with: real maps and numbers where the code computes with them, and for
// everything else something that answers any call.
function pane(state, over = {}) {
  const asked = new Map();
  const rest = anything();
  const loose = real => new Proxy(real, { get: (o, k) => (k in o ? o[k] : rest) });
  const real = {
    key: 'k',
    slot: 'slot',
    cwd: '/w',
    font: 'mono',
    prose: null,
    cache: new Map(),
    open: new Map(),
    asked,
    taskOut: new Map(),
    heights: [],
    size: { width: 900, height: 700 },
    viewH: 500,
    sheet: null,
    sheetPick: 0,
    allOpen: false,
    copied: null,
    p: { machine: null },
    session: {
      state,
      machine: null,
      link: 'live',
      error: null,
      phase: 'stream',
      outbox: [],
    },
    asks: loose({
      state(ask) {
        if (!asked.has(ask.id))
          asked.set(ask.id, {
            cursor: 0,
            shownAt: 0,
            picked: new Map(),
            other: new Map(),
            inputs: new Map(),
            values: new Map(),
            error: null,
            errorKey: null,
          });
        return asked.get(ask.id);
      },
    }),
    ...over,
  };
  return loose(real);
}

test('every module of the mod loads', async () => {
  for (const name of fs.readdirSync(new URL('../mod/', import.meta.url)))
    if (name.endsWith('.js')) await mod(name.slice(0, -3));
});

test("what the mod takes from the app exists there, and in the tests' stand-in", async () => {
  const typed = fs.readFileSync(new URL('../ref/herdr.d.ts', import.meta.url), 'utf8');
  const standIn = await import('herdr');
  const folder = new URL('../mod/', import.meta.url);
  for (const name of fs.readdirSync(folder)) {
    if (!name.endsWith('.js')) continue;
    const source = fs.readFileSync(new URL(name, folder), 'utf8');
    for (const [, list] of source.matchAll(/import\s*\{([^}]*)\}\s*from\s*'herdr'/g))
      for (const part of list.split(',')) {
        const taken = part.trim().split(/\s+as\s+/)[0];
        if (!taken) continue;
        assert.match(
          typed,
          new RegExp(`export (?:declare )?(?:function|const|class) ${taken}\\b`),
          `${name} takes ${taken}, which the app does not offer`
        );
        assert.ok(taken in standIn, `${name} takes ${taken}: add it to test/stubs/herdr.mjs`);
      }
  }
});

test('every recorded conversation draws, folded and unfolded', async () => {
  const { createState, applyLines } = await mod('store');
  const { recentRows } = await mod('transcript');
  for (const name of fixtures) {
    const state = createState();
    applyLines(state, linesOf(name).join('\n'));
    for (const allOpen of [false, true]) {
      const v = pane(state, { allOpen });
      const kit = (globalThis.__kit = { calls: [] });
      const view = recentRows(v, state.items, {
        limit: 100000,
        budget: 1e9,
        floor: 0,
      });
      delete globalThis.__kit;
      // With no limit and no budget every row is reached, and something came out.
      assert.equal(view.from, 0, name);
      assert.ok(view.elements.length > 0 || !state.items.length, name);
      // A row that throws is drawn as a line saying so: none of those.
      const broken = kit.calls
        .filter(
          ([call, args]) =>
            call === 'child' && typeof args[0] === 'string' && /could not be drawn/.test(args[0])
        )
        .map(([, args]) => args[0]);
      assert.deepEqual(broken, [], name);
    }
  }
});

test('a row that cannot be drawn is not hidden by the catch: none in the fixtures', async () => {
  const { createState, applyLines } = await mod('store');
  const { rowElement } = await mod('transcript');
  for (const name of fixtures) {
    const state = createState();
    applyLines(state, linesOf(name).join('\n'));
    const v = pane(state, { allOpen: true });
    for (const row of state.items)
      assert.doesNotThrow(() => rowElement(v, row, 0), `${name} ${row.id}`);
  }
});

test('every card draws at the moment it asks', async () => {
  const { createState, apply } = await mod('store');
  const { askCard } = await mod('asks');
  let drawn = 0;
  for (const name of fixtures) {
    const state = createState();
    let before = null;
    for (const line of linesOf(name)) {
      apply(state, JSON.parse(line));
      const ask = state.asks[0];
      if (!ask || ask.id === before) continue;
      before = ask.id;
      askCard(pane(state), ask);
      drawn += 1;
    }
  }
  assert.ok(drawn >= 4, `cards drawn: ${drawn}`);
});

test('every sheet draws, empty and with a conversation', async () => {
  const { createState, applyLines } = await mod('store');
  // Their modules add them to the registry: the pane's own sheets and the screens'.
  await mod('sheets');
  await mod('screens');
  const { SHEETS, sheetView, sheetVeil, sheetKey } = await mod('sheet');
  const { OPENED, STATES } = await import('./stubs/sheet-data.mjs');
  assert.ok(Object.keys(SHEETS).length >= 25, Object.keys(SHEETS).join(' '));
  const empty = createState();
  const full = createState();
  applyLines(full, linesOf('background.jsonl').join('\n'));
  const every = [{}, { loading: true }, { asleep: true }, { asleep: true, handedOff: true }, { error: 'no' }, { data: {} }];
  for (const state of [empty, full])
    for (const what of Object.keys(SHEETS)) {
      assert.ok(STATES[what]?.length, `no state with data for the sheet ${what}`);
      for (const own of [...every, ...STATES[what]]) {
        const kept = own.kept ?? {};
        const v = pane(state, { kept: { [what]: kept }, sheet: { what, pick: 0, ...OPENED[what], ...own, kept } });
        sheetView(v, chain());
        sheetVeil(v, chain());
        // A key the sheet does not know is nothing to it (asked of a sheet as it is opened).
        if (STATES[what].includes(own)) sheetKey(v, { key: 'f9' }, chain());
      }
    }
});
