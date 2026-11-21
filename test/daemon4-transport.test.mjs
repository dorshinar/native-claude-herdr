// The log reader's copy on Claude's machine: put there with the bridge's, run in place of
// tail.py's source (which went along with every read, some ten kilobytes many times a
// second), and done without where it is not there.
import './stubs/register.mjs';

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname } from 'node:path';
import test from 'node:test';

const MOD = new URL('../mod/', import.meta.url).pathname;
// The mod's own files, as the app reads them from its folder.
globalThis.__readTextFile = async path =>
  readFileSync(`${MOD}${path.split('/').pop()}`, 'utf8');
const { bridgePath, tail } = await import('../mod/transport.js');
const TAIL = readFileSync(`${MOD}tail.py`, 'utf8');
const BRIDGE = readFileSync(`${MOD}bridge.py`, 'utf8');

const said = stdout => ({ code: 0, stdout, stderr: '' });
const HEADER = '{"from":5,"o":5,"alive":true,"g":1}\n';
const COPY = '/s/my-claude/tail_0123456789abcdef.py';
// What a read from the copy ends with (transport.js `viaCopy`; no compiled form is named
// by the far sides of this file).
const FROM_COPY = /\nread=load\("\/s\/my-claude\/tail_0123456789abcdef\.py",''\)\.fast_tail\nread\(sys\.argv\[1:\]\)$/;
const BOTH = `/s/my-claude/bridge_0000000000000000.py\n${COPY}\n/s/my-claude\n`;
// The app's folder is a temporary one here: a source on its way is written under it.
globalThis.__appHome = mkdtempSync(`${tmpdir()}/mc-daemon4-app-`);
test.after(() => rmSync(globalThis.__appHome, { recursive: true, force: true }));

// A far side that keeps what it was asked. `install`: what the call that puts the files
// there answers (given the call, and how many such calls came before); `read`: what a
// read of the log answers. A file herdr-core carries there (`carry`) is kept with what
// it held (`held`), and answered as written.
function farSide({
  install = () => said(BOTH),
  read = () => said(HEADER),
} = {}) {
  const calls = [];
  globalThis.__exec = async (_cmd, args, options) => {
    const call = {
      args,
      on: options?.on ?? null,
      what: _cmd === 'sh' ? 'carry' : args.includes('-S') ? 'read' : 'install',
    };
    if (call.what === 'carry') {
      call.held = readFileSync(args.at(-1), 'utf8');
      calls.push(call);
      return said(JSON.stringify({ bytes: call.held.length, path: args.at(-2) }));
    }
    const before = calls.filter(c => c.what === call.what).length;
    calls.push(call);
    return call.what === 'read' ? read(call) : install(call, before);
  };
  return calls;
}
const carries = calls => calls.filter(c => c.what === 'carry');
const reads = calls => calls.filter(c => c.what === 'read');
const installs = calls => calls.filter(c => c.what === 'install');

test('a read names the copy of the reader once it is on that machine, and carries the source until then', async () => {
  const calls = farSide();
  // Before the bridge was ever asked for on this machine: the source itself, as it always was.
  await tail('m1', 't', 5, { wait: 3 });
  assert.equal(calls[0].args[3], TAIL);
  assert.equal(
    await bridgePath('m1'),
    '/s/my-claude/bridge_0000000000000000.py'
  );
  // One call asked where both are, by their names alone: both are there, nothing travels.
  const [asked] = installs(calls);
  assert.equal(installs(calls).length, 1);
  assert.match(asked.args[3], /^bridge_[0-9a-f]{16},tail_[0-9a-f]{16}$/);
  assert.equal(asked.args.length, 4);
  assert.equal(carries(calls).length, 0);
  assert.equal(asked.on, 'm1');
  const got = await tail('m1', 't', 5, {
    wait: 3,
    client: 'c',
    gen: 1,
    max: 9,
  });
  assert.deepEqual(got, { header: JSON.parse(HEADER), body: '' });
  const { args } = reads(calls)[1];
  // The same arguments in the same places: only what python is given to run differs.
  assert.deepEqual(
    [...args.slice(0, 3), ...args.slice(4)],
    [
      '-I',
      '-S',
      '-c',
      't',
      '5',
      '--wait',
      '3',
      '--client',
      'c',
      '--gen',
      '1',
      '--max',
      '9',
    ]
  );
  // (A few lines that load the copy, 8S1: no longer python's own import of it.)
  assert.ok(args[3].length < 1500, String(args[3].length));
  assert.doesNotMatch(args[3], /sys\.path|\bimport tail_|from tail_/);
  assert.match(args[3], FROM_COPY);
  // Another machine has its own: nothing is known of it yet.
  await tail('m1-other', 't', 5);
  assert.equal(reads(calls)[2].args[3], TAIL);
});

test('where the copy is not there the reads go on with the source', async () => {
  // The far side names the bridge alone (an older answer), an empty place for the reader
  // (it could not be written), or something that is no copy of the reader.
  const answers = [
    '/s/my-claude/bridge_0000000000000000.py',
    '/s/my-claude/bridge_0000000000000000.py\n\n',
    '/s/my-claude/bridge_0000000000000000.py\n/s/my-claude/tail_x";import os;x="\n',
    '/s/my-claude/bridge_0000000000000000.py\n/tmp/other.py\n',
  ];
  for (const [n, answer] of answers.entries()) {
    const calls = farSide({ install: () => said(answer) });
    assert.equal(
      await bridgePath(`m2-${n}`),
      '/s/my-claude/bridge_0000000000000000.py'
    );
    assert.equal(installs(calls).length, 1);
    await tail(`m2-${n}`, 't', 5);
    assert.equal(reads(calls)[0].args[3], TAIL, answer);
  }
});

test('a bridge that is missing is brought as a file and placed by a second call; the reader the same way', async () => {
  let calls = farSide({
    install: (_call, before) => said(before ? BOTH : `\n${COPY}\n/s/my-claude\n`),
  });
  assert.equal(
    await bridgePath('m3'),
    '/s/my-claude/bridge_0000000000000000.py'
  );
  let [first, second] = installs(calls);
  assert.equal(first.args.length, 4);
  // The bridge alone travelled (the reader is there), into that machine's state folder;
  // the second call is told where it is.
  let [carried] = carries(calls);
  assert.equal(carries(calls).length, 1);
  assert.equal(carried.held, BRIDGE);
  assert.equal(carried.args.at(-3), 'm3');
  assert.match(carried.args.at(-2), /^\/s\/my-claude\/uploads\/bridge_[0-9a-f]{16}\.[0-9a-f]{8}\.part$/);
  assert.deepEqual(second.args.slice(4), [carried.args.at(-2), '']);
  assert.deepEqual(readdirSync(`${globalThis.__appHome}/data/my-claude`), []);
  await tail('m3', 't', 5);
  assert.match(
    reads(calls)[0].args[3],
    FROM_COPY
  );
  // The reader alone is missing: it alone travels.
  calls = farSide({
    install: (_call, before) =>
      said(before ? BOTH : '/s/my-claude/bridge_0000000000000000.py\n\n/s/my-claude\n'),
  });
  await bridgePath('m3-reader');
  [first, second] = installs(calls);
  [carried] = carries(calls);
  assert.equal(carries(calls).length, 1);
  assert.equal(carried.held, TAIL);
  assert.deepEqual(second.args.slice(4), ['', carried.args.at(-2)]);
  // Nowhere to put either: said as before.
  farSide({
    install: () => ({
      code: 1,
      stdout: '',
      stderr: 'PermissionError: [Errno 13] Permission denied',
    }),
  });
  await assert.rejects(
    () => bridgePath('m3-not'),
    /could not write its helper on m3-not/
  );
});

test('a copy that is gone: the read is made again with the source, and the copy is put back', async () => {
  let gone = true;
  const calls = farSide({
    read: call =>
      call.args[3] !== TAIL && gone
        ? {
            code: 1,
            stdout: '',
            stderr:
              "Traceback…\nModuleNotFoundError: No module named 'tail_0123456789abcdef'",
          }
        : said(HEADER),
  });
  await bridgePath('m4');
  const got = await tail('m4', 't', 5, { wait: 3 });
  assert.deepEqual(got.header, JSON.parse(HEADER));
  assert.deepEqual(
    reads(calls).map(c => c.args[3] === TAIL),
    [false, true]
  );
  assert.deepEqual(
    reads(calls)[1].args.slice(4),
    reads(calls)[0].args.slice(4)
  );
  // Asked for again by itself, once, without the read waiting for it.
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(installs(calls).length, 2);
  gone = false;
  await tail('m4', 't', 5);
  assert.match(
    reads(calls)[2].args[3],
    FROM_COPY
  );
  // Any other failure of a read is the read's own: said, and nothing is asked again.
  farSide({
    read: () => ({ code: 1, stdout: '', stderr: 'ssh: connection lost' }),
  });
  await assert.rejects(() => tail('m4', 't', 5), /connection lost/);
});

// -- with python itself: what is put where, and that the copy runs ------------------------------

test("python: the reader's copy lands beside the bridge's, answers a read, and comes back when it was removed", async () => {
  const state = mkdtempSync(`${tmpdir()}/mc-daemon4-state-`);
  const folder = `${state}/my-claude`;
  const ran = [];
  globalThis.__exec = async (cmd, args) => {
    // herdr-core carries a file to that machine (`hc file write --on`): copied here.
    if (cmd === 'sh') {
      const [target, local] = args.slice(-2);
      mkdirSync(dirname(target), { recursive: true });
      copyFileSync(local, target);
      return said(JSON.stringify({ path: target }));
    }
    const done = spawnSync(cmd, args, {
      env: { ...process.env, XDG_STATE_HOME: state },
      encoding: 'utf8',
    });
    ran.push({ args, code: done.status });
    return { code: done.status, stdout: done.stdout, stderr: done.stderr };
  };
  try {
    const path = await bridgePath('real-1');
    assert.match(path, new RegExp(`^${folder}/bridge_[0-9a-f]{16}\\.py$`));
    assert.equal(readFileSync(path, 'utf8'), BRIDGE);
    const copy = readdirSync(folder).find(name =>
      /^tail_[0-9a-f]{16}\.py$/.test(name)
    );
    assert.equal(readFileSync(`${folder}/${copy}`, 'utf8'), TAIL);
    assert.equal(ran.length, 2); // asked where they are; then both were placed
    // A log, and a read of it from the copy.
    const lines =
      '{"s":1,"t":1,"k":"b","d":{"type":"bridge"}}\n{"s":2,"t":1,"k":"c","d":{"type":"x"}}\n';
    mkdirSync(`${folder}/slots/t`, { recursive: true });
    writeFileSync(`${folder}/slots/t/events.jsonl`, lines);
    let got = await tail('real-1', 't', 0);
    assert.equal(got.body, lines);
    assert.deepEqual([got.header.snapshot, got.header.o], [true, lines.length]);
    assert.ok(
      ran.at(-1).args[3].includes(copy.slice(0, -3)) &&
        ran.at(-1).args[3].length < 1500
    );
    assert.equal(ran.at(-1).code, 0);
    // (Its compiled form is kept: the next read does not compile it again.)
    assert.ok(
      readdirSync(`${folder}/__pycache__`).some(name =>
        name.startsWith(copy.slice(0, -3))
      )
    );
    // A bad slot name is refused by the copy as by the source.
    await assert.rejects(() => tail('real-1', '../x', 0), /bad slot name/);
    // The state folder was tidied: the read still answers, and the copy is there again.
    rmSync(`${folder}/${copy}`);
    rmSync(`${folder}/__pycache__`, { recursive: true });
    got = await tail('real-1', 't', lines.length - 1);
    assert.equal(got.header.rewound ?? false, false);
    // (A real python writes it, on a shared machine: up to 20 s, not 2.)
    for (let n = 0; n < 2000 && !existsSync(`${folder}/${copy}`); n += 1)
      await new Promise(resolve => setTimeout(resolve, 10));
    assert.ok(existsSync(`${folder}/${copy}`));
    got = await tail('real-1', 't', 0);
    assert.equal(got.body, lines);
    // Copies of another version go once they are a day old, the reader's as the bridge's;
    // one that was used today stays (a second app runs its own).
    const old = new Date(Date.now() - 2 * 86400 * 1000);
    for (const name of [
      'tail_ffffffffffffffff.py',
      'bridge_ffffffffffffffff.py',
      'tail_eeeeeeeeeeeeeeee.py',
    ])
      writeFileSync(`${folder}/${name}`, '# another version\n');
    utimesSync(`${folder}/tail_ffffffffffffffff.py`, old, old);
    utimesSync(`${folder}/bridge_ffffffffffffffff.py`, old, old);
    rmSync(`${folder}/${copy}`);
    await bridgePath('real-2');
    const left = readdirSync(folder)
      .filter(name => name.endsWith('.py'))
      .sort();
    assert.deepEqual(
      left,
      [path.split('/').pop(), copy, 'tail_eeeeeeeeeeeeeeee.py'].sort()
    );
  } finally {
    rmSync(state, { recursive: true, force: true });
  }
});
