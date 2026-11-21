// tools/test.sh node test/link14-within.test.mjs
// 8H3: the far side's `ensure` waits for a daemon several times before it answers, and
// the pane gives the whole call a time of its own. The two were numbers written on two
// machines' sides that had to add up, and did not once (8R2). Now the pane tells every
// `ensure` what it gives it (`--within`), in the very number it waits by, and the far
// side takes its waits out of that (test/test_link14.py).
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { farSide } from './stubs/far.mjs';
import { holdClock, settled } from './stubs/pane.mjs';

const { Session } = await import('../mod/transport.js');
holdClock();

test('every asking of a start is told how long the pane gives it: what the call itself is given, less its way (test/link16-within.test.mjs)', async () => {
  for (const as of ['open', 'renew', 'wake', 'fresh', 'hold']) {
    const far = farSide({ bridge: { ensure: { started: false, stale: false, meta: {} } } });
    const given = [];
    const exec = globalThis.__exec;
    globalThis.__exec = (program, args, options) => {
      if (args[4] === 'ensure') given.push({ args: args.slice(5), timeout: options.timeout });
      return exec(program, args, options);
    };
    const s = new Session({ slot: 't', machine: 'cloudtop', cwd: '/w' });
    await s.ensure(as);
    await settled();
    assert.equal(given.length, 1, as);
    const { args, timeout } = given[0];
    const within = Number(args[args.indexOf('--within') + 1]);
    assert.equal(args.filter(arg => arg === '--within').length, 1, as);
    assert.deepEqual([within > 0, within * 1000 < timeout], [true, true], as);
    // (The stand-in for the far side keeps it beside the arguments.)
    assert.equal(far.asked.find(a => a.verb === 'ensure').within, within);
    s.close();
  }
});
