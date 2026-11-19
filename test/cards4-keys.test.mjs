// Where the keyboard is, and which keys count: one function gives a place its keys from
// the table; an Enter that was down in the box when a card or a list of choices took the
// keyboard answers nothing; a click on the transcript leaves the keyboard with the pane.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { holdClock } from './stubs/pane.mjs';
import { element, elements } from './stubs/tree.mjs';

holdClock();

const commands = await import('../mod/commands.js');

const source = name =>
  fs.readFileSync(new URL(`../mod/${name}`, import.meta.url), 'utf8');

// -- one function for a place's keys ------------------------------------------------------------------

test("a place's keys do what the table says, each action once, through one function for the box and the find bar", () => {
  const { keyedOn, keysOn } = commands;
  assert.equal(typeof keyedOn, 'function');
  for (const place of ['box', 'list', 'find']) {
    const el = keyedOn(element('div'), place, 'linux', {});
    const taken = elements(el)[0]
      .calls.filter(([name]) => name === 'on_action')
      .map(([, args]) => args[0]);
    const named = [...new Set(keysOn(place, 'linux').map(k => k.action))];
    assert.ok(named.length > 0, place);
    assert.deepEqual(taken, named, place);
  }
  // What a key's action then does is the table's `run`, given the pane.
  const pane = { scrolled: [], scrollKey: what => pane.scrolled.push(what) };
  const box = keyedOn(element('div'), 'box', 'linux', pane);
  const [, [, prev]] = elements(box)[0].calls.find(
    ([name, args]) =>
      name === 'on_action' && args[0] === 'my_claude_scroll_prev'
  );
  prev({}, {});
  assert.deepEqual(pane.scrolled, ['prev']);
  // Neither place keeps a copy of it.
  for (const file of ['composer.js', 'findbar.js']) {
    assert.doesNotMatch(source(file), /^function keyed\(/m, file);
    assert.match(source(file), /keyedOn\(/, file);
  }
});
