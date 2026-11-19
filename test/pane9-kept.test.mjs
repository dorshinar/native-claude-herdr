// tools/test.sh node test/pane9-kept.test.mjs
// The pane's own notes of a conversation, beside the folder of what is kept for it:
// how its opening went (`opening-<slot>.json`, written at every opening) and what the
// `stats` command wrote (`stats-<slot>.json`). One small file each per conversation, and
// nothing ever removed them. The once-per-run look for files nobody uses takes them by
// the rule it has for a conversation's kept files: all of its files older than thirty
// days, and nothing that still names the conversation.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

import { holdClock } from './stubs/pane.mjs';

holdClock();
const { world } = await import('./robust5-world.mjs');
const { kept, keepTabRecord, sweep } = await import('../mod/kept.js');

const DAY = 24 * 3600 * 1000;

// The world of the storage tests, with `find` as the mod asks it: the files right under
// the folders it names that were not written for more than N days, by their paths.
// `app.aged(path under the mod's folder, days)` makes a file as old as that.
function files() {
  const app = world();
  const far = globalThis.__exec;
  const home = `${app.root}/data/my-claude`;
  const age = new Map(); // a file's path → when it was last written or touched
  app.home = home;
  app.aged = (name, days) =>
    age.set(`${home}/${name}`, Date.now() - days * DAY);
  app.note = (name, days) => {
    app.disk.makeFolders(home);
    app.disk.files.set(`${home}/${name}`, '{}');
    app.aged(name, days);
  };
  app.all = () =>
    [...app.disk.files.keys()]
      .filter(path => path.startsWith(`${home}/`))
      .map(path => path.slice(home.length + 1))
      .sort();
  app.find = { code: 0, asked: [] };
  globalThis.__exec = async (cmd, args, options) => {
    if (cmd === 'touch' || cmd === 'chmod')
      return { code: 0, stdout: '', stderr: '' };
    if (cmd !== 'find') return far(cmd, args, options);
    app.find.asked.push(args);
    const at = args.indexOf('-maxdepth');
    const folders = args.slice(0, at);
    assert.equal(args[at + 1], '1', 'the files right under each folder');
    const days = Number(args[args.indexOf('-mtime') + 1]);
    const old = [...app.disk.files.keys()].filter(
      path =>
        folders.includes(path.slice(0, path.lastIndexOf('/'))) &&
        Date.now() - (age.get(path) ?? Date.now()) > days * DAY
    );
    return {
      code: app.find.code,
      stdout: old.map(path => `${path}\n`).join(''),
      stderr: '',
    };
  };
  return app;
}

// What earlier runs left of these conversations: a draft and what was pasted, forty days old.
async function left(app, slots) {
  for (const slot of slots) {
    kept.of(slot).draft.set(`a draft of ${slot}`);
    kept.of(slot).pastes.set('[[1,"pasted"]]');
  }
  await app.settled();
  for (const slot of slots)
    for (const kind of ['draft', 'pastes'])
      app.aged(`kept/${kind}-${slot}`, 40);
  app.restart();
}

test("the notes of a conversation's opening and its stats go with its files: all older than thirty days, and nothing names the conversation", async () => {
  const app = files();
  try {
    await left(app, ['gone', 'of-a-tab', 'of-a-daemon', 'fresh-note']);
    for (const slot of [
      'gone',
      'of-a-tab',
      'of-a-daemon',
      'fresh-note',
      'notes-only',
    ]) {
      app.note(`opening-${slot}.json`, 40);
      app.note(`stats-${slot}.json`, 40);
    }
    keepTabRecord('B', { slot: 'of-a-tab', cwd: '/w', machine: null });
    // One of its files is newer: the conversation was opened three days ago.
    app.aged('opening-fresh-note.json', 3);
    // What is no note of a conversation stays, whatever its age.
    app.note('copies.json', 400);
    app.note('store.json', 400);
    app.note('pic-1700000000000-x.png', 400);

    await sweep(() => ['of-a-daemon']);
    const gone = name => !app.all().includes(name);
    for (const slot of ['gone', 'notes-only']) {
      assert.ok(gone(`opening-${slot}.json`), `opening-${slot}.json`);
      assert.ok(gone(`stats-${slot}.json`), `stats-${slot}.json`);
    }
    assert.ok(
      gone('kept/draft-gone') && gone('kept/pastes-gone'),
      'with its kept files'
    );
    for (const slot of ['of-a-tab', 'of-a-daemon', 'fresh-note'])
      for (const name of [
        `opening-${slot}.json`,
        `stats-${slot}.json`,
        `kept/draft-${slot}`,
        `kept/pastes-${slot}`,
      ])
        assert.ok(!gone(name), `${name} stays`);
    for (const name of ['copies.json', 'store.json', 'pic-1700000000000-x.png'])
      assert.ok(!gone(name), `${name} is no conversation's note`);
    // One question to `find`, of both folders, the files right under them.
    assert.deepEqual(app.find.asked, [
      [
        `${app.home}/kept`,
        app.home,
        '-maxdepth',
        '1',
        '-type',
        'f',
        '-mtime',
        '+30',
      ],
    ]);
  } finally {
    app.over();
  }
});

test('a note alone that is newer keeps the old kept files of its conversation, and the other way round', async () => {
  const app = files();
  try {
    await left(app, ['opened-lately', 'typed-lately']);
    app.note('opening-opened-lately.json', 2);
    app.note('stats-typed-lately.json', 40);
    app.aged('kept/draft-typed-lately', 2);
    await sweep(() => []);
    assert.deepEqual(app.all(), [
      'kept/draft-opened-lately',
      'kept/draft-typed-lately',
      'kept/pastes-opened-lately',
      'kept/pastes-typed-lately',
      'opening-opened-lately.json',
      'stats-typed-lately.json',
    ]);
  } finally {
    app.over();
  }
});

test("nothing is removed where the files' ages cannot be asked", async () => {
  const app = files();
  try {
    await left(app, ['gone']);
    app.note('opening-gone.json', 40);
    app.find.code = 1;
    await sweep(() => []);
    assert.deepEqual(app.all(), [
      'kept/draft-gone',
      'kept/pastes-gone',
      'opening-gone.json',
    ]);
  } finally {
    app.over();
  }
});
