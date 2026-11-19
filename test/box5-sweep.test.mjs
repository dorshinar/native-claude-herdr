// Old copies of pictures leave the app's folder. The app's `fs/promises` has no `stat`
// (and the tests' stand-in has only what the app has), so a copy's age is read from its
// name where the pane wrote the time into it, and for the others from a note the sweep
// keeps of when it first saw each.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import nodeFs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const appFs = await import('fs/promises');
const { sweepCopies } = await import('../mod/main.js');

const DAY = 24 * 3600 * 1000;
const NOW = 1_800_000_000_000;

test("the stand-in for the app's fs/promises has what the app has, and no more", () => {
  assert.deepEqual(Object.keys(appFs).sort(), [
    'exists',
    'mkdir',
    'readFile',
    'readdir',
    'rmdir',
    'unlink',
    'writeFile',
  ]);
});

test('copies older than two weeks go: by the time in their name, or since the sweep first saw them', async () => {
  const folder = nodeFs.mkdtempSync(path.join(os.tmpdir(), 'mc-box5-sweep-'));
  const put = name => nodeFs.writeFileSync(path.join(folder, name), 'x');
  const there = () => nodeFs.readdirSync(folder).sort();
  try {
    // Named by the pane with the time they were made.
    put(`paste-${NOW - 20 * DAY}-1.png`);
    put(`paste-${NOW - 1 * DAY}-2.png`);
    put(`pic-${NOW - 15 * DAY}-3.jpg`);
    put(`pic-${NOW - 13 * DAY}-4.png`);
    // Named by what they are: a picture read from Claude's machine, a long command.
    put('blob-0123456789abcdef0123.png');
    put('command-1234-5678.json');
    put('photo.webp');
    // Not copies: the pane's own notes, an export.
    put('stats-t.json');
    put('notes.txt');
    nodeFs.mkdirSync(path.join(folder, 'exports'));
    put('exports/conversation.txt');

    await sweepCopies(folder, NOW);
    const kept = [
      'blob-0123456789abcdef0123.png',
      'command-1234-5678.json',
      'copies.json',
      'exports',
      'notes.txt',
      `paste-${NOW - 1 * DAY}-2.png`,
      'photo.webp',
      `pic-${NOW - 13 * DAY}-4.png`,
      'stats-t.json',
    ];
    assert.deepEqual(there(), kept);
    // First seen now: they have two weeks from here.
    assert.deepEqual(JSON.parse(nodeFs.readFileSync(path.join(folder, 'copies.json'), 'utf8')), {
      'blob-0123456789abcdef0123.png': NOW,
      'command-1234-5678.json': NOW,
      'photo.webp': NOW,
    });
    // A run of the app thirteen days later: one more copy, nothing old enough but by name.
    put('blob-ffff.png');
    await sweepCopies(folder, NOW + 13 * DAY);
    assert.deepEqual(
      there(),
      [...kept, 'blob-ffff.png'].filter(name => !name.startsWith('pic-')).sort()
    );
    // Two days on: what the first sweep saw is gone, and so is its note; the newer stays.
    await sweepCopies(folder, NOW + 15 * DAY);
    assert.deepEqual(there(), ['blob-ffff.png', 'copies.json', 'exports', 'notes.txt', 'stats-t.json']);
    assert.deepEqual(JSON.parse(nodeFs.readFileSync(path.join(folder, 'copies.json'), 'utf8')), {
      'blob-ffff.png': NOW + 13 * DAY,
    });
    assert.deepEqual(nodeFs.readdirSync(path.join(folder, 'exports')), ['conversation.txt']);
    // A note that cannot be read is started again; a folder that is not there is nothing to sweep.
    nodeFs.writeFileSync(path.join(folder, 'copies.json'), '[not json');
    await sweepCopies(folder, NOW + 40 * DAY);
    assert.deepEqual(there(), ['blob-ffff.png', 'copies.json', 'exports', 'notes.txt', 'stats-t.json']);
    await assert.rejects(() => sweepCopies(path.join(folder, 'none'), NOW));
  } finally {
    nodeFs.rmSync(folder, { recursive: true, force: true });
  }
});
