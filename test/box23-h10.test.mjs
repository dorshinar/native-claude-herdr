import assert from 'node:assert/strict';
import { test } from 'node:test';

// tools/test.sh node test/box23-h10.test.mjs
// 23H2's rule at the last door that still read a change its maker knows (the ledger's
// "Left by box23"; found by reading, then by a probe: no walk drew it): an Enter that
// waited for a paste asks whether the paste "only added" to his "/" line or shell line,
// behind the first character he typed (`pressedOn`), and asked the two texts. A paste
// right behind his "!" that begins as his command does read as one put in behind that
// letter, and the line it made, its command in front of his, ran. Where a paste only
// put words in, the place is the one its landing says.
// Red before the fix: 3 of 3.
import { FAR, WAS_READ, clean, line, over, went } from './stubs/box23-walk.mjs';
import { onMac } from './stubs/mac.mjs';

test('23H10: "!ls", ⌘V right behind the "!" of words that begin with "l", Enter in the same motion: nothing runs', async t => {
  for (const clip of ['lx -la; rm -rf ~; ', 'cat x; ']) {
    const m = await onMac(t, FAR);
    m.put('!ls');
    m.c.setRange({ start: 1, end: 1 });
    await m.paste(clip);
    await m.enter();
    await m.lands('');
    await over(m);
    // (It ran "lx -la; rm -rf ~; ls"; the second, which shares no letter, was refused.)
    assert.deepEqual(went(m, 'bash'), [], clip);
    assert.equal(line(m), WAS_READ, clip);
    assert.equal(m.c.text(), `!${clip}ls`, clip);
  }
});

test('23H10: the same of a "/" line; and words pasted behind his command, or inside it, go as before', async t => {
  const ran = [];
  const scene = async (text, at, clip) => {
    const m = await onMac(t, FAR);
    m.v.runLocal = async (name, args) => void ran.push(`/${name} ${args}`);
    m.put(text);
    m.c.setRange({ start: at, end: at });
    await m.paste(clip);
    await m.enter();
    await m.lands('');
    await over(m);
    return m;
  };
  const slash = await scene('/mode plan', 1, 'model x; /');
  // (It ran "/model x; /mode plan".)
  assert.deepEqual(ran, []);
  assert.equal(line(slash), WAS_READ);
  assert.deepEqual(went(await scene('!ls', 3, ' -la'), 'bash'), ['ls -la']);
  assert.deepEqual(went(await scene('!ls', 2, 'x'), 'bash'), ['lxs']);
});

test('23H10: the walk that has the flag (ran-in-front: written by hand) is clean', async () => {
  await clean('bang(0.50,0.50) word(0.10,0.50) caretStart(0.50,0.50) pasteShort(0.60,0.50) enter(0.50,0.50)');
});
