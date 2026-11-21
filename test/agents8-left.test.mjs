// tools/test.sh node test/agents8-left.test.mjs
// 6A3, and the same shape in two more places: a file the mod writes under the app's
// data/my-claude for one call, which that call removes when it is done. The app drops
// the calls of a pane that closes, and of every copy when the mod's files are saved:
// nothing after them runs, and the file stayed for good. Three kinds:
// - "core-<id>.json": a request to herdr-core too long for one argument (agent.js `core`);
// - "command-<id>.json": a command too long for one (transport.js `sendTo`): a long message;
// - "….part": the helper's source on its way to a machine (transport.js `bring`).
// They go once they are ten minutes old, when a pane begins (mod/kept.js `sweepLeft`).
// The first test leaves them by the mod's own writers, in a real folder, and asks the
// real `find` for their age.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { after } from 'node:test';

import { holdClock, until } from './stubs/pane.mjs';

const wall = Date.now; // the machine's own clock: files are as old as it says
const clock = holdClock();
const { turns, world } = await import('./robust5-world.mjs');
const { Caretaker } = await import('../mod/agent.js');
const { LEFT_AGAIN_MS, keptAnew, sweepLeft } = await import('../mod/kept.js');
const { bridgePath, sendTo } = await import('../mod/transport.js');

const MINUTE = 60000;

test('6A3: what a dropped call left behind (a long request to herdr-core, a long command, the helper on its way) goes once it is ten minutes old; what is younger, and every other file, stays', async () => {
  const home = mkdtempSync(join(tmpdir(), 'mc-agents8-left-'));
  after(() => rmSync(home, { recursive: true, force: true }));
  const folder = join(home, 'data', 'my-claude');
  const before = {
    home: globalThis.__appHome,
    exec: globalThis.__exec,
    disk: globalThis.__disk,
  };
  globalThis.__appHome = home;
  globalThis.__disk = undefined; // (the app's fs is this machine's, under that folder)
  keptAnew(true);
  const finds = [];
  let findCode = null; // (null: as `find` itself says)
  globalThis.__exec = (program, args) => {
    if (program === 'find') {
      finds.push(args);
      return new Promise(resolve =>
        execFile('find', args, { timeout: 20000 }, (error, stdout, stderr) =>
          resolve({ code: findCode ?? (error ? 1 : 0), stdout, stderr })
        )
      );
    }
    // Where the helper is on this computer: nowhere yet, and its folder is this one.
    if (program === 'python3' && args[1] === '-c' && args.length === 4)
      return Promise.resolve({
        code: 0,
        stdout: `\n\n${home}/state\n`,
        stderr: '',
      });
    // Every other call is one the app dropped: nothing comes back from it.
    return new Promise(() => {});
  };
  const names = () => readdirSync(folder).sort();
  const aged = (name, minutes) => {
    const at = new Date(wall() - minutes * MINUTE);
    utimesSync(join(folder, name), at, at);
  };
  // The mod's own writers, each cut off before its call came back.
  const leave = async count => {
    void new Caretaker()
      .core('doc.set', {
        name: 'herdr-app',
        value: { spaces: [], pad: 'x'.repeat(40000) },
        version: 1,
      })
      .catch(() => {});
    void sendTo(null, 'slot', { op: 'user', text: 'm'.repeat(60000) }).catch(
      () => {}
    );
    void bridgePath(null).catch(() => {});
    // (Written: there, and with what it holds. A file is there by its name before its
    // bytes are: aged then, the write that landed afterwards made it new again, and the
    // sweep left it. On a slow disk now and then; under an OS sandbox at every run.)
    await until(`${count} files were written`, () => {
      try {
        return (
          names().length === count &&
          names().every(name => name === 'kept' || statSync(join(folder, name)).size > 0)
        );
      } catch {
        return false;
      }
    });
  };
  try {
    await leave(4);
    const left = names();
    const SHAPES = [
      /^bridge_[0-9a-f]{16}\.[0-9a-f]{8}\.part$/,
      /^command-[0-9a-f]{8}-[0-9a-f]{4}\.json$/,
      /^core-[0-9a-f]{8}-[0-9a-f]{4}\.json$/,
      /^tail_[0-9a-f]{16}\.[0-9a-f]{8}\.part$/,
    ];
    // (The three kinds, as their writers name them.)
    left.forEach((name, i) => assert.match(name, SHAPES[i]));
    for (const name of left) aged(name, 30);
    // What else is in that folder, as old: none of it is a call's file.
    const others = [
      'copies.json',
      'store.json',
      'opening-t.json',
      'stats-t.json',
      // (Of a conversation whose name begins like a call's file: by its start alone.)
      'opening-core-t.json',
      'stats-command-x.json',
      'pic-1700000000000-a.png',
      'blob-0123456789abcdef0123.png',
      'core-notes.txt',
    ];
    for (const name of others) {
      writeFileSync(join(folder, name), 'kept');
      aged(name, 30);
    }
    mkdirSync(join(folder, 'kept'));
    writeFileSync(join(folder, 'kept', 'draft-t'), 'a draft');
    // A picture that was on its way to its place when its pane closed.
    writeFileSync(join(folder, 'blob-0123.png.89abcdef.part'), 'half');
    aged('blob-0123.png.89abcdef.part', 30);
    // And the same three again, written a moment ago: calls that may still be out.
    // (A minute on: until then the helper that is on its way is the one an asking waits
    // for, and nothing is written for it again: transport.js `underWay`.)
    clock.now += MINUTE;
    await leave(4 + others.length + 2 + 4);
    const young = names().filter(
      name => !left.includes(name) && /^(core|command)-.*json$|part$/.test(name)
    );
    assert.equal(young.length, 5);
    aged('blob-0123.png.89abcdef.part', 30);
    const fresh = young.filter(name => !name.startsWith('blob-'));
    // Nine minutes: a command for another machine may wait four for its helper.
    aged(fresh[0], 9);

    await sweepLeft();
    assert.deepEqual(names(), [...fresh, ...others, 'kept'].sort());
    assert.deepEqual(readdirSync(join(folder, 'kept')), ['draft-t']);
    assert.equal(finds.length, 1, 'one look');
    // (At the files right in that folder: what is kept under it is not walked through.)
    assert.deepEqual(
      finds[0].filter(arg => arg.startsWith('-')),
      ['-maxdepth', '-type', '-mmin']
    );

    // Not again within the minute, however many panes begin.
    for (const name of fresh) aged(name, 30);
    await sweepLeft();
    assert.equal(finds.length, 1);
    assert.deepEqual(names(), [...fresh, ...others, 'kept'].sort());
    // A `find` that fails says nothing of any file's age: nothing goes.
    clock.now += MINUTE;
    findCode = 1;
    await sweepLeft();
    assert.equal(finds.length, 2);
    assert.deepEqual(names(), [...fresh, ...others, 'kept'].sort());
    clock.now += MINUTE;
    findCode = null;
    await sweepLeft();
    assert.deepEqual(names(), [...others, 'kept'].sort());
    // Nothing of theirs is there: no process is started to look.
    clock.now += MINUTE;
    await sweepLeft();
    assert.equal(finds.length, 3);
  } finally {
    globalThis.__appHome = before.home;
    globalThis.__exec = before.exec;
    globalThis.__disk = before.disk;
    keptAnew(false);
  }
});

test('6A3: a pane that begins looks for them: at once, and eleven minutes later for what the copies before it left', async () => {
  const app = world();
  try {
    const far = globalThis.__exec;
    const age = new Map(); // a file's name → how many minutes old it is
    globalThis.__exec = async (program, args, options) => {
      if (program !== 'find' || !args.includes('-mmin'))
        return far(program, args, options);
      const more = Number(args[args.indexOf('-mmin') + 1]);
      return {
        code: 0,
        stdout: [...age]
          .filter(([, minutes]) => minutes > more)
          .map(([name]) => `${args[0]}/${name}\n`)
          .join(''),
        stderr: '',
      };
    };
    const folder = `${app.root}/data/my-claude`;
    const put = (name, minutes) => {
      app.disk.makeFolders(folder);
      app.disk.files.set(`${folder}/${name}`, 'x');
      age.set(name, minutes);
    };
    const there = name => app.disk.files.has(`${folder}/${name}`);
    put('core-0123-4567-89ab.json', 30);
    put('command-0123-4567-89ab.json', 0);
    put('copies.json', 30);
    const a = await app.pane(app.copy({ slot: 'own-slot', cwd: '/w' }), 'A');
    await turns();
    assert.equal(there('core-0123-4567-89ab.json'), false);
    assert.equal(there('command-0123-4567-89ab.json'), true);
    // What the mod's reload cut off, a moment before this pane began, has come of age.
    age.set('command-0123-4567-89ab.json', 11);
    a.copy.run(() => a.cx.elapse(LEFT_AGAIN_MS - MINUTE));
    await turns();
    assert.equal(there('command-0123-4567-89ab.json'), true, 'not before');
    a.copy.run(() => a.cx.elapse(MINUTE));
    await turns();
    assert.equal(there('command-0123-4567-89ab.json'), false);
    assert.equal(there('copies.json'), true);
  } finally {
    app.over();
  }
});

test('6A3: a pane that shows a recording looks for nothing', async () => {
  const app = world();
  try {
    const far = globalThis.__exec;
    let finds = 0;
    globalThis.__exec = async (program, args, options) => {
      if (program === 'find' && args.includes('-mmin')) finds += 1;
      return far(program, args, options);
    };
    const folder = `${app.root}/data/my-claude`;
    app.disk.makeFolders(folder);
    app.disk.files.set(`${folder}/core-0123-4567-89ab.json`, 'x');
    const a = await app.pane(
      app.copy({ fixture: '/nowhere/recorded.jsonl' }),
      'A'
    );
    a.copy.run(() => a.cx.elapse(LEFT_AGAIN_MS));
    await turns();
    assert.equal(finds, 0);
  } finally {
    app.over();
  }
});
