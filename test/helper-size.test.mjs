// tools/test.sh node
// The pane's helper (bridge.py) goes to Claude's machine packed into ONE argument of a
// command (transport.js `bridgePath`), and Linux refuses an argument of 131,072 bytes
// ("Argument list too long"): past that no pane could put a new build's helper there,
// and every conversation would fail to start after that install. Until the source goes
// by file, its packed size has a limit here, with room to spare.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { deflateSync } from 'node:zlib';

const LIMIT = 131072;
const packed = name =>
  Buffer.from(deflateSync(fs.readFileSync(new URL(`../mod/${name}`, import.meta.url)))).toString('base64');

test('bridge.py, packed, stays well under what one argument may hold', () => {
  const size = packed('bridge.py').length;
  assert.ok(size < LIMIT - 8000, `${size} of ${LIMIT} bytes: send the source by file before it grows more`);
});

test('tail.py, packed, is small', () => {
  assert.ok(packed('tail.py').length < 20000);
});
