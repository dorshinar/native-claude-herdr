// tools/test.sh node test/keys7-clipboard.test.mjs
// What the Mac's clipboard script says and how the pane reads it. The script printed one
// path a line, so a copied file whose path holds a line break read as two files, and the
// second one (any path the name spells) was attached. It prints JSON now, and the pane
// reads that; the lines of a script of an earlier build are still read.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const { parseClipboard } = await import('../mod/input.js');

const TWO = '/Users/x/notes\nfile\t/Users/x/.ssh/id_ed25519';

// clipboard.jxa's `run`, with a pasteboard of the test's in place of the Mac's: `files`
// are the copied files' paths; `png`: it holds a picture, which is written where asked.
function script({ files = [], png = false } = {}) {
  const source = fs.readFileSync(
    new URL('../mod/clipboard.jxa', import.meta.url),
    'utf8'
  );
  const written = [];
  const nil = { isNil: () => true };
  const pasteboard = {
    readObjectsForClassesOptions: () => ({
      isNil: () => false,
      count: files.length,
      objectAtIndex: i => ({ path: files[i] }),
    }),
    dataForType: type =>
      png && type === 'public.png'
        ? {
            isNil: () => false,
            writeToFileAtomically: path => written.push(path) > 0,
          }
        : nil,
  };
  const context = {
    ObjC: { import() {}, unwrap: value => value },
    $: {
      NSPasteboard: {
        generalPasteboard: pasteboard,
        pasteboardWithName: () => pasteboard,
      },
      NSDictionary: { dictionaryWithObjectForKey: () => ({}), dictionary: {} },
      NSArray: { arrayWithObject: one => [one] },
      NSURL: {},
      NSBitmapImageRep: { imageRepWithData: () => nil },
      NSBitmapImageFileTypePNG: 4,
    },
  };
  const run = vm.runInNewContext(`${source}\nrun`, context);
  return { run, written };
}

test('a copied file whose path holds a line break is one file, from the script to the pane', () => {
  const { run } = script({ files: [TWO, '/Users/x/b.txt'] });
  assert.deepEqual(parseClipboard(run(['/app/paste.png'])), [
    { kind: 'file', path: TWO },
    { kind: 'file', path: '/Users/x/b.txt' },
  ]);
});

test('a copied picture is written where the pane asked and named in the same form', () => {
  const { run, written } = script({ png: true });
  assert.deepEqual(parseClipboard(run(['/app/data/paste 1.png'])), [
    { kind: 'image', path: '/app/data/paste 1.png' },
  ]);
  assert.deepEqual(written, ['/app/data/paste 1.png']);
  // Nothing but text in the clipboard: nothing.
  assert.deepEqual(parseClipboard(script().run(['/app/paste.png'])), []);
});

test('parseClipboard: the JSON list, entry by entry: only files and pictures that have a path', () => {
  const said = JSON.stringify([
    { kind: 'image', path: '/tmp/a b.png' },
    { kind: 'file', path: TWO },
    { kind: 'other', path: '/z' },
    { kind: 'file', path: '' },
    { kind: 'file' },
    { kind: 'file', path: 7 },
    null,
    'file\t/y',
  ]);
  assert.deepEqual(parseClipboard(`${said}\n`), [
    { kind: 'image', path: '/tmp/a b.png' },
    { kind: 'file', path: TWO },
  ]);
  // What is no list, or cut short, names nothing.
  assert.deepEqual(parseClipboard('[{"kind":"file","path":"/x'), []);
  assert.deepEqual(parseClipboard('{"kind":"file","path":"/x"}'), []);
  assert.deepEqual(parseClipboard(''), []);
});

test('parseClipboard: the lines of a script of an earlier build are still read', () => {
  assert.deepEqual(
    parseClipboard(
      'image\t/tmp/a b.png\r\nfile\t/x/y\nnoise\nother\t/z\nfile\t\n'
    ),
    [
      { kind: 'image', path: '/tmp/a b.png' },
      { kind: 'file', path: '/x/y' },
    ]
  );
});
