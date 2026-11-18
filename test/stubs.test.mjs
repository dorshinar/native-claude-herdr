// The stand-ins for the app's kit: a test that draws with them must fail where the app
// would throw, so they take the kit's names and no others.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { anything, chain } from './stubs/chain.mjs';
import { DECLARATIONS, kitNames, namesIn } from './stubs/kit-names.mjs';
import { element, maker } from './stubs/tree.mjs';

test('a call by a name the kit does not have throws, on either stand-in', () => {
  for (const [what, div, Text] of [
    ['chain', chain(), chain()],
    ['tree', maker('div'), maker('TextView')],
  ]) {
    div()
      .id('a')
      .on_click(() => {})
      .child('words');
    Text.markdown('id', 'words').selectable();
    assert.throws(
      () =>
        div()
          .id('a')
          .on_clik(() => {}),
      /\.on_clik\(…\) is not in the kit/,
      what
    );
    assert.throws(() => div().when(true, el => el.chld('x')), /\.chld\(/, what);
    assert.throws(() => Text.markdwn('id', 'words'), /\.markdwn\(/, what);
  }
  // What `when` is not given to run is not looked at, as in the app.
  chain()().when(false, el => el.chld('x'));
  element('div').when(false, el => el.chld('x'));
});

test('a name read and never called is not an error: colours, sizes, an event field', () => {
  const window = chain();
  assert.equal(`${window.viewport_size().width}`, '');
  assert.equal(`${chain().anything_at_all}`, '');
});

test("what stands in for the pane's own parts takes any call", () => {
  const v = anything();
  v.toggle('row').whatever();
});

test("the names kept for the stand-ins are the ones in the kit's declarations", t => {
  if (!fs.existsSync(DECLARATIONS))
    return t.skip(
      'ref/gpui-kit.d.ts is not here: the app writes it, it is not checked in'
    );
  const theirs = new Set(namesIn(fs.readFileSync(DECLARATIONS, 'utf8')));
  const ours = [...kitNames()];
  const said = 'run `node test/stubs/kit-names.mjs` after an update of the app';
  assert.deepEqual(
    [...theirs].filter(name => !kitNames().has(name)),
    [],
    `names of the kit the list lacks: ${said}`
  );
  assert.deepEqual(
    ours.filter(name => !theirs.has(name)),
    [],
    `names the kit does not have: ${said}`
  );
});

test("the kit's names are read from its declarations: members and exports, not parameters", () => {
  const names = namesIn(`
    declare module "gpui-kit" {
      /** A comment that says on_clik(handler: x): y; */
      export interface NativeElement {
        child<Self extends Element>(this: Self, child: Element | string): Self;
        on_click(handler: (event: ClickEvent, cx: Context) => void): this;
        readonly width?: number;
        key: "a: b" | 'c(d)';
      }
      export function list(
        count: number,
        render: (range: { start: number }) => Element[]
      ): NativeElement;
      export const TextView: { markdown(id: string, markdown: string): Element; new: () => Element };
    }
    declare module "fs/promises" {
      export function readFile(path: string): Promise<string>;
    }
  `);
  assert.deepEqual(names, [
    'TextView',
    'child',
    'key',
    'list',
    'markdown',
    'new',
    'on_click',
    'start',
    'width',
  ]);
});
