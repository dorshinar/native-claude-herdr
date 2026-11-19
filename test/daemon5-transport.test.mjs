// The bridge's short commands (a folder's conversations, the prompts typed before, files,
// plugins, tasks) read what Claude Code keeps on its machine, and a conversation's Claude
// Code may keep it in a folder of its own: each command is told which conversation it is
// for, and bridge.py looks where that slot's daemon said (test/test_daemon5.py).
import './stubs/register.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';

const { Session } = await import('../mod/transport.js');

test('a short command of the bridge is told which conversation it is for', async () => {
  const far = farSide({ bridge: { sessions: { sessions: [{ id: 'A' }] } } });
  const s = new Session({ slot: 'mine', machine: 'far', cwd: '/w' });
  assert.deepEqual(await s.far(['sessions', '--limit', '5', '--cwd', '/w']), {
    ok: true,
    data: { sessions: [{ id: 'A' }] },
  });
  await s.far(['todos', '--session', 'S']);
  await s.far(['files', '--query', 'a b', '--limit', '40', '--cwd', '/w']);
  // (One that is about the slot itself names it already.)
  await s.far(['handed', 'mine']);
  assert.deepEqual(
    far.asked.filter(a => a.to === 'bridge').map(a => [a.verb, ...a.args].join(' ')),
    [
      'sessions --limit 5 --cwd /w --slot mine',
      'todos --session S --slot mine',
      'files --query a b --limit 40 --cwd /w --slot mine',
      'handed mine',
    ]
  );
  // (What a test reads as "ran" leaves the conversation out: every call carries it.)
  assert.deepEqual(far.ran().slice(0, 2), ['sessions --limit 5 --cwd /w', 'todos --session S']);
});
