// The names the app's kit has: every function it exports and every member of what those
// give back, as its declarations (ref/gpui-kit.d.ts) say them. The stand-ins refuse a call
// by any other name, so `.on_clik(…)` fails a test here as it would throw in the app.
//
// The declarations are written by the app into every folder that imports the kit and are
// not checked in (22 000 lines, rewritten at every run), so the names are kept beside this
// file, one per line. After an update of the app: `node test/stubs/kit-names.mjs` writes
// them again; a test says when the two differ.
import fs from 'node:fs';

const LIST = new URL('./kit-names.txt', import.meta.url);
export const DECLARATIONS = new URL('../../ref/gpui-kit.d.ts', import.meta.url);

// The modules a mod draws with. The rest of the file is node's own (fs, path, …).
const MODULES = ['gpui-kit', 'gpui-base'];

const blank = s => s.replace(/[^\n]/g, ' ');

// The names in a declarations file: `export function x`, `export const X`, and inside any
// `{ … }` every member (`x(…)`, `x<T>(…)`, `x: …`, `x?: …`). A parameter is not a member:
// it sits inside parentheses.
export function namesIn(text) {
  const names = new Set();
  const plain = text
    .replace(/\/\*[\s\S]*?\*\//g, blank)
    .replace(/\/\/[^\n]*/g, blank)
    .replace(/"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`/g, s =>
      s.length > 2 ? `"${'_'.repeat(s.length - 2)}"` : s
    );
  for (const module of MODULES) {
    const at = text.indexOf(`declare module "${module}" {`);
    if (at < 0) continue;
    const words = plain.slice(at).match(/[A-Za-z_$][\w$]*|[^\sA-Za-z_$]/g);
    const open = [];
    let before = '';
    for (let i = words.indexOf('{'); i < words.length; i += 1) {
      const word = words[i];
      if (word === '{' || word === '(' || word === '[') open.push(word);
      else if (word === '}' || word === ')' || word === ']') {
        open.pop();
        if (!open.length) break;
      } else if (/^[A-Za-z_$]/.test(word)) {
        const after = words[i + 1] === '?' ? words[i + 2] : words[i + 1];
        const exported = before === 'function' || before === 'const' || before === 'class';
        const member =
          open.length > 1 &&
          open[open.length - 1] === '{' &&
          (after === '(' || after === '<' || after === ':') &&
          (before === '{' || before === ';' || before === ',');
        if (exported || member) names.add(word);
        if (word === 'readonly') continue;
      }
      before = word;
    }
  }
  return [...names].sort();
}

let known = null;
export function kitNames() {
  known ??= new Set(fs.readFileSync(LIST, 'utf8').split('\n').filter(Boolean));
  return known;
}

// Called by the stand-ins for every call made on them.
export function mustExist(name) {
  if (name && !kitNames().has(name))
    throw new TypeError(`.${name}(…) is not in the kit (ref/gpui-kit.d.ts)`);
}

// What the kit takes for the calls a drawing is made of, as its declarations say it: a
// child is an element, a view or a text, never nothing; an id is a name. Called by the
// stand-ins with each call's arguments: the app throws there, in the middle of a frame.
const nothing = value => value === null || value === undefined;
export function mustTake(name, args) {
  if (name === 'child' && nothing(args[0]))
    throw new TypeError(`.child(${args[0]}): the kit takes an element, a view or a text`);
  if (name === 'children' && [...(args[0] ?? [null])].some(nothing))
    throw new TypeError('.children(…) with nothing among them: the kit takes elements, views and texts');
  if (name === 'id' && (typeof args[0] !== 'string' || !args[0]))
    throw new TypeError(`.id(${JSON.stringify(args[0])}): the kit takes a name`);
}

// `when`'s branch must give back the element it was given: the kit goes on with what it
// returns.
export function mustReturn(given, returned) {
  if (returned !== given)
    throw new TypeError('.when(…): its branch must return the element it was given');
}

if (
  process.argv[1] &&
  import.meta.url === new URL(`file://${process.argv[1]}`).href
) {
  const names = namesIn(fs.readFileSync(DECLARATIONS, 'utf8'));
  fs.writeFileSync(LIST, `${names.join('\n')}\n`);
  console.log(`${names.length} names written to ${LIST.pathname}`);
}
