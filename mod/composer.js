import * as fs from 'fs/promises';
import {
  h_flex,
  v_flex,
  Input,
  InputState,
  Popup,
  TextareaState,
  Textarea,
} from 'gpui-base';
// The box the person types in, and what belongs to it: the "/" and "@" lists, attached
// pictures and files, the prompts typed before, the mode and model controls, send and stop.
// Typing never leaves this machine; only a finished message goes to Claude's.
import { div, image } from 'gpui-kit';
import { appHome, checking, exec, window as appWindow } from 'herdr';

import { promptsWith } from './find.js';
import { findKeystroke, openFind } from './findbar.js';
import { baseName, oneLine, tokens } from './format.js';
import {
  MODES,
  applyMention,
  commandOf,
  enterAt,
  extension,
  highlighted,
  isPicture,
  labelsOf,
  matches,
  expandPastes,
  foldable,
  insertedChunk,
  folderArgAt,
  mentionAt,
  messageOnEnter,
  pasteToken,
  modeOf,
  needsConversion,
  nextMode,
  parseClipboard,
  slashQuery,
  step,
  stepHistory,
  windowTop,
} from './input.js';
import { SCREEN_COMMANDS } from './screens-text.js';
import { isBusy } from './store.js';
import { ansiRuns } from './tools.js';
import { upload } from './transport.js';
import { MOD, SIZE, alpha, icon } from './ui.js';

const ROWS = 8; // rows of a list before it scrolls
const MAX_ROWS = 14; // rows the box grows to
const SEARCH_MS = 90; // typing pauses this long before a file search goes out
const DATA = `data/${MOD}`; // in the app's home: pictures pasted or dropped
const BOX = 'MyClaudeBox';
const LIST = 'MyClaudeList';
const ACTIONS = {
  up: 'my_claude_up',
  down: 'my_claude_down',
  tab: 'my_claude_tab',
  escape: 'my_claude_escape',
  mode: 'my_claude_mode',
  paste: 'my_claude_paste',
  newline: 'my_claude_newline',
  background: 'my_claude_background',
  prev: 'my_claude_scroll_prev',
  next: 'my_claude_scroll_next',
  top: 'my_claude_scroll_top',
  bottom: 'my_claude_scroll_bottom',
  details: 'my_claude_details',
  find: 'my_claude_find',
  history: 'my_claude_history',
};
let keysBound = false;
let pictures = 0;

function bindKeys(cx) {
  if (keysBound) return;
  const keys = [
    { keystroke: 'up', action: ACTIONS.up, context: `${LIST} > Input` },
    { keystroke: 'down', action: ACTIONS.down, context: `${LIST} > Input` },
    { keystroke: 'tab', action: ACTIONS.tab, context: `${LIST} > Input` },
    { keystroke: 'escape', action: ACTIONS.escape, context: `${BOX} > Input` },
    { keystroke: 'shift-tab', action: ACTIONS.mode, context: `${BOX} > Input` },
    { keystroke: 'pageup', action: ACTIONS.prev, context: `${BOX} > Input` },
    { keystroke: 'pagedown', action: ACTIONS.next, context: `${BOX} > Input` },
    { keystroke: 'shift-pageup', action: ACTIONS.top, context: `${BOX} > Input` },
    { keystroke: 'shift-pagedown', action: ACTIONS.bottom, context: `${BOX} > Input` },
    { keystroke: 'ctrl-o', action: ACTIONS.details, context: `${BOX} > Input` },
    { keystroke: 'ctrl-r', action: ACTIONS.history, context: `${BOX} > Input` },
    // As in the terminal: a new line, and "send what runs to the background".
    { keystroke: 'ctrl-j', action: ACTIONS.newline, context: `${BOX} > Input` },
    { keystroke: 'ctrl-b', action: ACTIONS.background, context: `${BOX} > Input` },
    { keystroke: findKeystroke(), action: ACTIONS.find, context: `${BOX} > Input` },
  ];
  if (appWindow()?.platform === 'macos')
    // Cmd+V, and Ctrl+V as Claude Code has it on a Mac for pictures.
    for (const keystroke of ['cmd-v', 'ctrl-v'])
      keys.push({ keystroke, action: ACTIONS.paste, context: `${BOX} > Input` });
  cx.bind_keys(keys);
  keysBound = true;
}

// Commands the pane answers itself; the rest go to Claude Code as typed.
// Claude Code commands that are screens of its terminal UI and not offered to a host.
const SCREENS = new Set([
  'bug', 'doctor', 'feedback', 'ide',
  'install-github-app', 'login', 'logout', 'mobile', 'powerup',
  'privacy-settings', 'remote-env',
  'statusline', 'teleport', 'terminal-setup', 'theme', 'vim',
  'workflows',
]);

export const LOCAL = [
  {
    name: 'clear',
    aliases: ['new', 'reset'],
    description: 'Start a new conversation in this pane',
    hint: '',
    local: true,
  },
  {
    name: 'resume',
    description: 'Pick an earlier conversation of this folder',
    hint: '[session id]',
    local: true,
  },
  {
    name: 'continue',
    description: "Go on with the folder's most recent other conversation",
    hint: '',
    local: true,
  },
  {
    name: 'model',
    description: 'Choose the model',
    hint: '[model]',
    local: true,
  },
  {
    name: 'mode',
    description: 'Choose how much Claude asks before acting',
    hint: '[mode]',
    local: true,
  },
  {
    name: 'cd',
    description: 'Move this conversation to another folder',
    hint: '<folder>',
    local: true,
  },
  {
    name: 'add-dir',
    description: 'Let Claude work in one more folder',
    hint: '<folder>',
    local: true,
  },
  {
    name: 'btw',
    description: 'Ask a side question without interrupting Claude',
    hint: '<question>',
    local: true,
  },
  {
    name: 'worktree',
    description: 'Start a new conversation in a git worktree of its own',
    hint: '[name]',
    local: true,
  },
  {
    name: 'output-style',
    description: 'Choose how Claude writes',
    hint: '[style]',
    local: true,
  },
  {
    name: 'copy',
    description: "Copy Claude's last answer",
    hint: '',
    local: true,
  },
  {
    name: 'terminal',
    description: 'Continue this conversation in a terminal beside the pane',
    hint: '',
    local: true,
  },
  {
    name: 'rewind',
    aliases: ['checkpoint', 'undo'],
    description: 'Go back to before one of your messages: code, conversation or both',
    hint: '',
    local: true,
  },
  {
    name: 'fork',
    aliases: ['branch'],
    description: 'Continue in a copy of this conversation; this one stays in /resume',
    hint: '',
    local: true,
  },
  {
    name: 'export',
    description: 'Copy the whole conversation as text, and save it to a file',
    hint: '',
    local: true,
  },
  {
    name: 'tasks',
    aliases: ['bashes'],
    description: 'Background commands and agents: output, stop',
    hint: '',
    local: true,
  },
  {
    name: 'background',
    aliases: ['bg'],
    description: 'Let what Claude waits for go on in the background',
    hint: '',
    local: true,
  },
  {
    name: 'diff',
    description: 'What changed in the folder (git)',
    hint: '',
    local: true,
  },
  {
    name: 'mcp',
    description: 'MCP servers: state, reconnect, turn off',
    hint: '',
    local: true,
  },
  {
    name: 'permissions',
    aliases: ['allowed-tools'],
    description: 'The permission rules in force',
    hint: '',
    local: true,
  },
  {
    name: 'hooks',
    description: 'The hooks in force',
    hint: '',
    local: true,
  },
  {
    name: 'skills',
    description: 'The skills of this session and what they cost in context',
    hint: '',
    local: true,
  },
  {
    name: 'agents',
    description: 'The agents Claude can start here',
    hint: '',
    local: true,
  },
  {
    name: 'memory',
    description: 'Memory files: open one to read it',
    hint: '',
    local: true,
  },
  {
    name: 'context',
    description: 'What fills the context window',
    hint: '',
    local: true,
  },
  {
    name: 'usage',
    aliases: ['cost'],
    description: 'Cost and tokens of this session, plan limits',
    hint: '',
    local: true,
  },
  {
    name: 'status',
    description: "Show the session's facts",
    hint: '',
    local: true,
  },
  // What Claude Code draws as screens of its terminal: the pane's own sheets (screens.js).
  ...SCREEN_COMMANDS,
  {
    name: 'help',
    description: 'Keys and commands of this pane',
    hint: '',
    local: true,
  },
  { name: 'stop', description: 'Stop Claude', hint: '', local: true },
  {
    name: 'exit',
    aliases: ['quit'],
    description: 'Put the conversation to sleep (the next message wakes it)',
    hint: '',
    local: true,
  },
  {
    name: 'restart',
    description: 'Restart Claude Code and continue this conversation',
    hint: '',
    local: true,
  },
];

// A status line's text as lines of coloured runs, worked out once per text.
function cachedRuns(composer, text) {
  if (composer.statusFor !== text) {
    composer.statusFor = text;
    const lines = [[]];
    for (const run of ansiRuns(text)) {
      const parts = run.text.split('\n');
      parts.forEach((part, i) => {
        if (i > 0) lines.push([]);
        if (part) lines[lines.length - 1].push({ ...run, text: part });
      });
    }
    composer.statusRuns = lines.filter(line => line.length);
  }
  return composer.statusRuns;
}

export class Composer {
  constructor(view) {
    this.v = view;
    this.files = []; // attached: { id, path, name, picture, show, there: Promise, error }
    this.typed = ['', ''];
    this.hasFocus = false;
    this.pick = null; // the list row chosen with the arrows, for `pickText`
    this.pickText = null;
    this.top = 0;
    this.closedAt = null; // the text Esc closed the list at
    this.mention = null;
    this.fileKey = null;
    this.fileItems = [];
    this.fileLists = new Map();
    this.fileSeq = 0;
    this.filePick = 0;
    this.fileTop = 0;
    this.fileClosed = null;
    this.past = null; // walking the prompts typed before: { at, text }
    this.prompts = null;
    this.loadingPrompts = null;
    this.sent = [];
    this.picker = null; // "mode" | "model": the open control
    this.search = null; // looking through earlier prompts (Ctrl+R): { input, pick, top }
    this.error = null;
    this.returnedSeq = 0;
    this.mode = null;
    this.sending = 0;
  }

  init(cx) {
    const draft =
      (!checking() && localStorage.getItem(`draft:${this.v.slot}`)) || '';
    this.input = TextareaState.new({
      placeholder: 'Ask Claude…',
      value: draft,
    });
    this.input.set_auto_grow(1, MAX_ROWS);
    this.typed = [draft, draft];
    // Texts folded out of the box when they were pasted, by the number in their token.
    this.pastes = new Map();
    try {
      if (!checking())
        this.pastes = new Map(
          JSON.parse(localStorage.getItem(`pastes:${this.v.slot}`) ?? '[]')
        );
    } catch {
      this.pastes = new Map();
    }
    this.pasteSeq = Math.max(0, ...this.pastes.keys());
    this.input.on('change', (_e, cx) => this.changed(cx));
    this.input.on('submit', (e, cx) => {
      if (!e?.shift) cx.spawn(async cx => this.submit(cx));
    });
    this.input.on('focus', (_e, cx) => {
      this.hasFocus = true;
      cx.notify();
    });
    this.input.on('blur', (_e, cx) => {
      this.hasFocus = false;
      cx.notify();
    });
    this.input.on('paste_other', (_e, cx) =>
      cx.spawn(async cx => this.paste(cx, undefined))
    );
    bindKeys(cx);
  }

  get session() {
    return this.v.session;
  }

  focus() {
    (this.search?.input ?? this.input).focus();
  }

  text() {
    return this.input.value();
  }

  empty() {
    return !this.text().trim() && !this.files.length;
  }

  // -- what follows the text ------------------------------------------------------------------

  changed(cx) {
    const text = this.input.value();
    if (text !== this.typed[1]) {
      // A long text that arrived in one step (a paste) is folded into a token.
      const chunk = insertedChunk(this.typed[1], text);
      const lines = chunk ? foldable(chunk.text) : 0;
      if (lines) {
        this.pasteSeq += 1;
        this.pastes.set(this.pasteSeq, chunk.text);
        this.savePastes();
        const token = pasteToken(this.pasteSeq, lines);
        const next =
          text.slice(0, chunk.at) + token + text.slice(chunk.at + chunk.text.length);
        return this.setText(next, cx, chunk.at + token.length);
      }
      this.typed = [this.typed[1], text];
    }
    this.draftDirty = true; // saved by the pane's clock, not at every key
    const hadError = Boolean(this.error);
    this.error = null;
    if (this.past && text !== this.past.text) this.past = null;
    const mode = modeOf(text);
    if (mode === 'slash' && text !== this.pickText) {
      this.pick = null;
      this.top = 0;
      this.pickText = text;
    }
    this.mode = mode;
    const cursor = Math.min(
      this.input.selected_range()?.start ?? text.length,
      text.length
    );
    const mention = mentionAt(text, cursor) ?? folderArgAt(text, cursor);
    if (mention) {
      const key = `${this.v.cwd ?? ''}|${mention.dir ? 'dir:' : ''}${mention.query}`;
      if (key !== this.fileKey) {
        this.fileKey = key;
        this.filePick = 0;
        this.fileTop = 0;
      }
      this.mention = mention;
      this.searchFiles(cx);
    } else this.mention = null;
    // Typing plain words changes nothing the pane draws besides the text itself, which
    // the text field shows on its own: the whole pane is drawn again only when something
    // else changes with it (the box got its first character or lost its last, a list is
    // open, the kind of input changed, an error line went away).
    const sign = [
      mode,
      Boolean(text.trim()),
      Boolean(mention),
      mode === 'slash' || mention ? text : '',
      Boolean(this.v.session.state.suggestion) && !text,
    ].join('|');
    if (sign !== this.sign || hadError || this.picker) {
      this.sign = sign;
      cx.notify();
    }
  }

  // The draft, kept for the next time the pane opens. Called by the pane's clock.
  saveDraft() {
    if (!this.draftDirty || checking()) return;
    this.draftDirty = false;
    localStorage.setItem(`draft:${this.v.slot}`, this.input.value());
  }

  savePastes() {
    if (checking()) return;
    if (this.pastes.size)
      localStorage.setItem(`pastes:${this.v.slot}`, JSON.stringify([...this.pastes]));
    else localStorage.removeItem(`pastes:${this.v.slot}`);
  }

  setText(text, cx, cursor) {
    this.typed = [text, text];
    this.input.set_value(text);
    const at = cursor ?? text.length;
    this.input.set_selected_range({ start: at, end: at });
    this.changed(cx);
  }

  // The commands a "/" lists: Claude Code's own (as the live session reports them), then the pane's.
  commands() {
    const live = (this.session.state.commands ?? []).map(c => ({
      name: c.name,
      description: c.description ?? '',
      hint: c.argumentHint ?? '',
      aliases: c.aliases ?? [],
      source: c.plugin ? c.plugin : c.builtin ? 'claude' : 'skill',
    }));
    const names = new Set(LOCAL.flatMap(c => [c.name, ...(c.aliases ?? [])]));
    return [
      ...LOCAL.map(c => ({ ...c, source: 'pane', order: 1 })),
      ...live.filter(c => !names.has(c.name)),
    ];
  }

  // The "/" list for a text: { items, pick, top } or null.
  slash(text) {
    const query = slashQuery(text);
    if (query === null || text === this.closedAt) return null;
    const items = matches(this.commands(), query);
    if (!items.length) return null;
    const mine = this.pickText === text;
    const pick =
      mine && this.pick !== null
        ? Math.min(this.pick, items.length - 1)
        : highlighted(items);
    return {
      kind: 'slash',
      items,
      pick,
      top: windowTop(
        mine ? this.top : 0,
        Math.max(pick, 0),
        items.length,
        ROWS
      ),
    };
  }

  // What floats over the box now: earlier prompts while they are looked through, files
  // for an "@", commands for a "/", or nothing.
  menu() {
    if (this.search) return this.searchMenu();
    const text = this.text();
    if (
      this.mention &&
      this.fileItems.length &&
      this.fileClosed !== this.fileKey
    ) {
      const count = this.fileItems.length;
      const pick = Math.min(this.filePick, count - 1);
      return {
        kind: 'file',
        dir: Boolean(this.mention.dir),
        items: this.fileItems,
        pick,
        top: windowTop(this.fileTop, pick, count, ROWS),
      };
    }
    return this.mode === 'slash' ? this.slash(text) : null;
  }

  searchFiles(cx) {
    const key = this.fileKey;
    const query = this.mention.query;
    const dir = Boolean(this.mention.dir);
    const had = this.fileLists.get(key);
    if (had) {
      this.fileItems = had;
      this.listIsDirs = dir;
      return;
    }
    // A folder list is exact for what is typed: the one before it must not be picked from
    // while the new one is on its way. The same when "@" files and folders change places.
    if (dir || this.listIsDirs !== dir) this.fileItems = [];
    this.listIsDirs = dir;
    if (checking()) return;
    const seq = (this.fileSeq += 1);
    cx.timer.after(SEARCH_MS, cx => {
      if (seq !== this.fileSeq) return;
      cx.spawn(async cx => {
        const args = dir
          ? ['dirs', '--prefix', query, '--limit', '40']
          : ['files', '--query', query, '--limit', '40'];
        if (this.v.cwd) args.push('--cwd', this.v.cwd);
        let items = (await this.session.far(args, 15000)).data?.items ?? null;
        if (!items) return;
        // The session's agents can be named the same way: @agent-<name>.
        const q = query.toLowerCase();
        const agents = dir
          ? []
          : (this.session.state.session.agents ?? [])
              .map(name => `agent-${name}`)
              .filter(name => q && name.toLowerCase().includes(q));
        if (agents.length)
          items = q.startsWith('ag') ? [...agents, ...items] : [...items.slice(0, 30), ...agents];
        if (this.fileLists.size > 300) this.fileLists.clear();
        this.fileLists.set(key, items);
        if (this.fileKey !== key) return;
        this.fileItems = items;
        cx.notify();
      });
    });
  }

  acceptFile(path, cx) {
    const text = this.text();
    const cursor = Math.min(
      this.input.selected_range()?.start ?? text.length,
      text.length
    );
    const folder = folderArgAt(text, cursor);
    if (folder) {
      // A folder argument is completed as typed in a shell: no "@", and one can go deeper.
      this.setText(
        text.slice(0, folder.start) + path + text.slice(cursor),
        cx,
        folder.start + path.length
      );
      return this.input.focus();
    }
    const token = mentionAt(text, cursor);
    if (!token) return;
    const next = applyMention(text, token, cursor, path);
    this.setText(next.text, cx, next.cursor);
    this.input.focus();
  }

  complete(command, cx) {
    this.setText(`/${command.name} `, cx);
    this.input.focus();
  }

  // -- keys -----------------------------------------------------------------------------------

  listKey(key, cx) {
    const m = this.menu();
    if (!m) {
      if (key === 'tab') return this.acceptSuggestion(cx);
      return this.walkHistory(key === 'up' ? 1 : -1, cx);
    }
    if (m.kind === 'history') {
      if (key === 'tab') return this.acceptPrompt(cx);
      this.search.pick = step(m.pick, m.items.length, key === 'down' ? 1 : -1);
      this.search.top = windowTop(m.top, this.search.pick, m.items.length, ROWS);
      return cx.notify();
    }
    if (key === 'tab') {
      if (m.kind === 'file') return this.acceptFile(m.items[m.pick], cx);
      return this.complete(m.items[Math.max(m.pick, 0)], cx);
    }
    const by = key === 'down' ? 1 : -1;
    if (m.kind === 'file') {
      this.filePick = step(m.pick, m.items.length, by);
      this.fileTop = windowTop(m.top, this.filePick, m.items.length, ROWS);
    } else {
      this.pick = step(m.pick, m.items.length, by);
      this.pickText = this.text();
      this.top = windowTop(m.top, this.pick, m.items.length, ROWS);
    }
    cx.notify();
  }

  // Esc: closes what is open; else stops Claude; else gives a pending prompt its "no".
  escape(cx) {
    if (this.picker) {
      this.picker = null;
      return cx.notify();
    }
    if (this.search) return this.closeSearch(cx);
    const m = this.menu();
    if (m) {
      if (m.kind === 'file') this.fileClosed = this.fileKey;
      else this.closedAt = this.text();
      return cx.notify();
    }
    this.v.escape(cx);
  }

  acceptSuggestion(cx) {
    const s = this.session.state.suggestion;
    if (s && !this.text()) this.setText(s, cx);
  }

  // The folder's prompts from Claude Code's history file, read once; `then` when the
  // answer came. One that did not come (the call failed, or the app dropped it) leaves
  // the pane with its own prompts for now: the folder's are asked for again at the next
  // walk that starts from the box's own text.
  loadPrompts(cx, then) {
    if (this.prompts || this.loadingPrompts || checking()) return;
    const args = ['prompts', '--limit', '300'];
    if (this.v.cwd) args.push('--cwd', this.v.cwd);
    this.loadingPrompts = this.session.far(args, 15000);
    cx.spawn(async cx => {
      const got = await this.loadingPrompts;
      this.loadingPrompts = null;
      this.prompts = got.ok ? (got.data.prompts ?? []) : null;
      then?.(cx, !got.ok);
      cx.notify();
    });
  }

  // The prompts typed before, newest first: what this pane sent, this conversation's own
  // prompts (a headless session is not in Claude Code's history file), then the folder's
  // history.
  earlier() {
    const own = this.session.state.items
      .filter(row => row.kind === 'user' && row.text)
      .map(row => row.text)
      .reverse();
    const seen = new Set();
    return [...this.sent, ...own, ...(this.prompts ?? [])].filter(p =>
      seen.has(p) ? false : seen.add(p)
    );
  }

  // Up and down in an empty box walk the prompts typed before in this folder.
  // `unread`: the folder's prompts could not be read just now: this walk goes without them.
  walkHistory(by, cx, unread = false) {
    if (this.text() && !this.past) return;
    if (!this.prompts && !unread && !this.past) {
      this.loadPrompts(cx, (cx, failed) => this.walkHistory(by, cx, failed));
      return;
    }
    const list = this.earlier();
    const at = stepHistory(this.past?.at ?? null, list.length, by);
    if (at === (this.past?.at ?? null)) return;
    const text = at === null ? '' : list[at];
    this.past = at === null ? null : { at, text };
    this.typed = [text, text];
    this.input.set_value(text);
    this.input.set_selected_range({ start: text.length, end: text.length });
    this.mode = modeOf(text);
    cx.notify();
  }

  // -- looking through earlier prompts (Ctrl+R) -------------------------------------------------

  // The box becomes a field to look through the prompts typed before: what is typed is
  // the words to look for, the list over the box shows the prompts that hold them. What
  // was being written stays in its own field, untouched, and is back when this closes.
  openSearch(cx, text = '') {
    // Again while it is open: the next one further back, as in a shell.
    if (this.search && !text) return this.listKey('down', cx);
    if (!this.searchInput) {
      const input = InputState.new({ placeholder: 'Search earlier prompts…' });
      input.on('change', (_e, cx) => {
        if (!this.search) return;
        this.search.pick = 0;
        this.search.top = 0;
        cx.notify();
      });
      input.on('submit', (_e, cx) => this.acceptPrompt(cx));
      // While the field has the keyboard, the pane must not take its keys for the box.
      input.on('focus', () => {
        this.v.fieldFocus = input;
      });
      // It lives while it has the keyboard. A click on one of the list's rows takes the
      // keyboard for a moment too: that is given time to land.
      input.on('blur', (_e, cx) => {
        if (this.v.fieldFocus === input) this.v.fieldFocus = null;
        cx.timer.after(250, cx => {
          if (this.search && this.v.fieldFocus !== input) this.closeSearch(cx, false);
        });
      });
      this.searchInput = input;
    }
    this.searchInput.set_value(text);
    this.search = { input: this.searchInput, pick: 0, top: 0 };
    this.picker = null;
    this.loadPrompts(cx);
    this.focus();
    cx.timer.after(40, () => this.focus());
    cx.notify();
  }

  // Back to the box as it was. `focus`: the keyboard goes back to it too.
  closeSearch(cx, focus = true) {
    if (!this.search) return;
    this.search = null;
    if (this.v.fieldFocus === this.searchInput) this.v.fieldFocus = null;
    if (focus) {
      this.focus();
      // The box is drawn again in the frame that follows.
      cx.timer.after(40, () => this.focus());
    }
    cx.notify();
  }

  searchMenu() {
    const items = promptsWith(this.earlier(), this.search.input.value());
    // Never below the first: a key pressed while the prompts were still coming left -1.
    const pick = Math.max(0, Math.min(this.search.pick, items.length - 1));
    return {
      kind: 'history',
      items,
      pick,
      top: windowTop(this.search.top, Math.max(pick, 0), items.length, ROWS),
    };
  }

  // Puts an earlier prompt in the box, not sent: the list's pick, or `text`.
  acceptPrompt(cx, text) {
    if (!this.search) return;
    const m = this.menu();
    const picked = text ?? m.items[m.pick];
    if (picked === undefined) return;
    this.closeSearch(cx);
    // The draft it replaces takes its folded pastes with it: an earlier prompt may hold
    // a "[Pasted text #1 …]" of its own, which must not be filled with this pane's.
    this.pastes = new Map();
    this.savePastes();
    this.setText(picked, cx);
  }

  cycleMode(cx) {
    const s = this.session.state.session;
    this.v.setMode(
      nextMode(s.mode ?? 'default', {
        bypass: true,
        auto: (this.session.state.models ?? []).some(m => m.supportsAutoMode),
      }),
      cx
    );
  }

  // -- pictures and files ---------------------------------------------------------------------

  // Attaches a file to the message being written. A picture gets a copy in the app's home
  // (where `image()` may read it); for a session on another machine the upload starts at
  // once, so Enter does not wait for it.
  attach(path, cx) {
    if (!path || this.files.some(f => f.path === path)) return;
    const picture = isPicture(path) || needsConversion(path);
    const file = {
      id: (pictures += 1),
      path,
      name: baseName(path),
      picture,
      show: null,
      there: null,
      error: null,
    };
    this.files = [...this.files, file];
    file.there = (async () => {
      let local = path;
      if (picture) {
        local = await this.keepPicture(path, file.id);
        file.show = local.startsWith(`${appHome()}/`)
          ? local.slice(appHome().length + 1)
          : null;
        this.v.refreshSoon();
        cx.notify?.();
      }
      file.local = local;
      if (!this.session.machine) return local;
      // Under the session's deadline: a call the app dropped would otherwise leave the
      // file "sending" for ever, and the message waiting on it.
      return this.session.guard(
        upload(this.session.machine, local, `${Date.now()}-${file.id}-${baseName(local)}`),
        200000,
        'copying the file'
      );
    })().catch(e => {
      file.error = String(e?.message ?? e);
      return null;
    });
    cx.spawn(async cx => {
      await file.there;
      cx.notify();
    });
    cx.notify();
  }

  // A picture's copy under the app's home, as PNG when Claude cannot read its format.
  async keepPicture(path, id) {
    const home = appHome();
    if (path.startsWith(`${home}/${DATA}/`) && !needsConversion(path))
      return path;
    await fs.mkdir(`${home}/${DATA}`, { recursive: true });
    if (needsConversion(path) && appWindow()?.platform === 'macos') {
      const out = `${home}/${DATA}/pic-${Date.now()}-${id}.png`;
      const r = await exec(
        'sips',
        ['-s', 'format', 'png', path, '--out', out],
        { timeout: 20000 }
      );
      if (r.code === 0) return out;
    }
    const out = `${home}/${DATA}/pic-${Date.now()}-${id}.${extension(path) || 'png'}`;
    // `cp`, not fs: a mod may read only under the home folder, and screenshots that are
    // dragged in come from the system's temporary folders.
    const copied = await exec('cp', [path, out], { timeout: 20000 });
    if (copied.code !== 0)
      throw new Error(copied.stderr.trim() || `cannot copy ${path}`);
    return out;
  }

  detach(id, cx) {
    this.files = this.files.filter(f => f.id !== id);
    this.input.focus();
    cx.notify();
  }

  // Cmd+V: copied files and pictures are attached; anything else is pasted as text.
  async paste(cx, text) {
    let items = [];
    if (appWindow()?.platform === 'macos' && !checking()) {
      const picture = `${appHome()}/${DATA}/paste-${Date.now()}-${pictures + 1}.png`;
      try {
        await fs.mkdir(`${appHome()}/${DATA}`, { recursive: true });
        const args = [
          '-l',
          'JavaScript',
          `${appHome()}/mods/${MOD}/clipboard.jxa`,
          picture,
        ];
        if (this.v.p.pasteboard) args.push(this.v.p.pasteboard);
        items = parseClipboard(
          (await exec('osascript', args, { timeout: 10000 })).stdout
        );
      } catch {
        items = [];
      }
    }
    if (items.length) for (const item of items) this.attach(item.path, cx);
    else if (text) {
      // Into the field that has the keyboard: the search's while it is open.
      (this.search?.input ?? this.input).replace(text);
      this.changed(cx);
    }
  }

  dropped(paths, cx) {
    for (const path of paths ?? []) this.attach(path, cx);
    this.input.focus();
  }

  // -- sending --------------------------------------------------------------------------------

  // Enter. Whatever goes wrong here is said in the box's own line, never lost.
  async submit(cx) {
    // While earlier prompts are searched, "send" picks one: the draft underneath is not
    // what the person is looking at.
    if (this.search) return this.acceptPrompt(cx);
    try {
      await this.submitText(cx);
    } catch (e) {
      this.error = `Not sent: ${e?.message ?? e}`;
      cx.notify();
    }
  }

  async submitText(cx) {
    // Enter on an open "@" list completes the path and sends nothing.
    const now = this.text();
    const before = now === this.typed[1] ? this.typed[0] : this.typed[1];
    const at = enterAt(now, before);
    const token = at >= 0 ? mentionAt(before, at) : null;
    if (token) {
      const key = `${this.v.cwd ?? ''}|${token.query}`;
      const items = this.fileLists.get(key);
      if (key !== this.fileClosed && items?.length) {
        const next = applyMention(
          before,
          token,
          at,
          items[
            Math.min(key === this.fileKey ? this.filePick : 0, items.length - 1)
          ]
        );
        this.setText(next.text, cx, next.cursor);
        return;
      }
    }
    let text = messageOnEnter(now, this.typed);
    const s = this.slash(text);
    if (s && s.pick >= 0) {
      const picked = s.items[s.pick];
      // A command that takes arguments is completed for them; one that takes none runs.
      if (
        picked.hint &&
        (!picked.local || picked.hint.startsWith('<')) &&
        text.trim() !== `/${picked.name}`
      )
        return this.complete(picked, cx);
      text = `/${picked.name}`;
    }
    const files = this.files;
    if (!text.trim() && !files.length) {
      this.setText(text, cx);
      return;
    }
    // What was folded away when it was pasted goes out in full.
    text = expandPastes(text, this.pastes);
    // A prompt Claude waits on takes the text as its answer.
    if (
      this.session.state.asks.length &&
      text.trim() &&
      !text.startsWith('/')
    ) {
      this.clear(cx);
      return this.v.answerWithText(text, cx);
    }
    // "!" first: a shell command, run in the session's folder and told to Claude.
    if (text.startsWith('!') && !files.length && text.trim().length > 1) {
      this.clear(cx);
      this.v.sticky();
      try {
        await this.session.send({ op: 'bash', command: text.slice(1).trim() });
        this.sent = [text, ...this.sent.filter(p => p !== text)].slice(0, 50);
      } catch (e) {
        this.setText(text, cx);
        this.error = `Not run: ${e?.message ?? e}`;
      }
      cx.notify();
      return;
    }
    const command = commandOf(text);
    if (command && !files.length) {
      const local = LOCAL.find(
        c => c.name === command.name || (c.aliases ?? []).includes(command.name)
      );
      if (local) {
        this.clear(cx);
        return this.v.runLocal(local.name, command.args, cx);
      }
      // A command that only draws a screen in the terminal has nothing to answer with
      // here: say so, and how to get to it.
      const known = (this.session.state.commands ?? []).some(c => c.name === command.name);
      if (!known && SCREENS.has(command.name)) {
        this.clear(cx);
        this.error = `/${command.name} opens a screen in the terminal. /terminal continues this conversation there.`;
        cx.notify();
        return;
      }
    }
    this.clear(cx);
    this.sending += 1;
    this.v.sticky();
    cx.notify();
    try {
      const images = [];
      const others = [];
      const shown = [];
      for (const file of files) {
        const there = await file.there;
        if (!there)
          throw new Error(
            `${file.name} was not copied to Claude's machine (${file.error})`
          );
        if (file.picture) {
          images.push(there);
          shown.push(file.show);
        } else others.push(there);
      }
      await this.session.user({
        text,
        images,
        files: others,
        local: { images: shown },
        takeBack: true, // the person's own message brings a handed-off conversation back
      });
      if (text.trim())
        this.sent = [text, ...this.sent.filter(p => p !== text)].slice(0, 50);
    } catch (e) {
      this.files = [...files, ...this.files];
      this.setText(this.text() ? `${text}\n${this.text()}` : text, cx);
      this.error = `Not sent: ${e?.message ?? e}`;
    }
    this.sending -= 1;
    cx.notify();
  }

  clear(cx) {
    this.closedAt = null;
    this.files = [];
    this.past = null;
    this.pastes = new Map();
    this.savePastes();
    this.setText('', cx);
  }

  // A queued message that was cancelled comes back to the box.
  takeReturned(cx) {
    this.settleUnsent(cx);
    // Every message a Stop gave back, in the order they were typed, above what is there.
    const back = (this.session.state.returned ?? []).filter(r => r.seq > this.returnedSeq);
    if (!back.length) return;
    this.returnedSeq = back[back.length - 1].seq;
    const texts = back.map(r => r.text).filter(Boolean);
    if (!texts.length) return;
    const had = this.text();
    cx.timer.after(0, cx => {
      this.setText([...texts, ...(had ? [had] : [])].join('\n'), cx);
      cx.notify();
    });
  }

  // A message that came back with "Not sent" and arrived all the same (the log shows it):
  // the copy in the box goes, as long as nobody changed it.
  settleUnsent(cx) {
    const u = this.session.unsent;
    if (!u) return;
    const s = this.session.state;
    if (!s.byId.has(`user:${u.uuid}`) && !s.queue.some(q => q.uuid === u.uuid)) return;
    this.session.unsent = null;
    if (this.text() !== u.text) return;
    cx.timer.after(0, cx => {
      this.error = null;
      this.files = [];
      this.setText('', cx);
      cx.notify();
    });
  }

  // -- drawing --------------------------------------------------------------------------------

  chips(t) {
    const labels = labelsOf(this.files);
    return h_flex()
      .id(`${this.v.key}-chips`)
      .w_full()
      .gap(6)
      .flex_wrap()
      .pb(6)
      .children(
        this.files.map((file, index) => {
          const close = div()
            .id(`${this.v.key}-chip-x-${file.id}`)
            .size(16)
            .flex()
            .items_center()
            .justify_center()
            .rounded(8)
            .cursor_pointer()
            .text_color(t.dim)
            .hover(s => s.bg(t.hover).text_color(t.foreground))
            .on_click((_e, cx) => this.detach(file.id, cx))
            .child(icon('x', 10));
          if (file.picture && file.show) {
            return h_flex()
              .id(`${this.v.key}-chip-${file.id}`)
              .h(48)
              .pr(4)
              .gap(6)
              .items_center()
              .rounded(8)
              .border_1()
              .border_color(file.error ? t.bad : t.line)
              .bg(t.background)
              .child(
                div()
                  .h(46)
                  .min_w(46)
                  .max_w(140)
                  .flex_none()
                  .rounded(7)
                  .overflow_hidden()
                  .child(image(file.show).h(46).flex_none())
              )
              .child(
                div()
                  .text_size(SIZE.tiny)
                  .text_color(file.error ? t.bad : t.muted)
                  .child(file.error ? 'not copied' : labels[index])
              )
              .child(close);
          }
          return h_flex()
            .id(`${this.v.key}-chip-${file.id}`)
            .h(24)
            .pl(8)
            .pr(4)
            .gap(5)
            .items_center()
            .rounded(6)
            .bg(t.selected)
            .text_size(SIZE.tiny)
            .text_color(file.error ? t.bad : t.muted)
            .child(icon(file.picture ? 'image' : 'clip', 11))
            .child(
              div()
                .max_w(260)
                .truncate()
                .child(
                  file.error
                    ? `${labels[index]}: ${oneLine(file.error, 60)}`
                    : labels[index]
                )
            )
            .child(close);
        })
      );
  }

  list(t, m) {
    const v = this.v;
    const row = (item, offset) => {
      const index = m.top + offset;
      const line = h_flex()
        .id(`${v.key}-menu-${index}`)
        .w_full()
        .h(28)
        .px(8)
        .gap(10)
        .items_center()
        .rounded(6)
        .cursor_pointer()
        .when(index === m.pick, el => el.bg(t.selected))
        .hover(s => s.bg(t.hover));
      if (m.kind === 'history') {
        const more = item.split('\n').length - 1;
        return line
          .on_click((_e, cx) => this.acceptPrompt(cx, item))
          .child(
            div()
              .flex_1()
              .min_w(0)
              .truncate()
              .text_color(t.foreground)
              .child(oneLine(item, 240))
          )
          .when(more > 0, el =>
            el.child(
              div()
                .flex_none()
                .text_size(SIZE.tiny)
                .text_color(t.dim)
                .child(`+${more} ${more === 1 ? 'line' : 'lines'}`)
            )
          );
      }
      if (m.kind === 'file') {
        const cut = item.replace(/\/$/, '').lastIndexOf('/');
        return line
          .on_click((_e, cx) => this.acceptFile(item, cx))
          .child(
            icon(
              item.endsWith('/') ? 'folder' : item.startsWith('agent-') ? 'bot' : 'file',
              12,
              t.dim
            )
          )
          .child(
            div()
              .flex_none()
              .max_w(360)
              .truncate()
              .font_family(v.font)
              .text_size(SIZE.code - 0.5)
              .text_color(t.foreground)
              .child(item.slice(cut + 1))
          )
          .child(
            div()
              .flex_1()
              .min_w(0)
              .truncate()
              .font_family(v.font)
              .text_size(SIZE.tiny)
              .text_color(t.dim)
              .child(cut > 0 ? item.slice(0, cut) : '')
          );
      }
      return line
        .on_click((_e, cx) => this.complete(item, cx))
        .child(
          div()
            .flex_none()
            .font_family(v.font)
            .text_size(SIZE.code - 0.5)
            .text_color(t.foreground)
            .child(`/${item.name}`)
        )
        .when(Boolean(item.hint), el =>
          el.child(
            div()
              .flex_none()
              .max_w(220)
              .truncate()
              .font_family(v.font)
              .text_size(SIZE.tiny)
              .text_color(t.dim)
              .child(item.hint)
          )
        )
        .child(
          div()
            .flex_1()
            .min_w(0)
            .truncate()
            .text_color(t.muted)
            .child(oneLine(item.description, 200))
        )
        .child(
          div()
            .flex_none()
            .text_size(SIZE.tiny)
            .text_color(t.dim)
            .child(item.source ?? '')
        );
    };
    const shown = m.items.slice(m.top, m.top + ROWS);
    const count =
      m.items.length > ROWS
        ? `${m.top + 1}–${m.top + shown.length} of ${m.items.length}`
        : null;
    const hint =
      m.kind === 'history'
        ? m.items.length
          ? '↵ puts it in the box · esc close'
          : this.loadingPrompts
            ? 'Reading the prompts typed before…'
            : this.search.input.value()
              ? 'No earlier prompt has that'
              : 'No earlier prompts yet'
        : m.dir
        ? 'tab completes · ↵ runs the command'
        : m.kind === 'file'
        ? '↵ or tab to pick'
        : '↵ run · tab complete · esc close';
    return v_flex()
      .id(`${v.key}-menu`)
      .w_full()
      .p(4)
      .rounded(10)
      .bg(t.popover ?? t.surface)
      .border_1()
      .border_color(t.line)
      .shadow_md()
      .text_size(SIZE.small)
      .children(shown.map(row))
      .child(
        h_flex()
          .px(8)
          .pt(4)
          .pb(2)
          .justify_between()
          .text_size(SIZE.tiny)
          .text_color(t.dim)
          .child(div().child(hint))
          .child(div().child(count ?? ''))
      );
  }

  options(t, rows, onPick) {
    const v = this.v;
    return v_flex()
      .id(`${v.key}-options`)
      .w(320)
      .p(4)
      .rounded(10)
      .bg(t.popover ?? t.surface)
      .border_1()
      .border_color(t.line)
      .shadow_md()
      .text_size(SIZE.small)
      .children(
        rows.map((row, index) =>
          h_flex()
            .id(`${v.key}-option-${index}`)
            .w_full()
            .min_h(34)
            .px(8)
            .py(4)
            .gap(8)
            .items_center()
            .rounded(6)
            .cursor_pointer()
            .hover(s => s.bg(t.hover))
            .when(Boolean(row.current), el => el.bg(t.selected))
            .on_click((_e, cx) => {
              this.picker = null;
              onPick(row, cx);
              cx.notify();
            })
            .child(
              row.glyph
                ? icon(row.glyph, 13, row.color ?? t.muted)
                : div().w(13)
            )
            .child(
              v_flex()
                .flex_1()
                .min_w(0)
                .child(div().text_color(t.foreground).child(row.label))
                .when(Boolean(row.about), el =>
                  el.child(
                    div()
                      .text_size(SIZE.tiny)
                      .text_color(t.dim)
                      .truncate()
                      .child(row.about)
                  )
                )
            )
            .when(Boolean(row.current), el =>
              el.child(icon('check', 12, t.accent))
            )
        )
      );
  }

  control(t, id, label, glyph, color, open, content) {
    const v = this.v;
    const trigger = h_flex()
      .id(`${v.key}-ctl-${id}`)
      .h(24)
      .px(7)
      .gap(5)
      .items_center()
      .flex_none()
      .rounded(6)
      .cursor_pointer()
      .text_size(SIZE.tiny + 0.5)
      .text_color(color ?? t.muted)
      .hover(s => s.bg(t.hover))
      .when(open, el => el.bg(t.selected))
      .on_mouse_down('left', (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => {
        this.picker = this.picker === id ? null : id;
        cx.notify();
      })
      .child(icon(glyph, 12))
      .child(div().child(label))
      .child(icon('chevron-down', 9, t.dim));
    return Popup.new(`${v.key}-pop-${id}`, trigger)
      .anchor('bottom_left')
      .when(open && Boolean(content), el => el.content(content));
  }

  render(t) {
    const v = this.v;
    const s = this.session.state;
    const busy = isBusy(s);
    const asking = s.asks.length > 0;
    const m = this.menu();
    const walks = !this.text() || Boolean(this.past);
    const listContext = Boolean(m) || walks;
    const modeKey = s.session.mode ?? 'default';
    const mode = MODES[modeKey] ?? MODES.default;
    const modeColor =
      mode.tone === 'muted' ? t.muted : (t[mode.tone] ?? t.muted);
    const bash = this.mode === 'bash';
    const edge = this.error
      ? t.bad
      : bash
        ? t.magenta
        : this.hasFocus || this.search
          ? alpha(t.accent, 0.7)
          : t.line;
    // Before the first turn says which model answers: the one asked for, as the list of
    // models resolves it, else the default's.
    const asked = s.session.asked ?? v.p.opts?.model ?? 'default';
    const model = (
      s.session.pendingModel ??
      s.session.modelUsed ??
      s.session.model ??
      s.settings?.model ??
      (s.models ?? []).find(x => x.value === asked)?.resolvedModel ??
      (asked === 'default' ? 'model' : asked)
    )
      .replace(/^claude-/, '')
      .replace(/[@-]\d{8}$/, '')
      .replace(/\[1m\]$/, '');
    // While earlier prompts are looked through, Enter picks one: nothing to send.
    const hasText =
      !this.search && (Boolean(this.text().trim()) || this.files.length > 0);
    const placeholder = asking
      ? 'Answer, or tell Claude what to do instead…'
      : busy
        ? 'Queue a message…'
        : s.suggestion && !this.text()
          ? `${s.suggestion}   (tab)`
          : 'Ask Claude…';
    this.placeholder = placeholder;

    const modeRows = Object.entries(MODES)
      .filter(
        ([key]) =>
          key !== 'dontAsk' &&
          (key !== 'auto' || (s.models ?? []).some(x => x.supportsAutoMode))
      )
      .map(([key, def]) => ({
        key,
        label: def.label,
        about: def.about,
        glyph: def.glyph,
        color: def.tone === 'muted' ? t.muted : t[def.tone],
        current: key === modeKey,
      }));
    const modelRows = (s.models ?? []).map(x => ({
      key: x.value,
      label: x.displayName ?? x.value,
      about: x.description ?? '',
      glyph: 'cpu',
      current:
        x.value === (s.session.pendingModel ?? null) ||
        (x.resolvedModel &&
          (s.session.model ?? '').startsWith(x.resolvedModel)),
    }));
    // Thinking effort, where the session's model takes one.
    const current = (s.models ?? []).find(
      x =>
        x.value === s.session.pendingModel ||
        (x.resolvedModel && (s.session.model ?? '').startsWith(x.resolvedModel))
    );
    const levels =
      current?.supportedEffortLevels ??
      (s.models ?? []).find(x => x.supportsEffort)?.supportedEffortLevels ??
      [];
    const effort = s.session.effort ?? s.settings?.effort ?? null;
    const effortRows = levels.map(level => ({
      key: level,
      label: level,
      glyph: 'zap',
      current: level === effort,
    }));

    const send = div()
      .id(`${v.key}-send`)
      .size(28)
      .flex()
      .flex_none()
      .items_center()
      .justify_center()
      .rounded(14)
      .cursor_pointer()
      .bg(hasText ? t.accent : t.selected)
      .text_color(hasText ? (t.accent_foreground ?? t.background) : t.dim)
      .when(hasText, el => el.hover(st => st.opacity(0.85)))
      .on_click((_e, cx) => cx.spawn(async cx => this.submit(cx)))
      .child(icon('arrow-up', 15));
    const stop = div()
      .id(`${v.key}-stop`)
      .size(28)
      .flex()
      .flex_none()
      .items_center()
      .justify_center()
      .rounded(14)
      .cursor_pointer()
      .bg(alpha(t.bad, 0.16))
      .text_color(t.bad)
      .hover(st => st.bg(alpha(t.bad, 0.28)))
      .on_click((_e, cx) => v.stop(cx))
      .child(icon('stop', 13));
    const used = s.usage.window
      ? Math.min(1, s.usage.context / s.usage.window)
      : 0;

    const field = div()
      .id(`${v.key}-field`)
      .w_full()
      .key_context(BOX)
      .on_action(ACTIONS.escape, (_e, cx) => this.escape(cx))
      .on_action(ACTIONS.mode, (_e, cx) => this.cycleMode(cx))
      .on_action(ACTIONS.prev, (_e, cx) => v.scrollKey('prev', cx))
      .on_action(ACTIONS.next, (_e, cx) => v.scrollKey('next', cx))
      .on_action(ACTIONS.top, (_e, cx) => v.scrollKey('top', cx))
      .on_action(ACTIONS.bottom, (_e, cx) => v.scrollKey('bottom', cx))
      .on_action(ACTIONS.details, (_e, cx) => v.toggleDetails(cx))
      .on_action(ACTIONS.find, (_e, cx) => openFind(v, cx))
      .on_action(ACTIONS.history, (_e, cx) => this.openSearch(cx))
      .on_action(ACTIONS.newline, (_e, cx) => {
        (this.search?.input ?? this.input).replace('\n');
        this.changed(cx);
      })
      .on_action(ACTIONS.background, (_e, cx) => cx.spawn(async cx => v.toBackground(null, cx)))
      .on_action(ACTIONS.paste, (_e, cx) => {
        const text = cx.read_from_clipboard?.();
        cx.spawn(async cx => this.paste(cx, text));
      })
      .child(
        div()
          .id(`${v.key}-field-list`)
          .w_full()
          .when(listContext, el => el.key_context(LIST))
          .on_action(ACTIONS.up, (_e, cx) => this.listKey('up', cx))
          .on_action(ACTIONS.down, (_e, cx) => this.listKey('down', cx))
          .on_action(ACTIONS.tab, (_e, cx) => this.listKey('tab', cx))
          .child(
            // While earlier prompts are looked through, their field stands in for the box's.
            this.search
              ? Input.new(this.search.input)
                  .w_full()
                  .text_size(SIZE.text)
                  .text_color(t.foreground)
              : Textarea.new(this.input)
                  .w_full()
                  .text_size(SIZE.text)
                  .text_color(t.foreground)
                  .when(bash || this.mode === 'slash', el => el.font_family(v.font))
          )
      );

    const card = v_flex()
      .id(`${v.key}-box`)
      .w_full()
      .px(12)
      .pt(10)
      .pb(8)
      .rounded(14)
      .border_1()
      .border_color(edge)
      .bg(t.codeBg)
      .on_drop((e, cx) => this.dropped(e.paths, cx))
      .when(this.files.length > 0, el => el.child(this.chips(t)))
      .child(
        h_flex()
          .w_full()
          .items_start()
          .gap(6)
          .when(bash && !this.search, el =>
            el.child(
              div()
                .pt(1)
                .font_family(v.font)
                .font_bold()
                .text_color(t.magenta)
                .child('!')
            )
          )
          .when(Boolean(this.search), el =>
            el.child(div().pt(3).child(icon('history', 13, t.accent)))
          )
          .child(div().flex_1().min_w(0).child(field))
      )
      .child(
        h_flex()
          .w_full()
          .pt(6)
          .gap(4)
          .items_center()
          .child(
            this.control(
              t,
              'mode',
              mode.short,
              mode.glyph,
              modeColor,
              this.picker === 'mode',
              this.options(t, modeRows, (row, cx) => v.setMode(row.key, cx))
            )
          )
          .child(
            this.control(
              t,
              'model',
              model,
              'cpu',
              t.muted,
              this.picker === 'model',
              modelRows.length
                ? this.options(t, modelRows, (row, cx) =>
                    v.setModel(row.key, cx)
                  )
                : null
            )
          )
          .when(effortRows.length > 0, el =>
            el.child(
              this.control(
                t,
                'effort',
                effort ?? 'effort',
                'zap',
                t.muted,
                this.picker === 'effort',
                this.options(t, effortRows, (row, cx) => v.setEffort(row.key, cx))
              )
            )
          )
          .when(bash, el =>
            el.child(
              div()
                .px(6)
                .text_size(SIZE.tiny)
                .text_color(t.magenta)
                .child('shell command')
            )
          )
          .child(div().flex_1())
          .when(Boolean(this.error), el =>
            el.child(
              div()
                .flex_none()
                .max_w(420)
                .truncate()
                .text_size(SIZE.tiny)
                .text_color(t.bad)
                .child(this.error)
            )
          )
          .when(this.sending > 0, el =>
            el.child(
              div()
                .flex_none()
                .text_size(SIZE.tiny)
                .text_color(t.dim)
                .child('sending…')
            )
          )
          .when(used > 0, el =>
            el.child(
              h_flex()
                .id(`${v.key}-ctx`)
                .flex_none()
                .gap(5)
                .px(4)
                .items_center()
                .cursor_pointer()
                .text_size(SIZE.tiny)
                .text_color(used > 0.85 ? t.bad : used > 0.7 ? t.warn : t.dim)
                .tooltip(
                  `${tokens(s.usage.context)} of ${tokens(s.usage.window)} tokens in context`
                )
                .on_click((_e, cx) => v.runLocal('context', '', cx))
                .child(
                  div()
                    .w(34)
                    .h(4)
                    .rounded(2)
                    .bg(t.selected)
                    .child(
                      div()
                        .h(4)
                        .rounded(2)
                        .w(Math.max(2, Math.round(34 * used)))
                        .bg(used > 0.85 ? t.bad : used > 0.7 ? t.warn : t.muted)
                    )
                )
                .child(div().child(`${Math.round(used * 100)}%`))
            )
          )
          .when(busy && !asking, el => el.child(stop))
          .child(send)
      );

    const suggestion = !this.text() && !busy && !asking ? s.suggestion : null;
    const notes = [...(s.pluginStatus?.entries?.() ?? [])];
    // The person's own status line: their command's words, in their colours.
    const status = s.statusLine
      ? cachedRuns(this, s.statusLine)
          .slice(0, 3)
          .map((runs, index) =>
            h_flex()
              .id(`${v.key}-statusline-${index}`)
              .w_full()
              .h(18)
              .px(4)
              .overflow_hidden()
              .whitespace_nowrap()
              .font_family(v.font)
              .text_size(SIZE.tiny + 0.5)
              .text_color(t.muted)
              .children(
                runs.map((run, k) => {
                  let el = div().flex_none().child(run.text);
                  const color = run.fg
                    ? run.fg.startsWith('#')
                      ? run.fg
                      : (t[run.fg] ?? null)
                    : null;
                  if (color) el = el.text_color(run.dim ? alpha(color, 0.6) : color);
                  else if (run.dim) el = el.text_color(t.dim);
                  if (run.link)
                    el = el
                      .id(`${v.key}-statusline-${index}-${k}`)
                      .cursor_pointer()
                      .on_click((_e, cx) => v.openLink(run.link, cx));
                  return el;
                })
              )
          )
      : [];
    return v_flex()
      .w_full()
      .when(Boolean(suggestion), el =>
        el.child(
          h_flex()
            .id(`${v.key}-suggestion`)
            .w_full()
            .pb(6)
            .gap(6)
            .items_center()
            .cursor_pointer()
            .text_size(SIZE.small)
            .text_color(t.dim)
            .hover(st => st.text_color(t.foreground))
            .on_click((_e, cx) => {
              this.acceptSuggestion(cx);
              this.input.focus();
            })
            .child(
              div()
                .px(5)
                .h(17)
                .flex()
                .items_center()
                .rounded(4)
                .border_1()
                .border_color(t.line)
                .text_size(SIZE.tiny)
                .child('tab')
            )
            .child(div().flex_1().min_w(0).truncate().child(suggestion ?? ''))
        )
      )
      .child(
        Popup.new(`${v.key}-pop-list`, card)
          .w_full()
          .anchor('bottom_left')
          .when(Boolean(m), el =>
            el.content(
              div()
                .w(Math.max(320, Math.min((v.size.width || 800) - 48, 860)))
                .pb(6)
                .child(this.list(t, m))
            )
          )
      )
      .when(status.length > 0, el => el.child(v_flex().w_full().pt(5).children(status)))
      .children(
        notes.map(([plugin, text], index) =>
          div()
            .id(`${v.key}-plugin-status-${index}`)
            .w_full()
            .pt(4)
            .px(4)
            .truncate()
            .text_size(SIZE.tiny)
            .text_color(t.dim)
            .child(`${plugin}: ${text}`)
        )
      );
  }
}
