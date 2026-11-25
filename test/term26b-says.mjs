// What the world of the hand-over (test/stubs/term25.mjs) answers a stop with where
// the SENDER or the LINK answers in the daemon's place: one JSON object on stdout, each
// entry what the app's `exec` came back with ({ code, stdout, stderr }, or { rejected }).
// No test of its own: test/test_term26b_send.py runs it beside the real mod/send.py and
// holds the two against each other (pass 26's rule 3: the stand-in is a claim too).
//   node test/term26b-says.mjs
import './stubs/register-tree.mjs';

import { world } from './stubs/term25.mjs';

const payload = cmd => Buffer.from(JSON.stringify(cmd)).toString('base64');
const ends = [];
const w = await world({ after: f => ends.push(f) });
const stop = () =>
  globalThis
    .__exec(
      'python3',
      [
        '-I',
        '-S',
        '-c',
        'src',
        't',
        payload({ op: 'stop', wait: true, handoff: 'terminal' }),
      ],
      {}
    )
    .catch(e => ({ rejected: String(e?.message ?? e) }));
const said = {};
// The daemon takes the stop, ends Claude Code, and its socket closes with no word.
w.lose.stop = 'closed';
said.closed = await stop();
said.closedDone = { stops: w.stops, here: w.here };
// Nobody is there any more.
said.dead = await stop();
// ssh cannot connect; the connection dies under the call; the machine is unreachable.
for (const how of ['refused', 'dropped', 'unreachable']) {
  w.lose.stop = how;
  said[how] = await stop();
}
console.log(JSON.stringify(said));
for (const end of ends.reverse()) {
  try {
    end();
  } catch {
    // (The pane's own end.)
  }
}
process.exit(0);
