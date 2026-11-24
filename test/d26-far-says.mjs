// What test/stubs/far.mjs answers BY DEFAULT (no `bridge.status`, no `ops` of a test's own)
// for a daemon that is dead, one that is going and one that lives: one JSON object on
// stdout. No test of its own: test/test_d26_far.py runs it beside the real
// `bridge.py status`, `send.py` and `tail.py` and holds the two against each other
// (pass 26's rule 3: the stand-in daemon is a claim too).
//   node test/d26-far-says.mjs
import { farSide, piece } from './stubs/far.mjs';

const OPS = [
  { op: 'user', uuid: 'u1', text: 'hello' },
  { op: 'bash', uuid: 'u2', command: 'true' },
  { op: 'cd', path: '/w' },
  {
    op: 'control',
    request: { subtype: 'set_permission_mode', mode: 'plan' },
    wait: 1,
  },
  { op: 'trust', cwd: '/w' },
  { op: 'restart' },
  { op: 'rewind' },
  { op: 'interrupt' },
  { op: 'status' },
  { op: 'detach' },
  { op: 'stop' },
];
const payload = cmd => Buffer.from(JSON.stringify(cmd)).toString('base64');
const said = {};
for (const daemon of ['dead', 'going', 'live']) {
  farSide({
    daemon,
    tail: ({ offset }) =>
      piece(offset, [{ s: 1, t: 1, k: 'b', d: { type: 'bridge' } }], {
        alive: daemon !== 'dead',
      }),
  });
  const first = async args =>
    (await globalThis.__exec('python3', args, {})).stdout.split('\n')[0];
  const sends = {};
  for (const cmd of OPS)
    sends[cmd.op] = JSON.parse(
      await first(['-I', '-S', '-c', 'src', 't', payload(cmd)])
    );
  const read = await globalThis.__exec(
    'python3',
    ['-I', '-S', '-c', 'src', 't', '0', '--wait', '0', '--client', 'c1'],
    {}
  );
  said[daemon] = {
    status: JSON.parse(
      await first(['-I', '-c', 'runner', '/x/bridge_abc.py', 'status', 't'])
    ),
    sends,
    tail: {
      header: JSON.parse(read.stdout.split('\n')[0]),
      body: Buffer.byteLength(read.stdout.slice(read.stdout.indexOf('\n') + 1)),
    },
  };
}
console.log(JSON.stringify(said));
