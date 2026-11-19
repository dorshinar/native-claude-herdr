// "Earlier conversations": a conversation whose prompts were not counted to the file's end
// (bridge.py: count_prompts reads so much of a file at one listing) says so.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { realPane } from './stubs/pane.mjs';
import { ANSWERS, BRIDGE, OPS } from './stubs/sheet-data.mjs';
import { texts, theme } from './stubs/tree.mjs';

await import('../mod/main.js');
const { sheetView } = await import('../mod/sheet.js');

test('a count of prompts that stopped before the file’s end reads "N+ prompts"', async () => {
  const at = Date.parse('2026-11-18T09:00:00Z');
  const sessions = [
    { id: 'S1', first: 'counted to the end', turns: 4, size: 2048, mtime: at },
    {
      id: 'S2',
      first: 'a very long one',
      turns: 37,
      more: true,
      size: 900 << 20,
      mtime: at,
    },
    {
      id: 'S3',
      first: 'not reached',
      turns: 1,
      more: true,
      size: 100 << 20,
      mtime: at,
    },
    { id: 'S4', first: 'one prompt', turns: 1, size: 100, mtime: at },
  ];
  farSide({
    control: ANSWERS,
    bridge: { ...BRIDGE, sessions: { sessions } },
    ops: OPS,
  });
  const { v, cx } = await realPane({});
  await v.runLocal('resume', '', cx);
  await cx.settle();
  const said = texts(sheetView(v, theme)).filter(line =>
    /^\d+\+? prompts?\b/.test(line)
  );
  assert.deepEqual(
    said.map(line => line.split(' · ')[0]),
    ['4 prompts', '37+ prompts', '1+ prompts', '1 prompt']
  );
});
