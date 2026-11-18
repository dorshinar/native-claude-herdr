// Sheets for the Claude Code commands that are screens of its terminal UI, which a
// headless session cannot draw: /plugin, /todos, /config, /sandbox, /chrome,
// /release-notes, /stats, and the two that only needed a question asked first, /color and
// /rename. What they say is worked out in screens-text.js; here it is asked for and drawn.
//
// Nothing here wakes a sleeping conversation by itself: what the pane or the bridge knows
// is shown at once, and what only a running Claude Code can tell is asked of one that
// runs. A sheet that needs it says so and offers to wake it.
import { h_flex, v_flex, Input, InputState, TextView } from 'gpui-base';
import { div } from 'gpui-kit';

import {
  COLORS,
  chromeFacts,
  colorTone,
  configGroups,
  configKeys,
  notesStanding,
  parseNotes,
  pluginRows,
  sandboxFacts,
  statsSummary,
  todoRows,
} from './screens-text.js';
import { b64, bridgeJson } from './transport.js';
import { SIZE, ago, alpha, icon, oneLine, textButton, tokens } from './ui.js';

const TITLES = {
  plugin: 'Plugins',
  todos: 'Tasks',
  config: 'Settings',
  sandbox: 'Sandbox',
  chrome: 'Claude in Chrome',
  'release-notes': 'Release notes',
  stats: 'Activity',
  rename: 'Name this conversation',
};
// The request whose answer a sheet is drawn from.
const ASKS = {
  config: 'get_settings',
  sandbox: 'get_sandbox_dialog',
  chrome: 'get_chrome_dialog',
};
const NOTES_PAGE = 'https://code.claude.com/docs/en/changelog';
const NOTES_STEP = 3; // versions shown, and added by "older"

export function isScreen(name) {
  return name === 'color' || name in TITLES;
}

// -- asking --------------------------------------------------------------------------------------

// One question for Claude Code. A conversation that sleeps is left asleep unless `wake`:
// { data } | { asleep } | { recorded } (a pane that shows a recorded log has nobody to ask).
async function ask(v, request, { wake = false, wait = 20 } = {}) {
  const reply = await v.session.control(request, wait, { revive: wake });
  if (reply.recorded) return { recorded: true };
  if (reply.dead) return { asleep: true };
  const r = reply.response;
  if (reply.timeout || !r) throw new Error('no answer');
  if (r.subtype === 'error') {
    const error = new Error(r.error ?? 'refused');
    error.code = r.error_code ?? null;
    throw error;
  }
  return { data: r.response ?? {} };
}

// One of the bridge's commands on Claude's machine, with a deadline of its own.
function far(v, args, ms = 45000) {
  return v.session.guard(
    bridgeJson(v.session.machine, args, ms),
    ms + 6000,
    args[0]
  );
}

const folderOf = v => v.cwd ?? v.session.state.session.cwd ?? v.p.cwd ?? null;

function show(v, screen, cx) {
  v.screen = screen;
  v.sheet = 'screen';
  v.sheetFocus.focus();
  cx.notify();
  return screen;
}

function close(v, cx) {
  v.sheet = null;
  v.composer.focus();
  cx.notify();
}

async function say(v, text, cx) {
  try {
    await v.session.user({ text });
  } catch (e) {
    v.error = `Not sent: ${e?.message ?? e}`;
  }
  cx.notify();
}

// The pane's answer to one of these commands. With an argument, /config, /color and
// /rename are Claude Code's own to do: the text goes to it as typed.
export async function openScreen(v, name, args, cx) {
  const given = String(args ?? '').trim();
  if (name === 'color') {
    if (given) return say(v, `/color ${given}`, cx);
    const now = v.session.state.session.color ?? null;
    return v.openChoice(
      'Colour of this conversation',
      [
        {
          key: 'default',
          label: 'default',
          about: 'no colour',
          tone: v.t?.dim,
          current: !now,
        },
        ...COLORS.map(c => ({
          key: c,
          label: c,
          tone: colorTone(c, v.t ?? {}),
          current: c === now,
        })),
      ],
      (row, cx) => cx.spawn(async cx => say(v, `/color ${row.key}`, cx)),
      cx
    );
  }
  if (name === 'rename') {
    if (given) return say(v, `/rename ${given}`, cx);
    return openRename(v, cx);
  }
  if (name === 'config' && given) return say(v, `/config ${given}`, cx);
  const screen = show(v, { what: name, loading: true }, cx);
  if (ASKS[name]) return loadAsked(v, screen, cx, false);
  if (name === 'plugin') return loadPlugins(v, screen, cx);
  if (name === 'todos') return loadTodos(v, screen, cx);
  if (name === 'release-notes') return loadNotes(v, screen, cx, {});
  if (name === 'stats') return loadStats(v, screen, cx);
}

async function loadAsked(v, screen, cx, wake) {
  screen.loading = true;
  screen.asleep = false;
  screen.error = null;
  cx.notify();
  try {
    const got = await ask(
      v,
      { subtype: ASKS[screen.what] },
      { wake, wait: 25 }
    );
    if (got.asleep) screen.asleep = true;
    else if (got.recorded)
      screen.error = 'A recorded conversation has no Claude Code to ask.';
    else {
      screen.data = got.data;
      if (screen.what === 'config') screen.groups = configGroups(got.data);
    }
  } catch (e) {
    screen.error = String(e?.message ?? e);
  }
  screen.loading = false;
  cx.notify();
}

// -- plugins -------------------------------------------------------------------------------------

async function loadPlugins(v, screen, cx) {
  const s = v.session.state;
  screen.loaded ??= s.session.plugins?.length ? s.session.plugins : null;
  screen.details ??= new Map();
  screen.loading = false;
  cx.notify();
  if (v.session.recorded) return;
  screen.reading = true;
  try {
    const cmd = ['plugins'];
    const folder = folderOf(v);
    if (folder) cmd.push('--cwd', folder);
    const paths = (screen.loaded ?? [])
      .map(p => p.path)
      .filter(p => p && p !== 'builtin');
    if (paths.length) cmd.push('--paths', b64(JSON.stringify(paths)));
    screen.disk = await far(v, cmd, 60000);
    screen.diskError = screen.disk.error ?? null;
  } catch (e) {
    screen.diskError = String(e?.message ?? e);
  }
  screen.reading = false;
  cx.notify();
}

// `force`: reload although it changes Claude's tools (the prompt cache is then read anew).
async function reloadPlugins(v, screen, cx, force) {
  screen.busy = 'plugins';
  screen.said = null;
  cx.notify();
  try {
    const got = await ask(
      v,
      {
        subtype: 'reload_plugins',
        refuse_if_busy: true,
        ...(force ? {} : { hold_on_cache_impact: true }),
      },
      { wait: 90 }
    );
    if (got.asleep)
      screen.said = {
        text: 'The conversation is asleep: it reads its plugins when it wakes.',
      };
    else if (got.recorded)
      screen.said = { text: 'A recorded conversation has nothing to reload.' };
    else if (got.data.held) {
      const impact = got.data.cache_impact ?? {};
      const changes = [
        ...(impact.mcp_servers_added ?? []).map(n => `adds ${n}`),
        ...(impact.mcp_servers_removed ?? []).map(n => `drops ${n}`),
        impact.lsp_tool_change
          ? `the LSP tool: ${impact.lsp_tool_change}`
          : null,
      ].filter(Boolean);
      screen.said = {
        held: true,
        text: `Not reloaded: it would change Claude's tools${changes.length ? ` (${oneLine(changes.join(', '), 200)})` : ''}, so the conversation so far is read again in full at the next turn.`,
      };
    } else {
      const data = got.data;
      screen.loaded = Array.isArray(data.plugins)
        ? data.plugins
        : screen.loaded;
      if (Array.isArray(data.plugins))
        v.session.state.session.plugins = data.plugins;
      screen.live = {
        commands: data.commands,
        agents: data.agents,
        servers: data.mcpServers,
      };
      const real = (screen.loaded ?? []).filter(
        p => !String(p.source ?? '').endsWith('@builtin')
      );
      screen.said = {
        bad: data.error_count > 0,
        text: `Reloaded: ${real.length} ${real.length === 1 ? 'plugin' : 'plugins'}${data.error_count ? `, ${data.error_count} ${data.error_count === 1 ? 'error' : 'errors'}` : ''}.`,
      };
      // What was read about each may have changed with it.
      screen.open = null;
      screen.details = new Map();
      cx.spawn(async cx => loadPlugins(v, screen, cx));
    }
  } catch (e) {
    screen.said = {
      bad: true,
      text:
        e?.code === 'reload_plugins_busy'
          ? 'Claude is working: reload when the turn has ended.'
          : `Not reloaded: ${e?.message ?? e}`,
    };
  }
  screen.busy = null;
  cx.notify();
}

async function reloadSkills(v, screen, cx) {
  screen.busy = 'skills';
  screen.said = null;
  cx.notify();
  try {
    const got = await ask(v, { subtype: 'reload_skills' }, { wait: 60 });
    screen.said = got.asleep
      ? {
          text: 'The conversation is asleep: it reads its skills when it wakes.',
        }
      : got.recorded
        ? { text: 'A recorded conversation has nothing to reload.' }
        : { text: `Skills read again: ${(got.data.skills ?? []).length}.` };
  } catch (e) {
    screen.said = { bad: true, text: `Not reloaded: ${e?.message ?? e}` };
  }
  screen.busy = null;
  cx.notify();
}

// A plugin's row opened: Claude Code's own account of it (`claude plugin details`).
async function togglePlugin(v, screen, row, cx) {
  screen.open = screen.open === row.id ? null : row.id;
  cx.notify();
  if (!screen.open || screen.details.has(row.id) || v.session.recorded) return;
  screen.details.set(row.id, { loading: true });
  try {
    const cmd = ['plugins', '--details', row.id];
    const folder = folderOf(v);
    if (folder) cmd.push('--cwd', folder);
    screen.details.set(row.id, await far(v, cmd, 50000));
  } catch (e) {
    screen.details.set(row.id, { error: String(e?.message ?? e) });
  }
  cx.notify();
}

// -- tasks, notes, activity ----------------------------------------------------------------------

async function loadTodos(v, screen, cx) {
  screen.loading = false;
  cx.notify();
  const id = v.session.state.session.id;
  if (!id || v.session.recorded) return;
  try {
    screen.files =
      (await far(v, ['todos', '--session', id], 20000)).tasks ?? [];
  } catch {
    // The conversation's own tool calls say enough.
  }
  cx.notify();
}

async function loadNotes(v, screen, cx, { fetch = false, more = 0 }) {
  screen.limit = (screen.limit ?? NOTES_STEP) + more;
  screen.busy = fetch ? 'fetch' : more ? 'more' : null;
  screen.error = null;
  cx.notify();
  try {
    const cmd = ['notes', '--limit', String(screen.limit)];
    if (fetch) cmd.push('--fetch');
    const got = await far(v, cmd, 40000);
    screen.data = got;
    screen.notes = parseNotes(got.text ?? '');
    screen.fetchError = got.fetch_error ?? null;
  } catch (e) {
    screen.error = String(e?.message ?? e);
  }
  screen.loading = false;
  screen.busy = null;
  cx.notify();
}

async function loadStats(v, screen, cx) {
  try {
    const got = await far(v, ['stats'], 20000);
    screen.data = got;
    screen.summary = got.stats ? statsSummary(got.stats) : null;
  } catch (e) {
    screen.error = String(e?.message ?? e);
  }
  screen.loading = false;
  cx.notify();
  // This session's own numbers, from a Claude Code that runs.
  try {
    const got = await ask(v, { subtype: 'get_session_cost' }, { wait: 15 });
    screen.cost = got.data?.text ?? null;
  } catch {
    screen.cost = null;
  }
  cx.notify();
}

// -- a name --------------------------------------------------------------------------------------

// The field is made here, in a command's handler: the kit lets no state be made while
// drawing. One field serves the pane for as long as it lives.
function openRename(v, cx) {
  if (!v.renameInput) {
    const input = InputState.new({ placeholder: 'Empty: Claude picks a name' });
    input.on('submit', (_e, cx) => cx.spawn(async cx => submitRename(v, cx)));
    // While the field has the keyboard, the pane must not take its keys for the box.
    input.on('focus', () => {
      v.fieldFocus = input;
    });
    input.on('blur', () => {
      if (v.fieldFocus === input) v.fieldFocus = null;
    });
    v.renameInput = input;
  }
  const title = v.session.state.session.title ?? '';
  v.renameInput.set_value(title);
  v.renameInput.set_selected_range({ start: 0, end: title.length });
  show(v, { what: 'rename' }, cx);
  cx.timer.after(40, () => v.renameInput.focus());
}

async function submitRename(v, cx) {
  if (v.sheet !== 'screen' || v.screen?.what !== 'rename') return;
  const name = oneLine(v.renameInput.value(), 200);
  close(v, cx);
  await say(v, name ? `/rename ${name}` : '/rename', cx);
}

// -- drawing -------------------------------------------------------------------------------------

function quiet(t, text) {
  return div().p(16).text_size(SIZE.small).text_color(t.dim).child(text);
}

function small(t, text) {
  return div().px(12).py(8).text_size(SIZE.tiny).text_color(t.dim).child(text);
}

function heading(t, title, note) {
  return h_flex()
    .w_full()
    .px(12)
    .pt(12)
    .pb(4)
    .gap(8)
    .items_end()
    .child(
      div()
        .text_size(SIZE.small)
        .font_medium()
        .text_color(t.foreground)
        .child(title)
    )
    .when(Boolean(note), el =>
      el.child(div().text_size(SIZE.tiny).text_color(t.dim).child(note))
    );
}

// Name and value, one under the other: the value wraps.
function factRows(v, t, key, rows, width = 150) {
  return v_flex()
    .w_full()
    .px(12)
    .py(8)
    .gap(4)
    .children(
      rows.map(([name, value], index) =>
        h_flex()
          .id(`${v.key}-scr-${key}-${index}`)
          .w_full()
          .gap(12)
          .items_start()
          .text_size(SIZE.small)
          .child(div().w(width).flex_none().text_color(t.dim).child(name))
          .child(
            div()
              .flex_1()
              .min_w(0)
              .text_color(t.foreground)
              .child(String(value))
          )
      )
    );
}

function asleep(v, t, screen, what) {
  return v_flex()
    .w_full()
    .p(16)
    .gap(10)
    .child(
      div()
        .text_size(SIZE.small)
        .text_color(t.dim)
        .child(
          `This conversation is asleep, and only a running Claude Code can tell ${what}.`
        )
    )
    .child(
      h_flex().child(
        textButton(`${v.key}-scr-wake`, 'Wake it and ask', t, (_e, cx) =>
          cx.spawn(async cx => loadAsked(v, screen, cx, true))
        )
      )
    );
}

function configBody(v, t, screen) {
  // What /config can set, once Claude Code has said it in this conversation. Shown open
  // when it was asked for from this sheet; else one line that unfolds.
  const keys = configKeys(v.session.state.items);
  const open = screen.keysOpen ?? Boolean(screen.asked);
  const row = (id, key, value, from) =>
    h_flex()
      .id(id)
      .w_full()
      .px(12)
      .py(2)
      .gap(10)
      .items_start()
      .text_size(SIZE.tiny + 0.5)
      .font_family(v.font)
      .hover(st => st.bg(t.hover))
      .child(div().w(270).flex_none().truncate().text_color(t.muted).child(key))
      .child(div().flex_1().min_w(0).text_color(t.foreground).child(value))
      .when(Boolean(from), el =>
        el.child(div().flex_none().text_color(t.dim).child(from))
      );
  return v_flex()
    .w_full()
    .pb(8)
    .child(
      small(
        t,
        'To read, not to change. /config key=value sets one: Claude Code writes it to the settings.'
      )
    )
    .when(keys.length > 0, el =>
      el
        .child(
          h_flex()
            .id(`${v.key}-scr-set-keys-head`)
            .w_full()
            .px(12)
            .py(5)
            .gap(8)
            .items_center()
            .cursor_pointer()
            .hover(st => st.bg(t.hover))
            .on_click((_e, cx) => {
              screen.keysOpen = !open;
              cx.notify();
            })
            .child(icon(open ? 'chevron-down' : 'chevron-right', 10, t.dim))
            .child(
              div()
                .text_size(SIZE.small)
                .font_medium()
                .text_color(t.foreground)
                .child('What /config sets')
            )
            .child(
              div()
                .text_size(SIZE.tiny)
                .text_color(t.dim)
                .child(`${keys.length} keys, as /config key=value`)
            )
        )
        .when(open, el2 =>
          el2.children(
            keys.map((k, index) =>
              row(`${v.key}-scr-set-key-${index}`, k.key, k.values || 'any text', '')
            )
          )
        )
    )
    .children(
      (screen.groups ?? []).map((group, g) =>
        v_flex()
          .w_full()
          .child(heading(t, group.title, group.note))
          .children(
            group.rows.map((r, index) =>
              row(`${v.key}-scr-set-${g}-${index}`, r.key, r.value, r.from)
            )
          )
      )
    );
}

function sandboxBody(v, t, screen) {
  const { facts, lists, problems } = sandboxFacts(screen.data);
  return v_flex()
    .w_full()
    .child(factRows(v, t, 'sb', facts))
    .children(
      problems.map(p =>
        div()
          .px(12)
          .pb(4)
          .text_size(SIZE.small)
          .text_color(p.level === 'error' ? t.bad : t.warn)
          .child(
            `${p.level === 'error' ? 'Missing' : 'Missing (optional)'}: ${p.text}`
          )
      )
    )
    .children(
      lists.map(([title, items]) =>
        v_flex()
          .w_full()
          .child(heading(t, title))
          .child(
            div()
              .px(12)
              .font_family(v.font)
              .text_size(SIZE.tiny + 0.5)
              .line_height('17px')
              .text_color(t.muted)
              .child(items.join('\n'))
          )
      )
    )
    .when(!lists.length, el =>
      el.child(
        small(
          t,
          'No paths, domains or commands are set apart in the sandbox settings.'
        )
      )
    )
    .child(
      small(
        t,
        'To read, not to change. /terminal continues there, where /sandbox sets it.'
      )
    );
}

function chromeBody(v, t, screen) {
  const { facts, links } = chromeFacts(screen.data);
  return v_flex()
    .w_full()
    .child(factRows(v, t, 'cr', facts))
    .when(links.length > 0, el =>
      el.child(
        h_flex()
          .px(12)
          .pb(6)
          .gap(8)
          .children(
            links.map(([label, url], i) =>
              textButton(`${v.key}-scr-cr-link-${i}`, label, t, (_e, cx) =>
                cx.open_url(url)
              )
            )
          )
      )
    )
    .child(
      small(
        t,
        'To read, not to change. The pages open in the browser of this computer; /terminal continues there, where /chrome sets it.'
      )
    );
}

const PLUGIN_STATES = {
  loaded: ['in this session', 'ok'],
  enabled: ['on', 'ok'],
  waiting: ['on, not loaded yet: reload', 'warn'],
  off: ['off', 'dim'],
};

function pluginBody(v, t, screen) {
  const s = v.session.state;
  const rows = pluginRows({
    loaded: screen.loaded,
    installed: screen.disk?.installed ?? null,
    about: screen.disk?.about ?? {},
    markets: screen.disk?.markets ?? {},
    commands: screen.live?.commands ?? s.commands,
    agents: screen.live?.agents ?? s.agentsInfo,
    servers: screen.live?.servers ?? s.session.mcp,
  });
  const shown = rows.filter(r => r.state !== 'builtin');
  const builtin = rows.filter(r => r.state === 'builtin');
  const elsewhere = screen.disk?.elsewhere ?? 0;
  const said = screen.said;
  return v_flex()
    .w_full()
    .when(Boolean(said), el =>
      el.child(
        h_flex()
          .w_full()
          .px(12)
          .py(8)
          .gap(10)
          .items_center()
          .border_b(1)
          .border_color(alpha(t.line, 0.5))
          .text_size(SIZE.small)
          .child(
            div()
              .flex_1()
              .min_w(0)
              .text_color(said.bad ? t.bad : said.held ? t.warn : t.foreground)
              .child(said.text)
          )
          .when(Boolean(said.held), el2 =>
            el2.child(
              textButton(
                `${v.key}-scr-pl-force`,
                'Reload anyway',
                t,
                (_e, cx) =>
                  cx.spawn(async cx => reloadPlugins(v, screen, cx, true))
              )
            )
          )
      )
    )
    .when(!shown.length, el =>
      el.child(
        quiet(
          t,
          screen.reading
            ? 'Reading the plugins…'
            : screen.diskError
              ? `The plugins could not be listed: ${screen.diskError}`
              : 'No plugins are installed.'
        )
      )
    )
    .children(
      shown.map((row, index) => {
        const [word, tone] = PLUGIN_STATES[row.state] ?? [row.state, 'dim'];
        const open = screen.open === row.id;
        const details = screen.details?.get(row.id) ?? null;
        return v_flex()
          .w_full()
          .border_b(1)
          .border_color(alpha(t.line, 0.5))
          .child(
            h_flex()
              .id(`${v.key}-scr-pl-${index}`)
              .w_full()
              .min_h(46)
              .px(12)
              .py(7)
              .gap(10)
              .items_start()
              .cursor_pointer()
              .hover(st => st.bg(t.hover))
              .on_click((_e, cx) =>
                cx.spawn(async cx => togglePlugin(v, screen, row, cx))
              )
              .child(div().mt(5).size(8).flex_none().rounded(4).bg(t[tone]))
              .child(
                v_flex()
                  .flex_1()
                  .min_w(0)
                  .gap(2)
                  .child(
                    h_flex()
                      .gap(8)
                      .items_end()
                      .child(
                        div()
                          .text_size(SIZE.small)
                          .font_medium()
                          .text_color(
                            row.state === 'off' ? t.dim : t.foreground
                          )
                          .child(row.name)
                      )
                      .child(
                        div()
                          .text_size(SIZE.tiny)
                          .text_color(t.dim)
                          .child(row.version)
                      )
                  )
                  .when(Boolean(row.description), el =>
                    el.child(
                      div()
                        .text_size(SIZE.tiny + 0.5)
                        .text_color(t.muted)
                        .child(oneLine(row.description, 220))
                    )
                  )
                  .child(
                    div()
                      .text_size(SIZE.tiny)
                      .text_color(t.dim)
                      .child(
                        [
                          row.brings,
                          row.from,
                          row.scope && row.scope !== 'user'
                            ? `${row.scope} scope`
                            : null,
                        ]
                          .filter(Boolean)
                          .join(' · ')
                      )
                  )
              )
              .child(
                div()
                  .flex_none()
                  .text_size(SIZE.tiny)
                  .text_color(t[tone])
                  .child(word)
              )
              .child(
                div()
                  .mt(3)
                  .flex_none()
                  .child(
                    icon(open ? 'chevron-down' : 'chevron-right', 10, t.dim)
                  )
              )
          )
          .when(open, el =>
            el.child(
              div()
                .w_full()
                .px(12)
                .pb(10)
                .child(
                  div()
                    .w_full()
                    .rounded(6)
                    .border_1()
                    .border_color(t.line)
                    .bg(t.codeBg)
                    .px(10)
                    .py(8)
                    .font_family(v.font)
                    .text_size(SIZE.tiny + 0.5)
                    .line_height('16px')
                    .text_color(details?.error ? t.bad : t.muted)
                    .child(
                      !details || details.loading
                        ? 'Asking Claude Code about it…'
                        : details.error
                          ? `Claude Code says nothing more about it: ${details.error}`
                          : `${details.text}${row.path ? `\n\n${row.path}` : ''}`
                    )
                )
            )
          );
      })
    )
    .when(builtin.length > 0, el =>
      el.child(
        small(t, `Part of Claude Code: ${builtin.map(r => r.name).join(', ')}`)
      )
    )
    .when(elsewhere > 0, el =>
      el.child(
        small(
          t,
          `${elsewhere} more ${elsewhere === 1 ? 'is' : 'are'} installed for other folders only.`
        )
      )
    )
    .child(
      v_flex()
        .w_full()
        .px(12)
        .py(8)
        .gap(3)
        .text_size(SIZE.tiny)
        .text_color(t.dim)
        .child(
          div().child(
            'To install one, in a shell on that machine, then reload here:'
          )
        )
        .child(
          div()
            .font_family(v.font)
            .text_color(t.muted)
            .child('claude plugin install <plugin>@<marketplace>')
        )
        .child(
          div().child(
            'claude plugin enable or disable <plugin> turns one on or off.'
          )
        )
    );
}

const TODO_ICONS = {
  completed: ['square-check', 'ok'],
  in_progress: ['circle-dot', 'accent'],
};

function todosBody(v, t, screen) {
  const list = todoRows(v.session.state.todos, screen.files);
  if (!list.total)
    return quiet(
      t,
      'Claude keeps no task list in this conversation. It writes one when the work has several steps.'
    );
  return v_flex()
    .w_full()
    .child(
      small(
        t,
        `${list.done} of ${list.total} done${list.active ? ` · ${list.active} in progress` : ''}`
      )
    )
    .children(
      list.rows.map((row, index) => {
        const [glyph, tone] = TODO_ICONS[row.status] ?? ['square', 'dim'];
        const done = row.status === 'completed';
        const active = row.status === 'in_progress';
        return h_flex()
          .id(`${v.key}-scr-todo-${index}`)
          .w_full()
          .px(12)
          .py(5)
          .gap(9)
          .items_start()
          .child(
            div()
              .mt(2)
              .flex_none()
              .child(icon(glyph, 13, t[tone]))
          )
          .child(
            v_flex()
              .flex_1()
              .min_w(0)
              .gap(1)
              .child(
                div()
                  .text_size(SIZE.small)
                  .text_color(done ? t.dim : active ? t.foreground : t.muted)
                  .child(
                    active && row.activeForm ? row.activeForm : row.content
                  )
              )
              .when(Boolean(row.description) && !done, el =>
                el.child(
                  div()
                    .text_size(SIZE.tiny)
                    .text_color(t.dim)
                    .child(oneLine(row.description, 260))
                )
              )
              .when(row.blockedBy.length > 0 && !done, el =>
                el.child(
                  div()
                    .text_size(SIZE.tiny)
                    .text_color(t.warn)
                    .child(
                      `waits for ${row.blockedBy.map(id => `#${id}`).join(', ')}`
                    )
                )
              )
          )
          .when(Boolean(row.id), el =>
            el.child(
              div()
                .flex_none()
                .text_size(SIZE.tiny)
                .text_color(t.dim)
                .child(`#${row.id}`)
            )
          );
      })
    )
    .child(div().h(8));
}

function notesBody(v, t, screen) {
  const data = screen.data ?? {};
  const notes = screen.notes ?? [];
  const running = v.session.state.session.version ?? null;
  const older = Math.max(0, (data.count ?? 0) - notes.length);
  return v_flex()
    .w_full()
    .child(
      v_flex()
        .w_full()
        .px(12)
        .py(8)
        .gap(3)
        .border_b(1)
        .border_color(alpha(t.line, 0.5))
        .text_size(SIZE.tiny)
        .text_color(t.dim)
        .child(
          div()
            .text_size(SIZE.small)
            .text_color(t.foreground)
            .child(notesStanding(notes[0]?.version ?? null, running))
        )
        .when(Boolean(data.at), el =>
          el.child(
            div().child(
              data.where === 'fetched'
                ? `Fetched ${ago(data.at)}.`
                : `As Claude Code last saved them, ${ago(data.at)}. It fetches them itself only where nonessential traffic is allowed.`
            )
          )
        )
        .when(Boolean(screen.fetchError), el =>
          el.child(
            div().text_color(t.bad).child(`Not fetched: ${screen.fetchError}`)
          )
        )
    )
    .children(
      notes.map((note, index) =>
        v_flex()
          .w_full()
          .px(12)
          .pt(10)
          .gap(4)
          .child(
            h_flex()
              .gap(8)
              .items_end()
              .child(
                div()
                  .text_size(SIZE.text)
                  .font_medium()
                  .text_color(t.foreground)
                  .child(note.version)
              )
              .when(note.version === running, el =>
                el.child(
                  div().text_size(SIZE.tiny).text_color(t.ok).child('runs here')
                )
              )
          )
          .child(
            div()
              .text_size(SIZE.small)
              .when(Boolean(v.prose), el => el.font_family(v.prose))
              .child(
                TextView.markdown(
                  `${v.key}-scr-note-${note.version}`,
                  note.body
                ).selectable()
              )
          )
          .when(index < notes.length - 1, el => el.pb(4))
      )
    )
    .when(older > 0, el =>
      el.child(
        h_flex()
          .px(12)
          .py(10)
          .child(
            textButton(
              `${v.key}-scr-note-more`,
              screen.busy === 'more' ? 'Reading…' : `Older (${older} more)`,
              t,
              (_e, cx) =>
                cx.spawn(async cx =>
                  loadNotes(v, screen, cx, { more: NOTES_STEP })
                )
            )
          )
      )
    );
}

// A count of tokens over many days: billions are no rarity there.
const big = n => (n >= 1e9 ? `${(n / 1e9).toFixed(1)}B` : tokens(n));

function statsBody(v, t, screen) {
  const sum = screen.summary;
  const days = (sum?.days ?? []).slice(-45);
  const top = Math.max(1, ...days.map(d => d.messages));
  const table = [
    '| Model | In | Out | Cache read | Cache write |',
    '|---|--:|--:|--:|--:|',
    ...(sum?.models ?? []).map(
      m =>
        `| ${m.name} | ${big(m.input)} | ${big(m.output)} | ${big(m.cacheRead)} | ${big(m.cacheWrite)} |`
    ),
  ].join('\n');
  return v_flex()
    .w_full()
    .when(!sum, el =>
      el.child(
        quiet(
          t,
          'Claude Code has counted nothing on this machine yet: it does when /usage is opened in a terminal.'
        )
      )
    )
    .when(Boolean(sum), el =>
      el
        .child(
          small(
            t,
            `As Claude Code counted it${sum.through ? `, up to ${sum.through}` : ''}. It counts again when /usage is opened in a terminal (/terminal).`
          )
        )
        .child(factRows(v, t, 'st', sum.facts))
        .when(days.length > 1, el2 =>
          el2
            .child(
              heading(
                t,
                'Messages a day',
                `${days[0].date} to ${days[days.length - 1].date}`
              )
            )
            .child(
              h_flex()
                .w_full()
                .h(72)
                .px(12)
                .pt(6)
                .gap(3)
                .items_end()
                .children(
                  days.map((d, i) =>
                    div()
                      .id(`${v.key}-scr-day-${i}`)
                      .flex_1()
                      .max_w(22)
                      .h(Math.max(2, Math.round((d.messages / top) * 60)))
                      .rounded(2)
                      .bg(alpha(t.accent, 0.75))
                      .tooltip(
                        `${d.date}: ${d.messages} messages, ${d.sessions} sessions`
                      )
                  )
                )
            )
        )
        .when((sum.models ?? []).length > 0, el2 =>
          el2.child(heading(t, 'Tokens by model')).child(
            div()
              .px(12)
              .pb(4)
              .text_size(SIZE.small)
              .child(TextView.markdown(`${v.key}-scr-models`, table))
          )
        )
    )
    .when(Boolean(screen.cost), el =>
      el.child(heading(t, 'This conversation')).child(
        div()
          .px(12)
          .pb(12)
          .font_family(v.font)
          .text_size(SIZE.tiny + 0.5)
          .line_height('17px')
          .text_color(t.muted)
          .child(screen.cost)
      )
    )
    .when(!screen.cost, el => el.child(div().h(8)));
}

function renameBody(v, t) {
  const input = v.renameInput;
  if (!input) return quiet(t, '');
  return v_flex()
    .w_full()
    .p(12)
    .gap(10)
    .child(
      // The click is the field's own: the sheet around it would take the keyboard.
      div()
        .id(`${v.key}-scr-name-box`)
        .w_full()
        .cursor_text()
        .on_mouse_down('left', (_e, cx) => {
          cx.stop_propagation();
          input.focus();
          cx.timer.after(40, () => input.focus());
        })
        .child(
          Input.new(input)
            .h(30)
            .w_full()
            .px(9)
            .rounded(7)
            .border_1()
            .border_color(t.line)
            .bg(t.background)
            .text_size(SIZE.small)
            .text_color(t.foreground)
        )
    )
    .child(
      h_flex()
        .gap(8)
        .items_center()
        .child(
          textButton(
            `${v.key}-scr-name-ok`,
            'Rename  ⏎',
            t,
            (_e, cx) => cx.spawn(async cx => submitRename(v, cx)),
            { active: true }
          )
        )
        .child(
          textButton(`${v.key}-scr-name-no`, 'Cancel', t, (_e, cx) =>
            close(v, cx)
          )
        )
        .child(
          div()
            .text_size(SIZE.tiny)
            .text_color(t.dim)
            .child('It is the name in /resume and in the header.')
        )
    );
}

// What sheets.js frames for the sheet named "screen": { title, body, actions }.
export function screenSheet(v, t) {
  const screen = v.screen;
  const what = screen?.what;
  const title = TITLES[what] ?? '';
  if (!screen) return { title, body: quiet(t, ''), actions: [] };
  if (what === 'rename') return { title, body: renameBody(v, t), actions: [] };
  const actions = [];
  if (what === 'plugin')
    actions.push(
      textButton(
        `${v.key}-scr-pl-reload`,
        screen.busy === 'plugins' ? 'Reloading…' : 'Reload plugins',
        t,
        (_e, cx) => cx.spawn(async cx => reloadPlugins(v, screen, cx, false))
      ),
      textButton(
        `${v.key}-scr-pl-skills`,
        screen.busy === 'skills' ? 'Reloading…' : 'Reload skills',
        t,
        (_e, cx) => cx.spawn(async cx => reloadSkills(v, screen, cx))
      )
    );
  // The keys /config takes are Claude Code's to list: a bare /config, sent as typed, is
  // answered with them in the conversation, and the sheet shows them from there.
  if (what === 'config' && screen.groups && !configKeys(v.session.state.items).length)
    actions.push(
      textButton(
        `${v.key}-scr-set-keys`,
        screen.asked ? 'Asking…' : 'What can be set',
        t,
        (_e, cx) => {
          if (screen.asked) return;
          screen.asked = true;
          cx.spawn(async cx => say(v, '/config', cx));
        }
      )
    );
  if (what === 'release-notes')
    actions.push(
      textButton(
        `${v.key}-scr-note-fetch`,
        screen.busy === 'fetch' ? 'Fetching…' : 'Fetch the latest',
        t,
        (_e, cx) =>
          cx.spawn(async cx => loadNotes(v, screen, cx, { fetch: true }))
      ),
      textButton(`${v.key}-scr-note-web`, 'Open in the browser', t, (_e, cx) =>
        cx.open_url(NOTES_PAGE)
      )
    );
  let body;
  if (screen.loading)
    body = quiet(
      t,
      ASKS[what] ? 'Asking Claude Code…' : "Reading on Claude's machine…"
    );
  else if (screen.asleep)
    body = asleep(
      v,
      t,
      screen,
      what === 'config'
        ? 'its settings'
        : what === 'sandbox'
          ? 'its sandbox'
          : 'this'
    );
  else if (screen.error) body = quiet(t, `Not available: ${screen.error}`);
  else if (what === 'config') body = configBody(v, t, screen);
  else if (what === 'sandbox') body = sandboxBody(v, t, screen);
  else if (what === 'chrome') body = chromeBody(v, t, screen);
  else if (what === 'plugin') body = pluginBody(v, t, screen);
  else if (what === 'todos') body = todosBody(v, t, screen);
  else if (what === 'release-notes')
    body = screen.data?.missing
      ? quiet(
          t,
          'Claude Code keeps no release notes on this machine. "Fetch the latest" gets them from where it would.'
        )
      : notesBody(v, t, screen);
  else body = statsBody(v, t, screen);
  return { title, body, actions };
}
