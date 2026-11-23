// Where the keyboard is, for one pane (`v.keyboard`). Every rule that asks goes through
// `where()`, and nothing else keeps a word of its own about it. (It was kept in several
// places, each asked by a rule that listed some of them: a digit typed in the box
// answered a card, a card that went left the keyboard nowhere, a key bound to the mode
// was refused after a click on the transcript.)
//
// A pane has five places that can hold the keyboard:
//   'box'    the text box (composer.js)
//   'field'  another text field of the pane: the find bar's, the prompt search's, a field
//            of a card's form, the name in /rename
//   'card'   the card of what Claude asks (asks.js)
//   'sheet'  what covers the transcript (sheet.js)
//   'pane'   the pane itself: it was clicked somewhere that takes no typing
// The kit says it in two ways. The card, a sheet and the pane are focus handles, which
// are asked. A text field says when it gets the keyboard and when it loses it, and its
// word does not always come: not from a field that was released, and a field that is
// drawn no more (a bar that closed, the box while the prompt search stands in for it)
// must not go on counting. So each field is made known here once, with `field`, together
// with whether it is drawn, and what it last said counts only while it is.
// Beside its own places a pane has the app's word, the pane the app calls focused: after
// a click on a text of the transcript none of the places has the keyboard (the kit's text
// takes it, for its selection) and it is nowhere else either. That is 'pane' too.
import { focused, panes, window as appWindow } from 'herdr';

import { keyedOn, keysOn } from './commands.js';
import { bound } from './keymap.js';
import { MOD } from './transport.js';

// The key contexts of the two places where the pane reads its keys as they go down
// (main.js `rootKey`, `cardKey`): the pane itself and a card. The keys the table has for
// them by name are bound there too, as the box binds its own: a chord the app binds for
// itself is never heard going down (Shift+Tab on a card moved the keyboard to the tab
// stop before, and the mode stayed), and a binding in a pane's own context comes before
// the app's.
const CONTEXTS = { pane: 'MyClaudePane', card: 'MyClaudeCard' };

// What those two places bind on a platform.
export function placeBindings(platform) {
  return Object.entries(CONTEXTS).flatMap(([place, context]) =>
    keysOn(place, platform)
      .filter(k => k.action)
      .map(k => ({ keystroke: k.keystroke, action: k.action, context }))
  );
}

// The panes of this mod that are open, and the one the mouse was last pressed in: what a
// pane cannot know alone about where the keyboard is (`named`).
const OPEN = new Set();
let pressedIn = null;

// How long after a press in the pane the app's word on it is still the press's doing.
const PRESS_MS = 500;

// How many panes of the mod are open (what `stats` writes).
export const openPanes = () => OPEN.size;

// Their views: copies of the mod share what a module holds, and one may have to find
// the copy that stands for a pane (newpane.js `copyOf`).
export const openViews = () => [...OPEN].map(keyboard => keyboard.v);

// Whether a key going down types: it has a character, it is neither Enter nor Tab, and
// neither Ctrl nor Cmd is down. Pressed where the pane takes no typing, such a key is
// meant for the field in use (composer.js `type`).
export const types = e =>
  Boolean(e.key_char) &&
  e.key !== 'enter' &&
  e.key !== 'tab' &&
  !e.modifiers?.platform &&
  !e.modifiers?.control;

// Enter pressed alone. Only that is an answer to a card or to the folder question: with
// Ctrl it is Send now (commands.js), and with any other key held it is another key, as a
// digit is. A card read Enter whatever was held with it, and Ctrl+Enter approved a call.
export const enterAlone = e =>
  e.key === 'enter' &&
  !e.modifiers?.control &&
  !e.modifiers?.platform &&
  !e.modifiers?.alt &&
  !e.modifiers?.shift;

export class Keyboard {
  constructor(view, cx) {
    this.v = view;
    this.card = cx.focus_handle();
    this.sheet = cx.focus_handle();
    this.pane = cx.focus_handle();
    // The text field that last said it has the keyboard, until it says it lost it:
    // { input, place, drawn, typed, before }.
    this.typing = null;
    this.paneId = null; // the app's name for this pane, once it is known (`known`, `pressed`)
    this.sure = false; // …and the layout document said it (`known`): no press changes it
    this.text = false; // a press in the pane left the keyboard on a text of the conversation (`onText`)
    this.pressedAt = 0; // when the mouse last went down in the pane (`pressed`)
    this.wasNamed = false; // whether the app named this pane at the last look (`came`)
    OPEN.add(this);
    // (The keymap is the app's: bound once in a run of the module, and again when the
    // app builds it anew. keymap.js.)
    bound(cx, 'places', cx => cx.bind_keys(placeBindings(appWindow()?.platform)));
  }

  // An element as one of those two places: its key context, and what the bound keys of
  // the place do there (commands.js `keyedOn`).
  keyed(place, el) {
    const act = (key, cx) => this.act(place, key, cx);
    return keyedOn(el.key_context(CONTEXTS[place]), place, appWindow()?.platform, this.v, act);
  }

  // What a key of the table is in its place ('pane', 'card') now: what its row runs
  // where the place takes its keys (`takes`), else what the row says instead, or
  // nothing (null). The one decision, by whichever door the key comes: its bound
  // action (`act`) or the key going down (`down`). (The second door had a rule of its
  // own: through a card's, a key pressed in a field of its form ran as on the card.)
  does(place, key) {
    return (this.takes(place) ? key.run : key.instead) ?? null;
  }

  // The key's bound action (commands.js `keyedOn`). It ends here either way.
  act(place, key, cx) {
    return this.does(place, key)?.(this.v, cx);
  }

  // The same key heard going down (main.js `rootKey`, `cardKey`): true where it was the
  // table's, and it goes no further then (but Esc on the pane itself, which the app
  // hears as well; a card's stays in the pane, where the pane's own handler would take
  // it a second time: the sheet closed, and then the card denied). A key
  // with no action comes by this door alone; where it is nothing in its place now, it
  // is not the pane's at all and goes on: false. (Home and End in a field, and a Linux
  // Ctrl+V there: the kit's field pastes by itself, and a paste by the pane beside it
  // would be a second one, or one into the box.)
  down(place, key, e, cx) {
    const does = this.does(place, key);
    if (!does && !key.action) return false;
    if (e.key !== 'escape' || place === 'card') cx.stop_propagation();
    does?.(this.v, cx);
    return true;
  }

  // Whether a key of a place is that place's now: one rule, asked once for a key
  // (`does`). (An action is heard by the innermost place that binds it and ends there:
  // commands.js `keyedOn`. The card's handler used to hand a key it did not take on to
  // the pane's, which asked again.) A card's: while the card itself has the keyboard.
  // Else, and the pane's own: not under a sheet nor beside a field in use; so a card's
  // key pressed on a text of the card (the kit's text has the keyboard there: `onText`)
  // is the pane's.
  // Where the place does not take it, the key is what its row says instead (commands.js
  // KEYS): Shift+Tab in a field is the field before (`fieldBefore`), a paste goes into
  // the field (`typed`), the rest is nothing there. The kit's field never gets a key the
  // pane binds around it, and none can be handed to it.
  takes(place) {
    const at = this.where();
    if (place === 'card' && at === 'card') return true;
    return Boolean(this.v.ready) && !this.v.sheet && at !== 'field';
  }

  // Shift+Tab with the keyboard in a field: to the field before it in its form, where
  // whoever made the field named one (`before`). From a form's first field, a sheet's
  // only one, the find bar's: nothing. (Not the kit's `window.focus_prev()`: seen live,
  // from /rename's field it took the keyboard to a stop outside the sheet, where
  // nothing typed landed and Esc closed nothing.)
  fieldBefore() {
    const at = this.typing;
    if (at && this.where() === 'field') at.before?.()?.focus();
  }

  // The field that has the keyboard, where it is not the box and text is typed in it
  // (not a file's view in a sheet, which only takes a selection), or null.
  typed() {
    const at = this.typing;
    return at && at.place === 'field' && at.typed && this.place() === 'field' ? at.input : null;
  }

  // The pane closed: it is asked nothing any more.
  close() {
    OPEN.delete(this);
  }

  // Which pane of the app this one is, by its machine's layout document: the one pane
  // there that this copy can be (main.js `whoAmI`). The app tells a copy nothing of its
  // pane; the document does, with no press and no Agent. It is this pane's name from
  // here on: a press names the pane the app has in front a moment later, which is
  // another where the focus moved in that moment.
  known(name) {
    this.paneId = name;
    this.sure = true;
  }

  // That name is taken back: a later read of the document has more than one pane this
  // copy can be (agent.js `findOwn`), so the one read that named it came before this
  // pane's own block was in the document, and the pane it found is another's (a second
  // pane opened with a slot another pane has), or a pane like this one was opened
  // since: no document tells those apart. From here on it is such a pane: it goes by
  // what its Agent holds, or by a press.
  unsure() {
    this.paneId = null;
    this.sure = false;
  }

  // How many other open panes of the mod go by that tab (main.js `leaves`).
  othersIn(tab) {
    return [...OPEN].filter(other => other !== this && other.v.p.tab === tab).length;
  }

  // A text field of the pane, when it is made: from here on it says when the keyboard is
  // in it. `place`: 'box' for the text box, 'field' for any other. `drawn()`: whether it
  // is on screen now. `took(cx)`, `lost(cx)`: what else happens when it gets and loses
  // the keyboard. `typed`: false where nothing is typed in it (`typed()`). `before()`:
  // the field Shift+Tab goes to from it, where there is one (`fieldBefore`).
  field(
    input,
    { place = 'field', drawn = null, took = null, lost = null, typed = true, before = null } = {}
  ) {
    input.on('focus', (_e, cx) => {
      this.typing = { input, place, drawn, typed, before };
      took?.(cx);
    });
    input.on('blur', (_e, cx) => {
      if (this.typing?.input === input) this.typing = null;
      lost?.(cx);
    });
    return input;
  }

  // A field that goes for good (a form whose card went) is released, and its word with
  // it. True when the keyboard was in it: it is nowhere now, and whoever let the field go
  // says where it goes next.
  release(input) {
    const had = this.typing?.input === input;
    if (had) this.typing = null;
    input.release();
    return had;
  }

  // Whether the keyboard is in this very field.
  holds(input) {
    const at = this.typing;
    return at?.input === input && this.place() === at.place;
  }

  // The one of the pane's own places that has the keyboard, or null. A handle's word is
  // the kit's own and comes first: with one of them focused, what a field last said is
  // the past. (What the pane draws by is this, not `where`: it asks the app nothing.)
  place() {
    if (this.card.is_focused()) return 'card';
    if (this.sheet.is_focused()) return 'sheet';
    if (this.pane.is_focused()) return 'pane';
    const at = this.typing;
    return at && (!at.drawn || at.drawn()) ? at.place : null;
  }

  // Where the keyboard is: 'box', 'field', 'card', 'sheet' or 'pane' (see the top), or
  // null: elsewhere, in a terminal, another pane, nowhere this pane knows of.
  where() {
    return this.place() ?? (this.named() ? 'pane' : null);
  }

  // The app's own word that the keyboard is in this pane: it is the focused pane (with a
  // terminal focused the app names no pane).
  // Which pane the app means: the one this pane knows itself to be (`known`, `pressed`);
  // else the one its Agent found for it in a layout (agent.js `locate`: of two panes
  // opened alike each copy holds one, and no document says which is which); until
  // then, the only native pane of its tab. Not while a place of another pane of the mod
  // holds the keyboard: a `focus` sent to every pane of a tab ends in the last one, with
  // the app's word still on the pane before.
  // (Two native panes in one tab knew themselves only once each was pressed: until
  // then the app's word on either left the keyboard nowhere, and a copy that started
  // took it whichever of them the app named: main.js `start`.)
  named() {
    if (!this.inFront()) return false;
    return !this.own() || ![...OPEN].some(other => other !== this && other.held());
  }

  // The pane this one is, as far as it knows (see `named`), or null.
  own() {
    return this.paneId ?? this.v.agent?.paneId ?? null;
  }

  // Whether the pane the app calls focused is this one, wherever among the mod's panes
  // the keyboard is: what a copy that just started goes by (main.js `start`: the pane
  // he pressed a split key in still has the keyboard in its box when the app names the
  // new pane).
  inFront() {
    const at = focused();
    if (!at?.pane) return false;
    const own = this.own();
    if (own) return at.pane === own;
    const tab = this.v.p.tab;
    if (!tab || at.tab !== tab) return false;
    const native = panes().filter(x => x.mod === MOD && x.tab === tab);
    return native.length === 1 && native[0].pane === at.pane;
  }

  // The app's word that the keyboard is in this pane has come by itself: it was not here
  // at the last look, no press in the pane brought it, and none of the pane's places has
  // the keyboard. The terminal beside the pane ended (the one /terminal opened), or the
  // pane's tab is shown again: the app names the pane and gives the keyboard to nothing
  // in it, and no key reaches the pane until a click (seen). True once each time the
  // word comes: the pane then takes the keyboard to where it belongs (main.js
  // `keyboardCame`). Not while the word stays on the pane: what took the keyboard from
  // the box then is the app's own (its command list over the pane), and taking it back
  // would take it from that list.
  // (When the list closes with Esc the app gives the keyboard to nothing either, and no
  // key reaches the pane until a click. Seen with real keys, and the pane cannot know:
  // the app names the pane before, while and after the list is open; the box hears its
  // blur when the list opens and nothing when it closes; a move of the mouse over the
  // pane is heard while the list is open as after it; and a mod is told nothing of the
  // app's overlays, which only `herdr-app status` lists. It takes the app to give the
  // keyboard back to a mod's pane, or to tell mods what is open over them.)
  came() {
    const named = this.named();
    const was = this.wasNamed;
    this.wasNamed = named;
    return named && !was && this.loose();
  }

  // Whether the keyboard is with the pane by the app's word alone, in none of its places,
  // and no press in the pane has just brought it there (a press on a text of the
  // conversation leaves it on that text, which is the kit's to keep: `onText`).
  // `front`: by the app's word on the focused pane alone, whatever another pane of the
  // mod holds (`inFront`): for a copy that just started.
  loose(front = false) {
    return (
      this.place() === null &&
      (front ? this.inFront() : this.named()) &&
      Date.now() - this.pressedAt > PRESS_MS
    );
  }

  // Whether a text of the conversation has the keyboard. The kit's own text takes it with
  // a press, for its selection, and a key still reaches the pane from there, the pane's
  // bound keys too (seen with real keys). The pane is told nothing of it: it is so when
  // the mouse went down in the pane and, a moment later and at every look since, none of
  // the pane's places had the keyboard and the app named the pane. The app names the
  // pane as well when its tab is shown again, and then nothing in the pane has the
  // keyboard and no key reaches it (seen) until the pane takes it (`came`) or the next
  // click: that is not this, so a card does not say there which key brings the keyboard
  // to it (asks.js `away`).
  onText() {
    if (this.text && (this.place() !== null || !this.named())) this.text = false;
    return this.text;
  }

  // Whether one of this pane's own places holds the keyboard, asked by another pane; one
  // whose handles are gone is no pane any more.
  held() {
    try {
      return this.place() !== null;
    } catch {
      OPEN.delete(this);
      return false;
    }
  }

  // The mouse was pressed in the pane: the app has this pane in front from then on, so
  // the pane it names as focused a moment later is this one. (What names a pane that no
  // document tells apart from another: two panes opened alike, a pane whose document
  // was not read. One the document named keeps that name: `known`.) Not
  // when another pane of the mod was pressed meanwhile.
  // Nor a name that another open pane of this pane's conversation knows itself by: the
  // focus moved within that moment (a jump to the other pane's agent, a key of the
  // app's), and one of the two names is wrong, with nothing to say which. Neither is
  // kept: this pane stays as it was, the other forgets, and the next press in either
  // names it. (Two panes of one conversation are told apart by their names alone:
  // with one name both copies went by the other pane, shared its stand-in or took each
  // other's, and its kept files were judged by the wrong pane's place in the app's
  // list, main.js `leaves`. Another conversation's pane keeps its name: the layout
  // tells those apart, agent.js `disowns`.)
  pressed(cx) {
    pressedIn = this;
    this.text = false;
    this.pressedAt = Date.now();
    cx.timer.after(120, cx => {
      const at = focused();
      if (pressedIn !== this || !at?.pane) return;
      if (!this.sure && panes().some(x => x.pane === at.pane && x.mod === MOD)) {
        const twin = [...OPEN].find(
          other => other !== this && other.paneId === at.pane && other.v.slot === this.v.slot
        );
        if (!twin) this.paneId = at.pane;
        else if (!twin.sure) twin.paneId = null;
      }
      // The press left the keyboard in none of the pane's places: on a text (`onText`).
      // (Drawn again: a card that waits says by it which key brings the keyboard.)
      if (this.place() === null && this.named()) {
        this.text = true;
        cx.notify();
      }
    });
  }
}
