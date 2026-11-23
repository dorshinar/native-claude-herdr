// A Mac for a test: the app's window says "macos", the programs a pane asks of this
// computer are stand-ins, and (`onMac`) a real pane stands on it whose clipboard script
// (mod/clipboard.jxa, run by `osascript`) answers when the test lets it. On a Mac a paste
// is in the box only once that script has answered: every state between the key and the
// landing exists there alone.
// The one place for it. It was written out in eight test files, and what one of them
// learned the others did not: a read makes a real folder before it asks its script, so
// a script may be asked some real time after its key, and one asked late was answered
// in place of a later paste's (`paste` waits for it where it can be asked, `asked` says
// when every one was).
// Import a register module first (as for pane.mjs); a test that counts its seconds
// holds the clock (pane.mjs `holdClock`).
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';

import { farSide } from './far.mjs';
import { letGo, realPane, settled } from './pane.mjs';

// The Mac itself, with no pane: the window's platform, and what stands in for its
// programs (`exec`). It ends with the test.
//   lost   the programs whose call never answers (the app dropped it), by name
//   held   the clipboard's script answers when the test lets it: each asking of it
//          waits in `runs` ({ args, resolve, reject }, oldest first)
//   home   the app's home is a folder of the test's own, gone with the test
//   rest   who answers every other program (a far side's `exec`: far.mjs); without
//          one each answers at once, with nothing
// (A far side made after this takes its place: the Mac's programs are then that far
// side's to answer, and `commands` hears of none.)
// Answers { commands, runs, home, ends }: every program asked, by name, in order; the
// script's askings that wait; the home; what else is to end with the test, before the
// Mac does (a function each).
export function aMac(
  t,
  { lost = [], held = false, home = false, rest = null } = {}
) {
  const never = new Set(lost);
  const mac = {
    commands: [],
    runs: [],
    scripts: 0, // how often the clipboard's script was asked
    home: home ? mkdtempSync(`${tmpdir()}/mc-mac-`) : null,
    ends: [],
  };
  globalThis.__window = { platform: 'macos', active: true };
  if (mac.home) globalThis.__appHome = mac.home;
  globalThis.__exec = (cmd, args, options) => {
    mac.commands.push(cmd);
    if (cmd === 'osascript') mac.scripts += 1;
    if (never.has(cmd)) return new Promise(() => {});
    if (held && cmd === 'osascript')
      return new Promise((resolve, reject) =>
        mac.runs.push({ args, resolve, reject })
      );
    return rest
      ? rest(cmd, args, options)
      : Promise.resolve({ stdout: '', stderr: '', code: 0 });
  };
  t.after(() => {
    for (const end of mac.ends) end();
    if (mac.home) {
      rmSync(mac.home, { recursive: true, force: true });
      globalThis.__appHome = undefined;
    }
    globalThis.__window = undefined;
    globalThis.__exec = rest ?? undefined;
  });
  return mac;
}

// A real pane on a Mac, at rest, its box with the keyboard. The clipboard's script
// answers when the test lets it (`lands`, `answer`), unless `lost` is given: then the
// script is a program like any other, and those named never answer ('osascript', 'cp',
// 'sips'; 'mkdir': the folder the pane keeps pictures in).
//   far    the far side (far.mjs `farSide`), made before the pane
//   pane   what `realPane` takes: a recording to stand in (`fixture`, `until`)
// Answers the Mac (`aMac`) with the pane on it: { v, cx, c, side } and what a person
// does there, below. A test file adds what is its own (its cards, its doors).
export async function onMac(t, { far = {}, pane = {}, lost = null } = {}) {
  const side = farSide(far);
  const mac = aMac(t, {
    lost: lost ?? [],
    held: !lost,
    home: true,
    rest: globalThis.__exec,
  });
  const { keysOn } = await import('../../mod/commands.js');
  const { v, cx } = await realPane(pane);
  mac.ends.push(() => v.session.close());
  if (lost?.includes('mkdir')) {
    // (After the pane was made: what it keeps of its box is read and written as ever.)
    globalThis.__disk = {
      covers: path => path === `${mac.home}/data/my-claude`,
      mkdir: () => new Promise(() => mac.commands.push('mkdir')),
    };
    mac.ends.push(() => (globalThis.__disk = undefined));
  }
  const c = v.composer;
  c.prompts = [];
  c.input.focus();
  cx.read_from_clipboard = () => cx.clipboard;
  const key = keysOn('box', 'macos').find(k => k.keystroke === 'cmd-v');
  const keys = text => {
    c.input.replace(text);
    c.input.say('change', {});
  };
  let keyed = 0; // pastes keyed (`asked`)
  return Object.assign(mac, {
    v,
    cx,
    c,
    side,
    // ⌘V with `text` on the clipboard ('': a picture or copied files, no text). Its
    // script is asked before the test goes on, where it can be: one keyed behind a
    // paste that is still being read is asked once that one landed.
    async paste(text) {
      keyed += 1;
      cx.clipboard = text;
      key.run(v, cx);
      await settled();
      if (lost) return;
      for (
        let i = 0;
        i < 500 && mac.scripts < keyed && !mac.runs.length;
        i += 1
      )
        await settled();
      assert.ok(c.pasting, 'a paste is under way');
      assert.ok(
        mac.scripts === keyed || mac.runs.length,
        'its script was asked, or it waits behind one that is being read'
      );
    },
    // Every paste keyed so far has asked its script. A read makes a real folder first
    // (`fs.mkdir`), so the script of a paste keyed behind another is asked some real
    // time after the first is over, and after its own deadline too where the test let
    // thirteen seconds pass at once: left in `runs`, it was answered in place of a
    // later paste's, whose read then got '' (a walk failed about once in a hundred
    // seeds, on another seed each run).
    async asked() {
      for (let i = 0; i < 5000 && mac.scripts < keyed; i += 1) await settled();
      assert.equal(mac.scripts, keyed, 'every paste asked its script');
    },
    // The script answers (`out`: what it prints; an Error: it fails), oldest asking
    // first: the read is over.
    async answer(out = '') {
      // (The script of a paste is asked once the folder for its picture is there, and
      // the one of a second paste once the first landed.)
      for (let i = 0; i < 500 && !mac.runs.length; i += 1) await settled();
      const run = mac.runs.shift();
      if (out instanceof Error) run.reject(out);
      else run.resolve({ code: 0, stdout: out, stderr: '' });
      await settled();
    },
    // …and the paste lands: all that waited for it is done.
    async lands(out = '') {
      await mac.answer(out);
      // (While another paste is still being read, a key that waits has not ended.)
      if (!c.pasting) await cx.settle();
    },
    // Time passes, the script still silent.
    async passes(ms) {
      cx.elapse(ms);
      await settled();
    },
    // The pane's clock, a second at a time: it is what ends a call that has no answer.
    async seconds(n) {
      for (let i = 0; i < n; i += 1) await mac.passes(1000);
    },
    // The box's text set by the person (all selected and typed over), the cursor at its end.
    put(text) {
      c.setValue(text);
      c.setRange({ start: text.length, end: text.length });
      c.changed(cx, { person: true });
    },
    // Letters typed in the box: the kit puts each in at the cursor and says so.
    type(text) {
      for (const ch of text) keys(ch);
    },
    // The box's own Enter goes down: its line break at the cursor, then "submit".
    async enterDown() {
      keys('\n');
      c.input.say('submit', {});
      await settled();
    },
    // …and is let go, as a person's is.
    async enter() {
      await mac.enterDown();
      letGo(v, cx, 'enter');
    },
  });
}
