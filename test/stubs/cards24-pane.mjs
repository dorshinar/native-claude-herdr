// A real pane with one card waiting, made from a request alone (as a line of the log
// brings it): for the tests of pass 24's cards (test/cards24-*.test.mjs). The request
// goes through JSON first, as the log's line does: a field named "__proto__" is a field.
import './register-tree.mjs';

import { farSide } from './far.mjs';
import { holdClock, realPane, settled } from './pane.mjs';
import { click, given, ids, texts } from './tree.mjs';

holdClock();
await import('../../mod/main.js');
const { apply } = await import('../../mod/store.js');

let made = 0;

// { v, cx, ask, side, id, said(), all(), ids(), answers(), click(id), key(name) }.
// `said()`: the words on the pane, each drawn text an item; `all()`: the same as one text.
// `click(tail)`: on the element whose id ends with `tail`. `far`: the far side's own.
export async function cardPane(t, request, { far = {}, cwd = '/w' } = {}) {
  const side = farSide(far);
  const { v, cx } = await realPane({
    fixture: 'permission.jsonl',
    until: 85,
    cwd,
  });
  t?.after(() => v.session.close());
  made += 1;
  const id = `req-cards24-${made}`;
  apply(v.session.state, {
    s: 5000,
    t: Date.now(),
    k: 'c',
    d: {
      type: 'control_request',
      request_id: id,
      request: JSON.parse(JSON.stringify(request)),
    },
  });
  v.changed(cx);
  const ask = v.session.state.asks.find(a => a.id === id);
  cx.frame(v);
  try {
    given(v.render(cx), `${v.key}-asks`, 'track_focus')[0].focus();
  } catch {
    /* the card has no handle of its own */
  }
  cx.elapse(1000);
  const pane = {
    v,
    cx,
    ask,
    side,
    id,
    draw: () => cx.frame(v),
    said: () => texts(pane.draw()),
    all: () => pane.said().join('\n'),
    ids: () => ids(pane.draw()).filter(x => x.includes(id)),
    // The answers that went to Claude Code for this card, as the JSON that left says them.
    answers: () =>
      side.asked
        .filter(a => a.op === 'respond' && a.request_id === id)
        .map(a => a.response),
    async click(tail) {
      const at = pane.ids().find(x => x.endsWith(tail));
      if (!at)
        throw new Error(
          `nothing on the card ends with ${tail}: ${pane.ids().join(' ')}`
        );
      await click(pane.draw(), at, cx);
      await cx.settle();
      await settled();
    },
    has: tail => pane.ids().some(x => x.endsWith(tail)),
    async key(name, more = {}) {
      const e = {
        key: name,
        key_char: name.length === 1 ? name : undefined,
        modifiers: {},
        ...more,
      };
      const root = pane.draw();
      const hs =
        given(root, `${v.key}-asks`, 'on_key_down') ??
        given(root, `${v.key}-root`, 'on_key_down') ??
        [];
      if (hs[0]) hs[0](e, cx);
      await cx.settle();
      const up = given(pane.draw(), `${v.key}-root`, 'on_key_up') ?? [];
      if (up[0]) up[0]({ key: name, modifiers: {} }, cx);
      await cx.settle();
      await settled();
    },
    // A text typed into a field of a form, by the field's name.
    type(name, text) {
      v.asks.state(ask).inputs.get(name).set_value(text);
    },
    async send() {
      await v.asks.submitForm(ask, cx);
      await cx.settle();
      await settled();
    },
    error: () => v.asks.state(ask).error,
  };
  return pane;
}

// A server's form: `properties`, and what else the request says.
export const form = (properties, more = {}) => ({
  subtype: 'elicitation',
  mcp_server_name: 'srv',
  message: 'fill it in',
  mode: 'form',
  requested_schema: {
    type: 'object',
    properties,
    ...(more.required ? { required: more.required } : {}),
  },
  ...Object.fromEntries(
    Object.entries(more).filter(([key]) => key !== 'required')
  ),
});
