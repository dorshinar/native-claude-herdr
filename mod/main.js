import * as fs from 'fs/promises';
import { h_flex, v_flex, EditorState, InputState, ScrollHandle, TextView } from 'gpui-base';
// my-claude: a native pane for Claude Code. The session runs headless on its machine behind
// bridge.py (see transport.js); this pane draws its transcript and takes what the person types.
//
// Opened as a pane or a tab with props:
//   { slot, cwd, machine, opts: { model, mode, effort, ... }, resume, fixture }
//   slot: the name of this pane's session daemon on that machine (made up when absent);
//   cwd: the folder Claude works in; machine: an hc machine, null for this one;
//   resume: a session id to continue; fixture: a recorded log to show (tests);
//   agent: false keeps the pane out of Herdr's agents (see agent.js).
//
// Commands (keys.json: "<key>": "my-claude.<command>"; they reach the shown panes):
//   focus, send, stop, new, resume, mode, bottom, paste, fill:<text>, attach:<path>,
//   answer:<n>, open:<id>, sheet:<name>, scroll:prev|next|top|bottom, details,
//   file:<path>, stats, usage:<path> (the /usage sheet from a recorded answer, for tests),
//   find, find:<text>, find:next|prev|close, history, history:<text>.
import { View, div } from 'gpui-kit';
import {
  appHome,
  checking,
  nextCommand,
  notify,
  playSound,
  panes,
  props,
  readTextFile,
  run,
  setShared,
  shared,
  spaces,
  theme,
  window as appWindow,
} from 'herdr';

import { Agent } from './agent.js';
import {
  askCard,
  choicesOf,
  guarded,
  elicitAnswer,
  elicitFields,
  isForm,
  questionResponse,
  questionsAnswered,
  responseFor,
} from './asks.js';
import { Composer, LOCAL } from './composer.js';
import {
  closeFind,
  findBar,
  findCommand,
  findKeystroke,
  findMark,
  findProbe,
  openFind,
} from './findbar.js';
import { MODES, startFolder } from './input.js';
import { fileTarget } from './markdown.js';
import { authCard } from './notes.js';
import { exitHelp, rebaseUsage } from './states.js';
import {
  applyLines,
  createState,
  dropAsk,
  isBusy,
  lastOf,
} from './store.js';
import { colorTone } from './screens-text.js';
import { isScreen, openScreen } from './screens.js';
import { INFO, sheetKey, sheetView } from './sheets.js';
import { recentRows, userBubble } from './transcript.js';
import { Session, bridgeJson, fetchBlob, newUuid } from './transport.js';
import {
  COLUMN,
  SIZE,
  ago,
  alpha,
  bytes,
  codeFont,
  proseFont,
  colors,
  cost,
  duration,
  icon,
  iconButton,
  oneLine,
  shortPath,
  tokens,
} from './ui.js';
import { VERBS, verbFor } from './verbs.js';

const MOD_NAME = 'my-claude';
// Languages the kit's code view knows under another name.
const FILE_LANG = {
  ts: 'js', tsx: 'js', mts: 'js', cts: 'js', jsx: 'js', mjs: 'js', cjs: 'js',
  toml: 'yaml', yml: 'yaml', jsonc: 'json', svelte: 'html', vue: 'html', htm: 'html',
};
const WINDOW = 40; // rows drawn from the end; "show earlier" adds as many
const MAX_ROWS = 80; // more than this in one frame is too slow: older rows are paged
const BUDGET_MS = 22; // of a frame's time for the transcript's rows
const FRAMES = ['✢', '✳', '✶', '✻', '✽', '✻', '✶', '✳'];

// Pictures pasted, dropped or fetched for drawing are copies under the app's home: the ones
// no conversation has shown for two weeks go. Once per run of the app.
let swept = false;
function sweepPictures() {
  if (swept || checking()) return;
  swept = true;
  const folder = `${appHome()}/data/${MOD_NAME}`;
  (async () => {
    const old = Date.now() - 14 * 24 * 3600 * 1000;
    for (const name of await fs.readdir(folder)) {
      if (!/^(blob-|paste-|drop-|command-)/.test(name) && !/\.(png|jpe?g|gif|webp)$/i.test(name)) continue;
      const stat = await fs.stat(`${folder}/${name}`).catch(() => null);
      if (stat && stat.mtimeMs < old) await fs.unlink(`${folder}/${name}`).catch(() => {});
    }
  })().catch(() => {});
}

export default class MyClaude extends View {
  init(_props, cx) {
    const given = props() ?? {};
    this.ready = false;
    this.perf = { apply: 0, render: 0, worst: 0, frames: 0 };
    this.p = given;
    this.key = 'mc-new';
    this.open = new Map();
    this.cache = new Map();
    this.asked = new Map(); // ask id → { cursor, picked, other }
    this.copied = null;
    this.shown = WINDOW;
    this.skip = 0;
    this.floor = 0; // no row before this one is drawn: the find bar holds its row still
    this.stick = true;
    this.away = 0;
    this.awayFrom = null; // the child a jump put at the top edge, until its distance is known
    this.heights = [];
    this.scroll = ScrollHandle.new();
    this.size = { width: 0, height: 0 };
    this.error = null;
    this.sheet = null; // a name from sheets.js: what covers the transcript
    this.sessions = null;
    this.taskOpen = null; // the background task whose output the tasks sheet shows
    this.taskOut = new Map(); // task id → { text, total, truncated, error, at }
    this.usageInfo = null;
    this.contextInfo = null;
    this.file = null; // the file the file sheet shows: { path, line, state, error }
    this.info = null; // what the info sheet shows: { what, loading | data | error }
    this.screen = null; // what a sheet of screens.js shows: { what, … }
    this.keyAt = null; // which of the shown messages the scroll keys are on
    this.rewind = null; // the message the rewind sheet is about: { uuid, text, files, error }
    this.rewindBusy = null;
    this.sheetPick = 0;
    this.lastRender = 0;
    this.alert = null;
    this.was = { busy: false, ask: null };
    this.askFocus = cx.focus_handle();
    this.sheetFocus = cx.focus_handle();
    this.rootFocus = cx.focus_handle();
    // A pane opened without props finds out which tab it is in a moment after it is made
    // (the app's own facts still name the tab before it until then).
    if (given.slot || given.fixture || checking()) this.start(this.identity(given), cx);
    else {
      // A pane opened without props is known by its tab, and it can only tell which tab
      // that is while it is on screen: a copy that is not shown (another tab, or every
      // copy after the mod's files were saved) waits for its first frame.
      cx.timer.every(120, cx => {
        if (this.ready || !this.seen || Date.now() - this.seen > 400) return;
        this.start(this.identity(given), cx);
        cx.notify();
      });
    }
  }

  start(p, cx) {
    this.p = p;
    sweepPictures();
    if (p.shown) this.shown = p.shown;
    this.slot = String(p.slot)
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '-')
      .slice(0, 28);
    this.key = `mc-${this.slot}`;
    this.session = new Session({
      slot: this.slot,
      machine: p.machine ?? null,
      cwd: p.cwd ?? null,
      opts: p.opts ?? {},
      resume: p.resume ?? null,
    });
    this.session.onChange = () => this.changed();
    this.session.recorded = Boolean(p.fixture);
    this.composer = new Composer(this);
    this.composer.init(cx);
    this.agent = new Agent(this, cx); // the pane's place among Herdr's agents
    this.ready = true;
    // A pane that was just opened has the keyboard: it belongs in the box.
    if (!checking() && !p.fixture && panes().some(x => x.mod === MOD_NAME && x.focused)) {
      cx.timer.after(80, () => this.composer.focus());
    }

    cx.spawn(async cx => {
      for (;;) {
        const command = await nextCommand();
        try {
          await this.command(command, cx);
        } catch (e) {
          this.error = String(e?.message ?? e);
        }
        cx.notify();
      }
    });
    if (checking()) return;
    if (p.fixture) cx.spawn(async cx => this.loadFixture(p.fixture, cx));
    else cx.spawn(async cx => this.session.run(cx));
    cx.timer.every(250, cx => {
      if (this.refreshes?.length) {
        this.refreshAt = (this.refreshAt ?? 0) + 250;
        if (this.refreshAt >= this.refreshes[0]) {
          this.refreshes.shift();
          if (!this.refreshes.length) this.refreshAt = 0;
          cx.notify();
        }
      }
    });
    // The working line's clock, and alerts for a pane nobody is looking at.
    cx.timer.every(1000, cx => {
      if (this.alert && Date.now() - this.alert.at > 900) this.fireAlert();
      // Notifications asked for later are raised when due. One meant for a person who is
      // away ("until back") is dropped when they came back first, or are here when it is due.
      const looking = Date.now() - this.lastRender < 1500 && appWindow()?.active !== false;
      for (const toast of this.held ?? []) {
        if (toast.untilBack && !looking) toast.away = true;
        else if (toast.untilBack && (toast.away || toast.due <= Date.now())) toast.cancelled = true;
        if (toast.due <= Date.now()) this.raise(toast);
      }
      if (this.held?.length) this.held = this.held.filter(x => !x.cancelled && x.due > Date.now());
      this.session.tick();
      this.agent.tick();
      this.composer.saveDraft();
      // A pane opened with a slot of its own learns its tab the first time it is on
      // screen: the tab being shown is the one it is drawn in.
      if (this.p && !this.p.tab && !this.p.fixture && Date.now() - this.lastRender < 1500) {
        const shown = spaces().find(x => x.active)?.tabs.find(t => t.active)?.id ?? null;
        if (shown && panes().some(x => x.mod === MOD_NAME && x.tab === shown)) {
          this.p.tab = shown;
          this.published = undefined;
          this.publish(this.standing());
        }
      }
      // Looked at again: what finished unseen is not news any more.
      if (this.unseenDone && Date.now() - this.lastRender < 1500 && appWindow()?.active !== false) {
        this.unseenDone = false;
        this.publish(this.standing());
      }
      if (this.statusDue) this.refreshStatusLine();
      // A read loop that went silent is replaced by a new one, from where it stopped. So
      // is one whose calls the app just cancelled: it does that to every copy of a mod
      // when one of them closes.
      const copies = panes().filter(x => x.mod === MOD_NAME).length;
      const fewer = copies < (this.copies ?? copies);
      this.copies = copies;
      const stalled = !fewer && this.session.stalled();
      // (A sleeping conversation has no loop to lose: it waits for a message.)
      if (!this.p.fixture && (fewer || stalled) && this.session.link !== 'stopped') {
        (this.kicks ??= []).push({ at: Date.now(), why: fewer ? 'a copy closed' : 'silent' });
        if (this.kicks.length > 20) this.kicks.shift();
        this.session.lastPollAt = Date.now();
        cx.spawn(async cx => this.session.run(cx));
      }
      // The tasks sheet follows the output of the task it shows, and its clocks.
      if (this.sheet === 'tasks') {
        const id = this.taskOpen;
        const out = id ? this.taskOut.get(id) : null;
        // One read after the task ended brings its last lines.
        if (id && (this.taskLive(id) || !out || out.live))
          cx.spawn(async cx => this.readTask(id, cx));
        cx.notify();
      }
      if (isBusy(this.session.state)) cx.notify();
    });
  }

  // Who this pane is. Props say it best ({ slot, cwd, machine }). A pane opened with none
  // (a plain key binding: tab.new { mod: "my-claude" }) is known by the tab it was opened
  // in: its session is made up once, with the space's folder and machine, and remembered
  // under that tab's id. The mod's storage is one for all its panes, so nothing else here
  // tells two such panes apart: a second native pane in the same tab needs a slot of its own.
  identity(p) {
    if (p.slot || p.fixture || checking()) return { slot: 'check', ...p };
    const space = spaces().find(s => s.active) ?? null;
    // The pane that was just made has the keyboard; one that the app brings back at its
    // start is in the tab being shown.
    const mine = panes().find(x => x.mod === MOD_NAME && x.focused) ?? null;
    const tab = mine?.tab ?? space?.tabs.find(t => t.active)?.id ?? 'none';
    const key = `tab:${tab}`;
    let known = null;
    try {
      known = JSON.parse(localStorage.getItem(key) ?? 'null');
    } catch {
      known = null;
    }
    if (!known?.slot) {
      known = {
        slot: `p${newUuid().replace(/-/g, '').slice(0, 12)}`,
        cwd: p.cwd ?? startFolder(space, tab, panes()),
        machine: p.machine ?? space?.machine ?? null,
      };
      localStorage.setItem(key, JSON.stringify(known));
    }
    return { ...known, ...p, slot: known.slot, tab };
  }

  async close(cx) {
    if (!this.session) return;
    this.composer?.saveDraft();
    this.session.close();
    if (this.p.fixture) return;
    // A closed pane says nothing: its word must not stay behind as "working".
    this.published = undefined;
    this.publish(null);
    const gone = this.agent.close(cx);
    try {
      // Never wake a daemon just to tell it nobody is looking.
      await this.session.send({ op: 'detach' }, 2000, { revive: false });
    } catch {
      // The daemon stops itself when nobody reads its log.
    }
    await gone;
  }

  async loadFixture(path, cx) {
    try {
      // readTextFile reaches any folder but stops at 1 MiB; fs reads more, under home only.
      let text = null;
      try {
        text = await readTextFile(path);
      } catch {
        text = null;
      }
      text ??= await fs.readFile(path, 'utf8');
      const began = Date.now();
      const state = createState();
      const until = this.p.until ?? Infinity;
      if (until === Infinity) applyLines(state, text);
      else
        applyLines(
          state,
          text
            .split('\n')
            .filter(
              line =>
                line && Number(/^\{"s":(\d+)/.exec(line)?.[1] ?? 0) <= until
            )
            .join('\n')
        );
      this.perf.apply = Date.now() - began;
      this.session.state = state;
      this.session.link = 'live';
      this.changed();
    } catch (e) {
      this.error = `fixture: ${e?.message ?? e}`;
    }
    cx.notify();
  }

  // -- what follows the session ----------------------------------------------------------------

  // Called when the log brought something new.
  changed() {
    const s = this.session.state;
    if (this.stick) {
      this.wantEnd = true;
      this.keyAt = null;
    }
    const lastRow = s.items[s.items.length - 1];
    if (lastRow?.kind === 'user' && lastRow.images?.length && lastRow.id !== this.pictured) {
      this.pictured = lastRow.id;
      this.refreshSoon();
    }
    const busy = isBusy(s);
    if (busy) this.session.handedOff = false;
    // Claude Code waits for a word on a folder nobody trusted yet: asked once per folder.
    if (s.run.untrusted && this.trustAsked !== s.run.untrusted && !this.p.fixture) {
      this.trustAsked = s.run.untrusted;
      this.trust = { path: s.run.untrusted, directory: s.run.untrusted, root: null, start: true };
      this.sheet = 'trust';
      this.sheetFocus.focus();
    }
    // The person's status line is asked for again when a turn ends, and once at the start.
    if (
      s.settings?.statusLine &&
      !busy &&
      (this.was.busy ||
        !this.statusAsked ||
        this.statusContext !== s.usage.context ||
        this.statusPlace !== `${s.session.cwd}|${s.session.branch}|${s.settings?.model}`)
    ) {
      this.statusContext = s.usage.context;
      this.statusPlace = `${s.session.cwd}|${s.session.branch}|${s.settings?.model}`;
      this.refreshStatusLine();
    }
    const ask = s.asks[0]?.id ?? null;
    // What a pane reads when it opens (a snapshot, a resumed history) is not news.
    const settled = Date.now() - (this.session.snapshotAt ?? 0) > 3000;
    if (settled && ask && ask !== this.was.ask)
      this.alert = { kind: 'blocked', at: Date.now() };
    else if (settled && this.was.busy && !busy && !ask && !lastOf(s, 'turn')?.interrupted)
      this.alert = { kind: 'done', at: Date.now() };
    this.was = { busy, ask };
    if (busy) this.unseenDone = false;
    this.publish(this.standing());
    this.agent.tick();
    // The folder's file list is read once ahead of the first "@".
    const folder = s.session.cwd ?? this.p.cwd ?? null;
    if (folder && !this.warmed && !this.p.fixture) {
      this.warmed = true;
      bridgeJson(this.session.machine, ['files', '--warm', '--cwd', folder], 60000).catch(() => {});
    }
    // What Claude Code or a plugin would flash under its prompt goes to Herdr's toasts.
    const toasts = s.toasts ?? [];
    // How many of them were dealt with; fewer than that means the conversation started over.
    // Counted from the store's own count of the ones it dropped from the front.
    const cut = s.toastsCut ?? 0;
    if (!(this.toasted >= cut && this.toasted <= cut + toasts.length)) this.toasted = cut;
    while (this.toasted < cut + toasts.length) {
      const toast = toasts[this.toasted - cut];
      this.toasted += 1;
      // One asked for later is kept until then (the pane's clock raises it). What a pane
      // reads as it opens is not news, unless it is still to come.
      if (toast?.due > Date.now()) (this.held ??= []).push(toast);
      else if (settled) this.raise(toast);
    }
    this.prepareForms();
    for (const [id, st] of [...this.asked])
      if (!s.asks.some(a => a.id === id)) {
        for (const input of st.inputs?.values() ?? []) {
          if (this.fieldFocus === input) this.fieldFocus = null;
          input.release();
        }
        this.asked.delete(id);
      }
  }

  // A line of Claude Code or of a plugin, as one of Herdr's notifications.
  raise(toast) {
    if (!toast?.text || toast.cancelled || checking()) return;
    try {
      notify({
        // A plugin's words go under the pane's own word for who sent them.
        title: toast.plugin
          ? `Plugin ${toast.plugin}`
          : (this.session.state.session.title ?? 'Claude Code'),
        body: oneLine(toast.text, 240),
        level: 'info',
        timeout: toast.timeout ?? 6000,
      });
    } catch {
      // Not worth breaking the pane for.
    }
  }

  // Runs the person's statusLine command on Claude's machine with what Claude Code would
  // tell it; its answer comes back through the log (state.statusLine).
  refreshStatusLine() {
    if (this.p.fixture || checking()) return;
    // Not more often than every few seconds: one that comes too soon is kept for the clock.
    this.statusDue = Date.now() - (this.statusAsked ?? 0) < 2500;
    if (this.statusDue) return;
    this.statusAsked = Date.now();
    const s = this.session.state;
    const u = s.usage;
    // Before the first turn the session has not said its model: the one asked for stands in.
    const wanted = this.p.opts?.model ?? null;
    const alias = (s.models ?? []).find(m => m.value === (wanted ?? 'default'));
    const id =
      s.session.modelUsed ??
      s.session.model ??
      s.settings?.model ??
      alias?.resolvedModel ??
      wanted ??
      '';
    const known = (s.models ?? []).find(
      m => m.resolvedModel && id.replace(/@/, '-').startsWith(m.resolvedModel)
    );
    const display =
      known?.displayName && known.displayName !== 'Default'
        ? known.displayName
        : id.replace(/^claude-/, '').replace(/[@-]\d{8}$/, '');
    const used = u.window ? Math.round((u.context / u.window) * 100) : 0;
    const folder = s.session.cwd ?? this.p.cwd ?? null;
    const input = {
      session_id: s.session.id ?? undefined,
      cwd: folder ?? undefined,
      workspace: folder ? { current_dir: folder, project_dir: folder } : undefined,
      model: { id, display_name: display },
      version: s.session.version ?? undefined,
      output_style: { name: s.session.outputStyle ?? 'default' },
      cost: {
        total_cost_usd: u.cost ?? 0,
        total_api_duration_ms: u.apiMs ?? 0,
      },
      context_window: {
        context_window_size: u.window || null,
        used_percentage: used,
        remaining_percentage: 100 - used,
        total_input_tokens: (u.input ?? 0) + (u.cacheRead ?? 0) + (u.cacheWrite ?? 0),
        total_output_tokens: u.output ?? 0,
        current_usage: u.context
          ? {
              input_tokens: u.context,
              output_tokens: u.output ?? 0,
              cache_creation_input_tokens: 0,
              cache_read_input_tokens: 0,
            }
          : null,
      },
      effort: s.session.effort ? { level: s.session.effort } : undefined,
      permission_mode: s.session.mode ?? undefined,
    };
    // Never wakes a sleeping conversation: its last status line is in the log already.
    this.session.send({ op: 'statusline', input }, 15000, { revive: false }).catch(() => {});
  }

  // Herdr knows the status of agents in terminals, not of a mod pane. So that a sidebar
  // can show it all the same, each native pane keeps its word under one shared key:
  // shared("my-claude.status") = { [slot]: { status, space, tab, title, cwd, machine, at } }.
  // `status` is one of Herdr's own words: "working", "blocked", "done" (finished while
  // nobody looked), "idle". `space` is the space's id when the pane knows its tab.
  publish(status) {
    if (status === this.published || this.p.fixture || checking()) return;
    this.published = status;
    const s = this.session.state;
    const all = { ...(shared('my-claude.status') ?? {}) };
    const day = Date.now() - 24 * 60 * 60 * 1000;
    for (const [slot, entry] of Object.entries(all)) if (!entry || entry.at < day) delete all[slot];
    const tab = this.p.tab ?? null;
    if (status === null) delete all[this.slot];
    else
      all[this.slot] = {
        status,
        space: tab ? (spaces().find(x => x.tabs.some(t => t.id === tab))?.id ?? null) : null,
        tab,
        title: s.session.title ?? null,
        cwd: this.cwd ?? this.p.cwd ?? null,
        machine: this.p.machine ?? null,
        at: Date.now(),
      };
    setShared('my-claude.status', all);
  }

  // What the pane says of itself now: a turn that ended unseen stays "done" until looked at.
  standing() {
    const s = this.session.state;
    return s.asks[0] ? 'blocked' : isBusy(s) ? 'working' : this.unseenDone ? 'done' : 'idle';
  }

  // What Herdr is told of this pane as an agent (see agent.js).
  report() {
    const s = this.session.state;
    const ask = s.asks[0];
    return {
      status: this.standing(),
      kind: ask ? (ask.kind === 'question' ? 'question' : 'permission') : null,
      title: s.session.title ?? null,
      cwd: this.cwd ?? this.p.cwd ?? null,
    };
  }

  // The keyboard comes from outside the pane (an agent key, a row of an agent list): to
  // the card that waits when the box is empty, as when a card arrives, else to the box.
  takeKeyboard() {
    const ask = this.session.state.asks[0];
    if (!ask || !this.composer.empty()) return this.composer.focus();
    const first = isForm(ask) ? [...this.askState(ask).inputs.values()][0] : null;
    return (first ?? this.askFocus).focus();
  }

  // A sound and a note when Claude needs the person or finished, and this pane is not in view.
  fireAlert() {
    const alert = this.alert;
    this.alert = null;
    if (!alert || this.p.fixture) return;
    const seen =
      Date.now() - this.lastRender < 1500 && appWindow()?.active !== false;
    if (seen) return;
    if (alert.kind === 'done') {
      this.unseenDone = true;
      this.publish(this.standing());
    }
    // As one of Herdr's agents the pane is rung and toasted for by Herdr itself.
    if (this.agent.speaks) return;
    const s = this.session.state;
    const folder = String(this.cwd ?? '');
    const title =
      s.session.title || folder.slice(folder.lastIndexOf('/') + 1) || 'Claude';
    try {
      if (alert.kind === 'blocked') {
        playSound('blocked');
        notify({
          title: `${title} needs you`,
          body: oneLine(this.askSummary(s.asks[0]), 140),
          level: 'warning',
        });
      } else {
        playSound('done');
        const last = lastOf(s, 'text');
        notify({
          title: `${title} finished`,
          body: oneLine(last?.text ?? '', 140),
          level: 'success',
        });
      }
    } catch {
      // A missing sound file must not break the pane.
    }
  }

  askSummary(ask) {
    if (!ask) return '';
    const req = ask.request ?? {};
    if (ask.kind === 'question')
      return req.input?.questions?.[0]?.question ?? 'A question';
    if (ask.kind === 'plan') return 'A plan to approve';
    return `${req.display_name ?? req.tool_name ?? 'A tool'}: ${req.input?.command ?? req.input?.file_path ?? req.input?.url ?? ''}`;
  }

  // Pictures are decoded after the frame that first shows them: a few later frames
  // let them appear without waiting for the next key or event.
  refreshSoon() {
    this.refreshes = [150, 500, 1200, 2500];
  }

  // Long text takes its real height a moment after the frame that describes it, with no
  // frame of the pane to notice: the end asked for in that frame is not the end any more.
  // While the view follows the conversation, the end is asked for again a few times
  // after the rows last changed.
  settleSoon(cx) {
    this.settleDue = Date.now() + 1000;
    if (this.settleArmed) return;
    this.settleArmed = true;
    const tick = cx => {
      if (this.stick && this.keyAt === null) {
        this.wantEnd = true;
        this.settleTick = true;
        cx.notify();
      }
      if (Date.now() < this.settleDue) cx.timer.after(220, tick);
      else this.settleArmed = false;
    };
    cx.timer.after(90, tick);
  }

  sticky() {
    this.stick = true;
    this.away = 0;
    this.awayFrom = null;
    this.keyAt = null;
    // The end is the conversation's own, wherever the find bar paged back to.
    this.skip = 0;
    this.floor = 0;
    this.room = false;
    this.wantEnd = true; // asked for at the next frame, when the last child is known
  }

  // Scrolling from the keyboard. The kit can only bring a child of the scroll area into
  // view, so the keys go by the person's messages: the one before, the one after, the
  // top, the end.
  scrollKey(what, cx) {
    if (what === 'bottom') {
      this.sticky();
      return cx.notify();
    }
    this.userScrolled();
    const users = this.userCount ?? 0;
    if (what === 'top' || !users) {
      this.keyAt = null;
      this.scroll.scroll_to_item(0);
      return cx.notify();
    }
    let at = this.keyAt ?? users;
    at = what === 'prev' ? at - 1 : at + 1;
    if (at >= users) {
      this.sticky();
      return cx.notify();
    }
    if (at < 0) {
      this.keyAt = null;
      this.scroll.scroll_to_item(0);
      return cx.notify();
    }
    // The message comes to the top edge: the next frame puts a probe as tall as the view
    // at its place and brings that into sight.
    this.keyAt = at;
    this.wantProbe = true;
    cx.notify();
  }

  // Ctrl+O in the terminal: every tool call and thought unfolded, or back to their own.
  toggleDetails(cx) {
    this.allOpen = !this.allOpen;
    this.userScrolled();
    cx.notify();
  }

  // The view left the end by something other than the wheel (a key, a find, a fold): how far
  // is not known yet. `awayFrom` names the child that was brought to the top edge; the
  // next frame works the distance out from the heights below it. Until then it is "far".
  userScrolled(child = null) {
    this.stick = false;
    this.away = 1e9;
    this.awayFrom = child ?? 0;
  }

  // -- commands --------------------------------------------------------------------------------

  async command(command, cx) {
    const c = this.composer;
    if (command === 'focus') c.focus();
    else if (command.startsWith('fill:')) {
      c.setText(command.slice(5), cx);
      c.focus();
    } else if (command === 'send') await c.submit(cx);
    else if (command === 'stop') await this.stop(cx);
    else if (command === 'new') await this.runLocal('clear', '', cx);
    else if (command === 'resume') await this.runLocal('resume', '', cx);
    else if (command === 'mode') c.cycleMode(cx);
    else if (
      (command.startsWith('mode:') || command.startsWith('answer') || command === 'send') &&
      !this.aloneOrFocused()
    )
      return; // a command sent to a tab reaches each native pane in it: only one acts
    else if (command.startsWith('mode:')) await this.setMode(command.slice(5), cx);
    else if (command === 'bottom') this.sticky();
    else if (command.startsWith('attach:')) c.attach(command.slice(7), cx);
    else if (command.startsWith('answer:')) {
      const ask = this.session.state.asks[0];
      const choice = ask ? choicesOf(ask)[Number(command.slice(7)) - 1] : null;
      if (ask && ask.kind === 'question')
        this.pickNumber(ask, Number(command.slice(7)), cx);
      else if (choice) await this.answerAsk(ask, choice.key, cx);
    } else if (command === 'answer') {
      const ask = this.session.state.asks[0];
      if (ask?.kind === 'question') await this.submitQuestions(ask, cx);
    } else if (command.startsWith('open:'))
      this.open.set(command.slice(5), true);
    else if (command.startsWith('sheet:'))
      await this.runLocal(command.slice(6), '', cx);
    else if (command === 'paste') await c.paste(cx, cx.read_from_clipboard?.());
    else if (command.startsWith('scroll:')) this.scrollKey(command.slice(7), cx);
    else if (command === 'details') this.toggleDetails(cx);
    else if (command.startsWith('file:'))
      await this.openFile(cx, command.slice(5), null);
    else if (command === 'stats') await this.writeStats();
    else if (command.startsWith('usage:')) {
      // Plan limits are answered only to a claude.ai login: a recorded answer to
      // get_usage (a JSON file) shows the sheet without one.
      this.sheet = 'usage';
      this.sheetFocus.focus();
      try {
        this.usageInfo = rebaseUsage(JSON.parse(await readTextFile(command.slice(6))), Date.now());
      } catch (e) {
        this.usageInfo = { error: String(e?.message ?? e) };
      }
    }
    else if (command === 'find' || command.startsWith('find:'))
      findCommand(this, command.slice(5), cx);
    else if (command === 'history' || command.startsWith('history:'))
      c.openSearch(cx, command.slice(8));
  }

  // How the stream arrived, for looking at smoothness: data/my-claude/stats-<slot>.json.
  async writeStats() {
    const at = this.session.arrivals;
    const gaps = [];
    for (let i = 1; i < at.length; i += 1) gaps.push(at[i] - at[i - 1]);
    const sorted = [...gaps].sort((a, b) => a - b);
    const pick = q =>
      sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))] ??
      null;
    const s = this.session.state;
    const stats = {
      polls: this.session.polls,
      pieces: at.length,
      median_ms: pick(0.5),
      p90_ms: pick(0.9),
      max_ms: sorted[sorted.length - 1] ?? null,
      recent: gaps.slice(-90),
      last_arrivals: at.slice(-60),
      kicks: this.kicks ?? [],
      trace: this.trace ?? [],
      copies: this.copies ?? null,
      link: this.session.link,
      offset: this.session.offset,
      rows: s.items.length,
      asks: s.asks.map(a => a.kind),
      run: s.run.state,
      mode: s.session.mode,
      model: s.session.model,
      queue: s.queue.length,
      error: this.error,
      linkError: this.session.error,
      box: this.composer.text(),
      files: this.composer.files.map(f => ({
        name: f.name,
        error: f.error,
        show: f.show,
      })),
      sheet: this.sheet,
      perf: this.perf,
      prose: this.prose,
      phase: this.session.phase,
      shown: this.shown,
      skip: this.skip,
      find: this.find && {
        query: this.find.query,
        stops: this.find.stops.length,
        at: this.find.at,
        row: this.find.now?.row ?? null,
        index: this.find.now?.index ?? null,
        busy: this.find.busy,
      },
      floor: this.floor,
    };
    await fs.mkdir(`${appHome()}/data/my-claude`, { recursive: true });
    await fs.writeFile(
      `${appHome()}/data/my-claude/stats-${this.slot}.json`,
      JSON.stringify(stats)
    );
  }

  // The pane's own slash commands.
  async runLocal(name, args, cx) {
    const s = this.session.state;
    this.error = null;
    if (name === 'clear') {
      this.open.clear();
      this.cache.clear();
      await this.session.restart({ resume: false, reason: 'clear' });
      this.sticky();
    } else if (name === 'continue') {
      // The folder's most recent conversation other than this one, without the list.
      try {
        const cmd = ['sessions', '--limit', '5'];
        if (this.cwd) cmd.push('--cwd', this.cwd);
        const list = (await bridgeJson(this.session.machine, cmd, 30000)).sessions ?? [];
        const last = list.find(x => x.id !== s.session.id);
        if (last) return this.resumeSession(last.id, cx);
        this.error = 'No earlier conversation in this folder';
      } catch (e) {
        this.error = `Could not list sessions: ${e?.message ?? e}`;
      }
    } else if (name === 'resume') {
      if (args) return this.resumeSession(args.trim(), cx);
      this.sheet = 'resume';
      this.sessions = null;
      this.sheetPick = 0;
      this.sheetFocus.focus();
      cx.spawn(async cx => {
        try {
          const cmd = ['sessions', '--limit', '60'];
          if (this.cwd) cmd.push('--cwd', this.cwd);
          this.sessions =
            (await bridgeJson(this.session.machine, cmd, 30000)).sessions ?? [];
        } catch (e) {
          this.sessions = [];
          this.error = `Could not list sessions: ${e?.message ?? e}`;
        }
        cx.notify();
      });
    } else if (name === 'model') {
      if (args) await this.setModel(args.trim(), cx);
      else this.composer.picker = 'model';
    } else if (name === 'mode') {
      const wanted = Object.keys(MODES).find(
        k =>
          k.toLowerCase() === args.trim().toLowerCase() ||
          MODES[k].short === args.trim().toLowerCase()
      );
      if (wanted) await this.setMode(wanted, cx);
      else this.composer.picker = 'mode';
    } else if (name === 'copy') {
      const last = lastOf(s, 'text');
      if (last) this.copy('last', last.text, cx);
      else this.error = 'Nothing to copy yet';
    } else if (name === 'terminal') {
      // One process per conversation: this pane's stops before the terminal's starts.
      // With no conversation yet (nobody logged in, say) the terminal starts a plain one.
      if (s.session.id) {
        await this.session.send({ op: 'stop' }, 30000, { revive: false }).catch(() => {});
        this.session.handedOff = true;
        this.sticky();
      }
      run('terminal.open', {
        argv: s.session.id ? ['claude', '--resume', s.session.id] : ['claude'],
        folder: this.cwd ?? undefined,
        place: 'right',
      });
    } else if (name === 'status' || name === 'help') {
      this.sheet = this.sheet === name ? null : name;
      if (this.sheet) this.sheetFocus.focus();
      if (this.sheet === 'status')
        cx.spawn(async cx => {
          try {
            const reply = await this.session.control({ subtype: 'get_status' }, 15, {
              revive: false,
            });
            if (reply.response?.subtype === 'success')
              this.statusInfo = reply.response.response ?? null;
          } catch {
            // The pane's own facts are shown all the same.
          }
          cx.notify();
        });
    } else if (name === 'mcp' && args.trim()) {
      // "/mcp reconnect <server>" and the like are Claude Code's own to do.
      await this.session.user({ text: `/mcp ${args.trim()}` });
    } else if (name === 'exit') {
      // The session's process ends; the conversation stays, asleep, in this pane.
      await this.session.send({ op: 'stop' }, 30000, { revive: false }).catch(() => {});
    } else if (INFO[name]) cx.spawn(async cx => this.openInfo(name, cx));
    else if (isScreen(name)) await openScreen(this, name, args, cx);
    else if (name === 'tasks') this.openTasks(cx, null);
    else if (name === 'rewind') this.openRewind(cx, null);
    else if (name === 'fork') {
      if (!s.session.id) this.error = 'The session has not started yet';
      else {
        // A copy of the conversation under a new id; the one so far stays in /resume.
        this.open.clear();
        this.cache.clear();
        await this.session.restart({ resume: true, fork: true, reason: 'fork' });
        this.sticky();
      }
    }
    else if (name === 'background') await this.toBackground(null, cx);
    else if (name === 'cd') await this.changeFolder(args.trim(), cx);
    else if (name === 'worktree') {
      // As `claude --worktree`: a new conversation, in a new worktree of this repository.
      const wanted = args.trim();
      if (wanted && !/^[A-Za-z0-9][\w.-]*$/.test(wanted))
        this.error = 'A worktree name starts with a letter or digit; then letters, digits, dots, dashes';
      else {
        this.open.clear();
        this.cache.clear();
        await this.session.restart({
          resume: false,
          worktree: wanted || true,
          reason: 'worktree',
        });
        this.sticky();
      }
    }
    else if (name === 'output-style') {
      // Claude Code's own command takes a name; the list of names is the pane's part.
      const styles = s.outputStyles ?? [];
      const set = async name => {
        try {
          await this.session.user({ text: `/output-style ${name}` });
        } catch (e) {
          this.error = `Style not changed: ${e?.message ?? e}`;
        }
      };
      if (args.trim()) await set(args.trim());
      else if (!styles.length) this.error = 'The styles are known once Claude Code has started';
      else
        this.openChoice(
          'Output style',
          styles.map(key => ({
            key,
            label: key,
            current: key === (s.session.outputStyle ?? 'default'),
          })),
          (row, cx) =>
            cx.spawn(async cx => {
              await set(row.key);
              cx.notify();
            }),
          cx
        );
    }
    else if (name === 'add-dir') await this.addFolder(args.trim(), cx);
    else if (name === 'btw') this.sideQuestion(args.trim(), cx);
    else if (name === 'usage') {
      this.sheet = 'usage';
      this.usageInfo = null;
      this.sheetFocus.focus();
      cx.spawn(async cx => {
        try {
          const reply = await this.session.control(
            { subtype: 'get_usage', skip_behaviors: true },
            25
          );
          if (reply.response?.subtype === 'error')
            throw new Error(reply.response.error);
          this.usageInfo = reply.response?.response ?? {
            error: 'no answer',
          };
        } catch (e) {
          this.usageInfo = { error: String(e?.message ?? e) };
        }
        cx.notify();
      });
    } else if (name === 'export') await this.exportConversation(args, cx);
    else if (name === 'stop') await this.stop(cx);
    else if (name === 'restart')
      await this.session.restart({ resume: true, reason: 'restart' });
    else if (name === 'context') {
      this.sheet = 'context';
      this.contextInfo = null;
      this.sheetFocus.focus();
      cx.spawn(async cx => {
        try {
          const reply = await this.session.control(
            { subtype: 'get_context_usage' },
            30
          );
          if (reply.response?.subtype === 'error')
            throw new Error(reply.response.error);
          this.contextInfo = reply.response?.response ?? { error: 'no answer' };
          const u = this.session.state.usage;
          if (this.contextInfo.maxTokens) {
            u.context = this.contextInfo.totalTokens ?? u.context;
            u.window = this.contextInfo.maxTokens;
          }
        } catch (e) {
          this.contextInfo = { error: String(e?.message ?? e) };
        }
        cx.notify();
      });
    }
    cx.notify();
  }

  // Whether a scripted command that changes or answers something is this pane's to carry
  // out: yes when it is the tab's only native pane, else only with the keyboard in it.
  aloneOrFocused() {
    const tab = this.p?.tab;
    const copies = panes().filter(x => x.mod === MOD_NAME && (!tab || x.tab === tab)).length;
    return copies <= 1 || this.composer.hasFocus || this.askFocus.is_focused();
  }

  // A short list to pick one of, over the transcript.
  openChoice(title, rows, onPick, cx) {
    this.choice = { title, rows, onPick };
    this.sheet = 'choice';
    this.sheetPick = Math.max(0, rows.findIndex(r => r.current));
    this.sheetFocus.focus();
    cx.notify();
  }

  pickChoice(index, cx) {
    const choice = this.choice;
    const row = choice?.rows[index];
    if (!row) return;
    this.sheet = null;
    this.composer.focus();
    choice.onPick(row, cx);
    cx.notify();
  }

  // -- folders, a question on the side -----------------------------------------------------------

  // /cd. Claude Code moves the session; a folder it has never worked in is asked about
  // first (`trusted` is the answer to that question).
  async changeFolder(path, cx, trusted) {
    if (!path) {
      this.error = 'Usage: /cd <folder>';
      return cx.notify();
    }
    if (isBusy(this.session.state)) {
      this.error = 'Claude is working: /cd when the turn has ended';
      return cx.notify();
    }
    this.sheet = this.sheet === 'trust' ? null : this.sheet;
    try {
      const reply = await this.session.send(
        { op: 'cd', path, trusted: trusted ?? null },
        45000
      );
      const r = reply.result ?? {};
      if (r.status === 'needs_trust') {
        this.trust = { path, directory: r.directory, root: r.trust_root ?? null };
        this.sheet = 'trust';
        this.sheetFocus.focus();
      } else if (r.status !== 'ok' && !reply.recorded)
        this.error = r.message ?? `Not moved: ${r.reason ?? r.status ?? 'no answer'}`;
      else {
        // Paths on tool rows are shown relative to the folder.
        this.cache.clear();
        this.sticky();
        this.composer.focus();
      }
    } catch (e) {
      this.error = `Not moved: ${e?.message ?? e}`;
    }
    cx.notify();
  }

  // "Trust" on the folder question: for a move (/cd) Claude Code records the answer itself;
  // for the folder a pane starts in, the daemon does, and starts Claude Code.
  async acceptTrust(cx) {
    const ask = this.trust;
    if (!ask) return;
    if (!ask.start) return this.changeFolder(ask.path, cx, ask.directory);
    this.sheet = null;
    this.composer.focus();
    try {
      await this.session.send({ op: 'trust', cwd: ask.directory }, 60000);
    } catch (e) {
      this.error = `Not started: ${e?.message ?? e}`;
    }
    cx.notify();
  }

  async addFolder(path, cx) {
    if (!path) {
      this.error = 'Usage: /add-dir <folder>';
      return cx.notify();
    }
    try {
      await this.session.send({ op: 'adddir', path }, 30000);
      this.sticky();
    } catch (e) {
      this.error = `Not added: ${e?.message ?? e}`;
    }
    cx.notify();
  }

  // /btw: answered from the conversation so far, beside it. While the sheet stays open
  // the questions before are handed on, so one can follow up.
  sideQuestion(question, cx) {
    if (!question) {
      this.error = 'Usage: /btw <question>';
      return cx.notify();
    }
    if (this.sheet !== 'btw' || !this.btw) this.btw = { items: [] };
    const thread = this.btw;
    const history = thread.items
      .filter(x => x.response)
      .map(x => ({ question: x.question, response: x.response }));
    const item = { question, response: null, error: null };
    thread.items.push(item);
    this.sheet = 'btw';
    cx.notify();
    cx.spawn(async cx => {
      try {
        const reply = await this.session.control(
          { subtype: 'side_question', question, history },
          90
        );
        const resp = reply.response;
        if (!resp) throw new Error('no answer in time');
        if (resp.subtype === 'error') throw new Error(resp.error);
        item.response = resp.response?.response ?? '';
      } catch (e) {
        item.error = `No answer: ${e?.message ?? e}`;
      }
      cx.notify();
    });
  }

  // -- background work ---------------------------------------------------------------------------

  openTasks(cx, id) {
    this.sheet = 'tasks';
    this.sheetFocus.focus();
    if (id) {
      this.taskOpen = id;
      cx.spawn(async cx => this.readTask(id, cx));
    }
    cx.notify();
  }

  toggleTask(id, cx) {
    this.taskOpen = this.taskOpen === id ? null : id;
    if (this.taskOpen) cx.spawn(async cx => this.readTask(id, cx));
    cx.notify();
  }

  taskLive(id) {
    return (this.session.state.background ?? []).some(b => b.task_id === id);
  }

  // The end of a shell task's output; an agent's report is already in the state.
  async readTask(id, cx) {
    const task = this.session.state.tasks.get(id);
    if (task?.kind === 'local_agent' || this.taskReading === id) return;
    this.taskReading = id;
    const live = this.taskLive(id);
    try {
      const reply = await this.session.control(
        { subtype: 'get_task_output', task_id: id },
        10
      );
      const r = reply.response;
      if (r?.subtype === 'error') throw new Error(r.error);
      this.taskOut.set(id, {
        text: r?.response?.output ?? '',
        total: r?.response?.total_bytes ?? 0,
        truncated: Boolean(r?.response?.truncated),
        live,
        at: Date.now(),
      });
    } catch (e) {
      if (!this.taskOut.get(id)?.text)
        this.taskOut.set(id, { error: String(e?.message ?? e), at: Date.now() });
    }
    this.taskReading = null;
    cx.notify();
  }

  async stopTask(id, cx) {
    try {
      const reply = await this.session.control(
        { subtype: 'stop_task', task_id: id },
        10
      );
      if (reply.response?.subtype === 'error')
        throw new Error(reply.response.error);
    } catch (e) {
      this.error = `Could not stop it: ${e?.message ?? e}`;
    }
    cx.notify();
  }

  // What Ctrl+B does in the terminal: a command or agent Claude waits for goes on in the
  // background and the turn continues.
  async toBackground(toolId, cx) {
    try {
      const reply = await this.session.control(
        toolId
          ? { subtype: 'background_tasks', tool_use_id: toolId }
          : { subtype: 'background_tasks' },
        10
      );
      if (reply.response?.subtype === 'error')
        throw new Error(reply.response.error);
    } catch (e) {
      this.error = `Could not move it to the background: ${e?.message ?? e}`;
    }
    cx.notify();
  }

  // -- what Claude Code knows --------------------------------------------------------------------

  // what: a key of INFO (sheets.js): servers, rules, hooks, memory files, the folder's diff.
  async openInfo(what, cx) {
    const mine = (this.info = { what, loading: true });
    this.sheet = 'info';
    this.sheetFocus.focus();
    cx.notify();
    try {
      if (what === 'agents') {
        // Known since the session said hello.
        this.info = { what, data: { agents: this.session.state.agentsInfo ?? [] } };
        return cx.notify();
      }
      const reply = await this.session.control({ subtype: INFO[what].ask }, 30);
      const r = reply.response;
      if (reply.timeout) throw new Error('no answer');
      if (r?.subtype === 'error') throw new Error(r.error);
      if (this.info === mine) this.info = { what, data: r?.response ?? {} };
    } catch (e) {
      if (this.info === mine) this.info = { what, error: String(e?.message ?? e) };
    }
    cx.notify();
  }

  // A button of such a sheet: the request, then the sheet again with what changed.
  async infoAction(request, cx) {
    try {
      const reply = await this.session.control(request, 30);
      if (reply.response?.subtype === 'error') throw new Error(reply.response.error);
    } catch (e) {
      this.error = `That did not work: ${e?.message ?? e}`;
    }
    if (this.sheet === 'info' && this.info) await this.openInfo(this.info.what, cx);
    cx.notify();
  }

  // -- rewind ------------------------------------------------------------------------------------

  // Back to before a message of the person. With a row, its choices are shown (and which
  // files would change); without, the messages to pick from.
  openRewind(cx, row) {
    this.sheet = 'rewind';
    this.sheetPick = 0;
    this.sheetFocus.focus();
    this.rewind = row
      ? { uuid: row.uuid, text: row.text ?? '', files: null, error: null }
      : null;
    cx.notify();
    if (!row) return;
    const mine = this.rewind;
    cx.spawn(async cx => {
      try {
        const reply = await this.session.send(
          { op: 'rewind', uuid: row.uuid, dry: true },
          45000
        );
        mine.files = reply.files ?? { canRewind: false };
        mine.error = reply.files_error ?? reply.files?.error ?? null;
      } catch (e) {
        mine.files = { canRewind: false };
        mine.error = String(e?.message ?? e);
      }
      cx.notify();
    });
  }

  // what: "both" | "conversation" | "code" | "fork"
  async doRewind(what, cx) {
    const r = this.rewind;
    if (!r || this.rewindBusy) return;
    this.rewindBusy = what;
    cx.notify();
    try {
      await this.session.send(
        {
          op: 'rewind',
          uuid: r.uuid,
          code: what === 'both' || what === 'code',
          conversation: what !== 'code',
          fork: what === 'fork',
        },
        90000
      );
      if (what !== 'code') {
        // The conversation ends before that message again: its words go back to the box.
        this.open.clear();
        this.cache.clear();
        this.shown = WINDOW;
        this.skip = 0;
        if (!this.composer.text().trim()) this.composer.setText(r.text, cx);
        this.sticky();
      }
      this.sheet = null;
      this.rewind = null;
      this.composer.focus();
    } catch (e) {
      this.error = `Could not rewind: ${e?.message ?? e}`;
    }
    this.rewindBusy = null;
    cx.notify();
  }

  // The conversation as text, the way /export writes it: to the clipboard and to a file
  // in the app's folder on this computer.
  async exportConversation(_args, cx) {
    try {
      const reply = await this.session.control(
        { subtype: 'export_conversation' },
        30
      );
      const r = reply.response;
      if (r?.subtype === 'error') throw new Error(r.error);
      const text = r?.response?.text ?? '';
      if (!text.trim()) throw new Error('the conversation is empty');
      const name = String(
        r?.response?.default_filename ?? `conversation-${Date.now()}.txt`
      ).replace(/[^\w.-]/g, '-');
      const folder = `${appHome()}/data/my-claude/exports`;
      await fs.mkdir(folder, { recursive: true });
      await fs.writeFile(`${folder}/${name}`, text);
      cx.write_to_clipboard(text);
      notify({
        title: 'Conversation exported',
        body: `Copied to the clipboard. Saved in ${folder.replace(/^\/(Users|home)\/[^/]+/, '~')}`,
        level: 'success',
        timeout: 8000,
      });
    } catch (e) {
      this.error = `Could not export: ${e?.message ?? e}`;
    }
    cx.notify();
  }

  async resumeSession(id, cx) {
    this.sheet = null;
    this.open.clear();
    this.cache.clear();
    this.shown = WINDOW;
    try {
      await this.session.restart({ resume: id, reason: 'resume' });
    } catch (e) {
      this.error = `Could not resume: ${e?.message ?? e}`;
    }
    this.sticky();
    this.composer.focus();
    cx.notify();
  }

  async stop(cx) {
    this.session.state.run.stopping = true;
    cx.notify();
    try {
      await this.session.interrupt(true);
    } catch (e) {
      this.error = `Could not stop: ${e?.message ?? e}`;
    }
    cx.notify();
  }

  // Esc from the box with nothing open: a pending prompt gets its "no", else Claude is stopped.
  escape(cx) {
    if (this.sheet) {
      this.sheet = null;
      return cx.notify();
    }
    if (this.find) return closeFind(this, cx);
    const s = this.session.state;
    const ask = s.asks[0];
    if (ask && isForm(ask))
      return void cx.spawn(async cx => this.respond(ask, { action: 'cancel' }, cx));
    if (ask) return void cx.spawn(async cx => this.answerAsk(ask, 'deny', cx));
    if (isBusy(s)) return void cx.spawn(async cx => this.stop(cx));
    // Esc twice with nothing to stop and an empty box: back in time, as in the terminal.
    const now = Date.now();
    if (now - (this.escAt ?? 0) < 600 && this.composer.empty()) {
      this.escAt = 0;
      return this.openRewind(cx, null);
    }
    this.escAt = now;
  }

  async setMode(mode, cx) {
    const state = this.session.state;
    const before = state.session.mode;
    state.session.mode = mode;
    cx.notify();
    try {
      const reply = await this.session.control(
        { subtype: 'set_permission_mode', mode },
        15
      );
      if (reply.response?.subtype === 'error')
        throw new Error(reply.response.error);
    } catch (e) {
      state.session.mode = before;
      this.error = `Mode not changed: ${e?.message ?? e}`;
    }
    cx.notify();
  }

  // Effort is set as Claude Code's own command, so the conversation shows the change.
  async setEffort(level, cx) {
    this.session.state.session.effort = level;
    cx.notify();
    try {
      await this.session.user({ text: `/effort ${level}` });
    } catch (e) {
      this.error = `Effort not changed: ${e?.message ?? e}`;
    }
    cx.notify();
  }

  async setModel(model, cx) {
    const state = this.session.state;
    state.session.pendingModel = model;
    cx.notify();
    try {
      const reply = await this.session.control(
        { subtype: 'set_model', model: model === 'default' ? null : model },
        30
      );
      if (reply.response?.subtype === 'error')
        throw new Error(reply.response.error);
      state.session.model = reply.response?.response?.model ?? model;
      state.session.modelUsed = null;
    } catch (e) {
      this.error = `Model not changed: ${e?.message ?? e}`;
    }
    state.session.pendingModel = null;
    cx.notify();
  }

  // -- prompts Claude waits on -----------------------------------------------------------------

  askState(ask) {
    let st = this.asked.get(ask.id);
    if (!st) {
      st = {
        // On "no" where Claude Code asks for it (a call auto mode's check held back).
        cursor: guarded(ask) ? Math.max(0, choicesOf(ask).findIndex(c => c.key === 'deny')) : 0,
        shownAt: Date.now(),
        picked: new Map(),
        other: new Map(),
        inputs: new Map(), // a form's text fields: key → InputState
        values: new Map(), // a form's picked values
        error: null,
        errorKey: null,
      };
      this.asked.set(ask.id, st);
    }
    return st;
  }

  // The text fields of the forms servers ask for. The kit lets state be made anywhere but
  // while drawing, so they are made when the ask arrives.
  prepareForms() {
    for (const ask of this.session.state.asks) {
      if (!isForm(ask)) continue;
      for (const field of elicitFields(ask.request))
        if (field.type !== 'enum' && field.type !== 'boolean') this.formInput(ask, field, true);
    }
  }

  formInput(ask, field, make = false) {
    const st = this.askState(ask);
    let input = st.inputs.get(field.key);
    if (!input && make) {
      input = InputState.new({
        placeholder: field.format ?? (field.type === 'string' ? '' : field.type),
        value: field.def === undefined || field.def === null ? '' : String(field.def),
      });
      input.on('submit', (_e, cx) => cx.spawn(async cx => this.submitForm(ask, cx)));
      // While a field has the keyboard, the pane must not take its keys for the box.
      input.on('focus', () => {
        this.fieldFocus = input;
      });
      input.on('blur', () => {
        if (this.fieldFocus === input) this.fieldFocus = null;
      });
      input.on('change', (_e, cx) => {
        if (st.error) {
          st.error = null;
          st.errorKey = null;
          cx.notify();
        }
      });
      st.inputs.set(field.key, input);
    }
    return input;
  }

  async submitForm(ask, cx) {
    const st = this.askState(ask);
    const fields = elicitFields(ask.request);
    const values = new Map(st.values);
    for (const [key, input] of st.inputs) values.set(key, input.value());
    const answer = elicitAnswer(fields, values);
    if (answer.error) {
      st.error = answer.error;
      st.errorKey = answer.key;
      st.inputs.get(answer.key)?.focus();
      return cx.notify();
    }
    await this.respond(ask, { action: 'accept', content: answer.content }, cx);
  }

  async answerAsk(ask, key, cx, text) {
    const said = text ?? this.composer.text();
    const response = responseFor(ask, key, said);
    if (said && key === 'deny') this.composer.clear(cx);
    await this.respond(ask, response, cx);
  }

  async respond(ask, response, cx) {
    const s = this.session.state;
    // Shown as answered at once; the log confirms it.
    dropAsk(s, ask.id, response.behavior === 'deny' ? 'deny' : 'allow', Date.now());
    const tool = ask.toolId ? s.tools.get(ask.toolId) : null;
    if (tool && response.feedback) tool.feedback = response.feedback;
    const { feedback: _feedback, ...payload } = response;
    cx.notify();
    try {
      await this.session.respond(ask.id, payload);
    } catch (e) {
      this.error = `Answer not sent: ${e?.message ?? e}`;
      if (!s.asks.some(a => a.id === ask.id)) s.asks.unshift(ask);
    }
    this.composer.focus();
    cx.notify();
  }

  pickOption(ask, qi, oi, cx) {
    const st = this.askState(ask);
    const q = ask.request?.input?.questions?.[qi];
    const had = st.picked.get(qi) ?? [];
    if (q?.multiSelect)
      st.picked.set(
        qi,
        had.includes(oi) ? had.filter(x => x !== oi) : [...had, oi]
      );
    else st.picked.set(qi, had.includes(oi) ? [] : [oi]);
    cx.notify();
    // One question with one choice needs no second step.
    const questions = ask.request?.input?.questions ?? [];
    if (questions.length === 1 && !q?.multiSelect && st.picked.get(qi).length)
      cx.spawn(async cx => this.submitQuestions(ask, cx));
  }

  // The nth option of a question card, counting across its questions.
  pickNumber(ask, n, cx) {
    let seen = 0;
    const questions = ask.request?.input?.questions ?? [];
    for (let qi = 0; qi < questions.length; qi += 1) {
      const count = questions[qi].options?.length ?? 0;
      if (n <= seen + count) return this.pickOption(ask, qi, n - seen - 1, cx);
      seen += count;
    }
  }

  async submitQuestions(ask, cx) {
    const st = this.askState(ask);
    if (!questionsAnswered(ask, st.picked, st.other)) {
      this.error = 'Pick an answer for every question first';
      return cx.notify();
    }
    await this.respond(ask, questionResponse(ask, st.picked, st.other), cx);
  }

  // Text sent from the box while a prompt is open: a reason for a "no", or an answer of one's own.
  async answerWithText(text, cx) {
    const ask = this.session.state.asks[0];
    if (!ask) return;
    if (isForm(ask)) {
      // A form is answered in its own fields: the words stay in the box.
      this.composer.setText(text, cx);
      this.error = 'Fill in the form above first (Esc cancels it)';
      return cx.notify();
    }
    if (ask.kind === 'question') {
      const st = this.askState(ask);
      const questions = ask.request?.input?.questions ?? [];
      const open = questions.findIndex(
        (_, i) =>
          !(st.picked.get(i) ?? []).length && !(st.other.get(i) ?? '').trim()
      );
      st.other.set(open < 0 ? 0 : open, text);
      if (questionsAnswered(ask, st.picked, st.other))
        return this.submitQuestions(ask, cx);
      return cx.notify();
    }
    await this.answerAsk(ask, 'deny', cx, text);
  }

  // A key that reaches the pane itself (it was clicked somewhere that takes no typing):
  // text goes to the box, Esc does what it does there.
  rootKey(e, cx) {
    if (!this.ready) return;
    if (this.sheet) {
      // A sheet whose button was clicked has lost the keyboard to the pane: Esc still
      // closes it.
      if (e.key !== 'escape') return;
      this.escape(cx);
      return this.composer.focus();
    }
    if (this.fieldFocus && e.key !== 'escape') return;
    if (e.key === 'escape') return this.escape(cx);
    const scroll = { pageup: 'prev', pagedown: 'next', home: 'top', end: 'bottom' }[e.key];
    if (scroll) {
      cx.stop_propagation();
      return this.scrollKey(e.modifiers?.shift ? (scroll === 'prev' ? 'top' : scroll === 'next' ? 'bottom' : scroll) : scroll, cx);
    }
    if (e.key === 'o' && e.modifiers?.control) {
      cx.stop_propagation();
      return this.toggleDetails(cx);
    }
    if (e.keystroke === findKeystroke()) {
      cx.stop_propagation();
      return openFind(this, cx);
    }
    if (!e.key_char || e.modifiers?.platform || e.modifiers?.control || e.key === 'enter' || e.key === 'tab') return;
    if (this.session.state.asks.length && /^[1-9]$/.test(e.key)) return this.askKey(e, cx);
    cx.stop_propagation();
    // A key typed on the pane goes to the field in use: the prompt search's while it is
    // open (the draft under it is not what the person sees).
    const search = this.composer.search;
    if (search) search.input.focus();
    else this.composer.focus();
    (search?.input ?? this.composer.input).replace(e.key_char);
    this.composer.changed(cx);
  }

  askKey(e, cx) {
    const ask = this.session.state.asks[0];
    if (!ask) return;
    const key = e.key;
    const st = this.askState(ask);
    const choices = choicesOf(ask);
    const stopIt = () => cx.stop_propagation();
    // A card that just appeared takes no answer for a moment: the Enter or digit on its
    // way was meant for what was there before. Esc ("no") is always taken.
    if (key !== 'escape' && Date.now() - st.shownAt < 600) return stopIt();
    // A form's fields take the typing themselves; only Esc is the card's.
    if (isForm(ask)) {
      if (key === 'escape') {
        stopIt();
        cx.spawn(async cx => this.respond(ask, { action: 'cancel' }, cx));
      }
      return;
    }
    if (key === 'escape') {
      stopIt();
      return void cx.spawn(async cx => this.answerAsk(ask, 'deny', cx));
    }
    if (
      /^[1-9]$/.test(key) &&
      !e.modifiers?.platform &&
      !e.modifiers?.control
    ) {
      stopIt();
      if (ask.kind === 'question') return this.pickNumber(ask, Number(key), cx);
      // Claude Code asked that this one is not approved by a single key.
      if (guarded(ask)) return;
      const choice = choices[Number(key) - 1];
      if (choice) cx.spawn(async cx => this.answerAsk(ask, choice.key, cx));
      return;
    }
    if (key === 'enter') {
      stopIt();
      if (ask.kind === 'question')
        return void cx.spawn(async cx => this.submitQuestions(ask, cx));
      const choice = choices[st.cursor] ?? choices[0];
      if (choice) cx.spawn(async cx => this.answerAsk(ask, choice.key, cx));
      return;
    }
    if (key === 'right' || key === 'down' || key === 'left' || key === 'up') {
      stopIt();
      const by = key === 'right' || key === 'down' ? 1 : -1;
      if (choices.length)
        st.cursor = (st.cursor + by + choices.length) % choices.length;
      return cx.notify();
    }
    if (
      key === 'tab' ||
      (e.key_char && !e.modifiers?.platform && !e.modifiers?.control)
    ) {
      // Typing goes to the box: the text becomes the answer's words.
      this.composer.focus();
      if (e.key_char && key !== 'tab') {
        stopIt();
        this.composer.input.replace(e.key_char);
        this.composer.changed(cx);
      }
    }
  }

  // -- small services for the rows --------------------------------------------------------------

  copy(id, text, cx) {
    cx.write_to_clipboard(text);
    this.copied = id;
    cx.notify();
    cx.timer.after(1400, cx => {
      if (this.copied === id) this.copied = null;
      cx.notify();
    });
  }

  openLink(url, cx) {
    if (/^https?:\/\//.test(url)) return cx.open_url(url);
    const target = fileTarget(url);
    if (target) cx.spawn(async cx => this.openFile(cx, target.path, target.line));
  }

  // A file of Claude's machine, to look at: read there and shown over the transcript.
  async openFile(cx, path, line) {
    let abs = String(path);
    const folder = this.cwd ?? this.session.state.session.cwd ?? this.p.cwd ?? '';
    if (abs.startsWith('~/')) {
      const home = /^(\/(?:Users|home)\/[^/]+|\/usr\/local\/google\/home\/[^/]+|\/root)/.exec(folder)?.[1];
      if (home) abs = `${home}${abs.slice(1)}`;
    } else if (!abs.startsWith('/')) abs = `${folder}/${abs.replace(/^\.\//, '')}`;
    this.file?.state?.release();
    const mine = (this.file = { path: abs, line: line ?? null, state: null, error: null });
    this.sheet = 'file';
    this.sheetFocus.focus();
    cx.notify();
    try {
      const text = await readTextFile(abs, { on: this.session.machine });
      if (this.file !== mine) return;
      if (text === null || text === undefined) mine.error = 'This file is not there.';
      else if (text.includes('\0')) mine.error = 'A binary file: nothing to read here.';
      else {
        const t = this.t ?? colors(theme());
        const ext = /\.([A-Za-z0-9]+)$/.exec(abs)?.[1]?.toLowerCase() ?? 'txt';
        const shown =
          text.length > 400000 ? `${text.slice(0, 400000)}\n… (cut here)` : text;
        mine.state = EditorState.new({
          language: FILE_LANG[ext] ?? ext,
          readonly: true,
          value: shown,
          font_family: this.font,
          font_size: 12,
          syntax: {
            keyword: t.ansi5,
            string: t.ansi2,
            comment: t.dim,
            function: t.ansi4,
            type: t.ansi3,
            number: t.ansi1,
            constant: t.ansi6,
          },
        });
        if (line && line > 1) {
          // The cursor on that line brings it into view.
          let at = 0;
          for (let n = 1; n < line && at >= 0; n += 1) at = shown.indexOf('\n', at) + 1 || -1;
          if (at > 0) {
            const end = shown.indexOf('\n', at);
            mine.state.set_selected_range({ start: at, end: end < 0 ? shown.length : end });
          }
        }
      }
    } catch (e) {
      if (this.file === mine)
        mine.error = `Cannot show this file: ${String(e?.message ?? e).slice(0, 160)}`;
    }
    cx.notify();
  }

  // Where a message's picture can be drawn from: its copy in the app's home.
  imagePath(img) {
    if (!img) return null;
    if (img.local) return img.local;
    if (!img.path || img.failed || this.p.fixture) return null;
    if (!img.fetching) {
      img.fetching = fetchBlob(this.session.machine, img.path).then(
        local => {
          img.local = local;
          this.refreshSoon();
        },
        () => {
          img.failed = true;
        }
      );
    }
    return null;
  }

  verbs() {
    const custom = this.session.state.settings?.spinnerVerbs;
    if (custom?.verbs?.length)
      return custom.mode === 'replace'
        ? custom.verbs
        : [...VERBS, ...custom.verbs];
    return VERBS;
  }

  // -- drawing ---------------------------------------------------------------------------------

  header(t) {
    const s = this.session.state;
    const folder = shortPath(s.session.cwd ?? this.p.cwd ?? '', null);
    const title =
      s.session.title ||
      (folder ? folder.slice(folder.lastIndexOf('/') + 1) || folder : 'Claude');
    const link = this.session.link;
    const busy = isBusy(s);
    const dot =
      link === 'live'
        ? s.asks.length
          ? (t.blocked ?? t.warn)
          : busy
            ? (t.working ?? t.accent)
            : t.ok
        : link === 'connecting'
          ? t.warn
          : link === 'stopped'
            ? t.dim
            : t.bad;
    const state =
      link === 'offline'
        ? 'offline'
        : link === 'connecting'
          ? 'connecting'
          : link === 'stopped'
            ? 'asleep'
            : s.asks.length
              ? 'needs you'
              : busy
                ? 'working'
                : '';
    return h_flex()
      .id(`${this.key}-head`)
      .w_full()
      .h(34)
      .flex_none()
      .px(12)
      .gap(8)
      .items_center()
      .border_b(1)
      .border_color(t.line)
      .text_size(SIZE.small)
      // The colour /color gave the conversation, as the terminal tints its prompt.
      .child(icon('spark', 14, colorTone(s.session.color, t) ?? t.spark))
      .child(
        div()
          .flex_none()
          .max_w(320)
          .truncate()
          .font_medium()
          .text_color(t.foreground)
          .child(title)
      )
      .child(
        div()
          .flex_1()
          .min_w(0)
          .truncate()
          .text_color(t.dim)
          .child(
            [this.p.machine, folder, s.session.branch ? `⎇ ${s.session.branch}` : null]
              .filter(Boolean)
              .join(' · ')
          )
      )
      .when(Boolean(state), el =>
        el.child(
          div().flex_none().text_size(SIZE.tiny).text_color(dot).child(state)
        )
      )
      .child(
        div()
          .size(7)
          .flex_none()
          .rounded(4)
          .bg(dot)
          .when(busy && link === 'live' && !s.asks.length, el =>
            el.loop('opacity', { from: 0.35, to: 1, period: 1300 })
          )
      )
      .when((s.background ?? []).length > 0, el =>
        el.child(
          h_flex()
            .id(`${this.key}-bg`)
            .flex_none()
            .h(20)
            .px(6)
            .gap(5)
            .items_center()
            .rounded(5)
            .cursor_pointer()
            .bg(alpha(t.accent, 0.14))
            .text_size(SIZE.tiny)
            .text_color(t.accent)
            .tooltip('Background work of this session')
            .on_click((_e, cx) => this.openTasks(cx, null))
            .child(icon('layers', 11))
            .child(div().child(`${s.background.length} in background`))
        )
      )
      .when(s.usage.cost > 0, el =>
        el.child(
          div()
            .flex_none()
            .pl(4)
            .text_size(SIZE.tiny)
            .text_color(t.dim)
            .child(cost(s.usage.cost))
        )
      )
      .child(
        iconButton(`${this.key}-btn-new`, 'plus', t, (_e, cx) =>
          cx.spawn(async cx => this.runLocal('clear', '', cx))
        ).tooltip('New conversation')
      )
      .child(
        iconButton(
          `${this.key}-btn-resume`,
          'history',
          t,
          (_e, cx) => cx.spawn(async cx => this.runLocal('resume', '', cx)),
          { active: this.sheet === 'resume' }
        ).tooltip('Earlier conversations')
      )
      .child(
        iconButton(
          `${this.key}-btn-status`,
          'info',
          t,
          (_e, cx) => cx.spawn(async cx => this.runLocal('status', '', cx)),
          { active: this.sheet === 'status' }
        ).tooltip('Session')
      );
  }

  working(t) {
    const s = this.session.state;
    const run = s.run;
    if (!isBusy(s) || s.asks.length) return null;
    const elapsed = run.since ? Date.now() - run.since : 0;
    let label = `${verbFor(run.verb ?? 0, this.verbs())}…`;
    if (run.stopping) label = 'Stopping…';
    else if (run.status === 'compacting')
      label = 'Compacting the conversation…';
    else if (run.retry)
      label = `Retrying${run.retry.attempt ? ` (${run.retry.attempt}/${run.retry.max ?? '?'})` : ''}…`;
    const parts = [];
    if (elapsed >= 1000) parts.push(duration(elapsed));
    if (run.tokens) parts.push(`↓ ${tokens(run.tokens)} tokens`);
    else if (run.thinkingTokens)
      parts.push(`thinking ${tokens(run.thinkingTokens)}`);
    if (run.hook) parts.push(`${run.hook.name} hook`);
    parts.push('esc to interrupt');
    return h_flex()
      .id(`${this.key}-working`)
      .w_full()
      .pt(12)
      .gap(8)
      .items_center()
      .text_size(SIZE.small)
      .child(
        div()
          .w(14)
          .flex_none()
          .text_color(t.spark)
          .text_size(14)
          .frames(FRAMES, 130)
      )
      .child(div().flex_none().text_color(t.spark).child(label))
      .child(
        div()
          .flex_1()
          .min_w(0)
          .truncate()
          .text_color(t.dim)
          .child(`(${parts.join(' · ')})`)
      )
      .when(Boolean(run.retry?.error), el =>
        el.child(
          div()
            .flex_none()
            .max_w(320)
            .truncate()
            .text_color(t.warn)
            .child(String(run.retry.error))
        )
      );
  }

  // The messages waiting behind the running turn.
  queue(t) {
    const s = this.session.state;
    const waiting = [
      ...s.queue,
      ...this.session.outbox.filter(
        m => !m.failed && isBusy(s) && !s.queue.some(q => q.uuid === m.uuid)
      ),
    ];
    if (!waiting.length) return null;
    return v_flex()
      .id(`${this.key}-queue`)
      .w_full()
      .gap(3)
      .pb(6)
      .children(
        waiting.map((m, index) =>
          h_flex()
            .id(`${this.key}-queued-${index}`)
            .w_full()
            .h(26)
            .px(10)
            .gap(8)
            .items_center()
            .rounded(8)
            .bg(t.codeBg)
      .border_1()
      .border_color(t.line)
            .text_size(SIZE.small)
            .child(icon('clock', 12, t.dim))
            .child(div().flex_none().text_color(t.dim).child('Queued'))
            .child(
              div()
                .flex_1()
                .min_w(0)
                .truncate()
                .text_color(t.muted)
                .child(oneLine(m.text, 200))
            )
            .child(
              div()
                .id(`${this.key}-queued-x-${index}`)
                .size(18)
                .flex()
                .items_center()
                .justify_center()
                .rounded(9)
                .cursor_pointer()
                .text_color(t.dim)
                .hover(st => st.bg(t.hover).text_color(t.foreground))
                .on_click((_e, cx) =>
                  cx.spawn(async cx => {
                    try {
                      await this.session.control(
                        {
                          subtype: 'cancel_async_message',
                          message_uuid: m.uuid,
                        },
                        10
                      );
                    } catch (e) {
                      this.error = `Could not cancel: ${e?.message ?? e}`;
                    }
                    cx.notify();
                  })
                )
                .child(icon('x', 10))
            )
        )
      );
  }

  // The checklist Claude keeps, pinned over the box while there is unfinished work.
  todos(t) {
    const todos = this.session.state.todos;
    if (!todos?.length) return null;
    const done = todos.filter(x => x.status === 'completed').length;
    if (done === todos.length && !isBusy(this.session.state)) return null;
    const id = `${this.key}-todos`;
    const open = this.open.get(id) ?? false;
    const current =
      todos.find(x => x.status === 'in_progress') ??
      todos.find(x => x.status !== 'completed');
    const head = h_flex()
      .id(id)
      .w_full()
      .h(26)
      .px(10)
      .gap(8)
      .items_center()
      .rounded(8)
      .cursor_pointer()
      .bg(t.codeBg)
      .border_1()
      .border_color(t.line)
      .text_size(SIZE.small)
      .hover(st => st.bg(t.hover))
      .on_click((_e, cx) => {
        this.open.set(id, !open);
        cx.notify();
      })
      .child(icon('checklist', 12, t.accent))
      .child(
        div().flex_none().text_color(t.muted).child(`${done}/${todos.length}`)
      )
      .child(
        div()
          .flex_1()
          .min_w(0)
          .truncate()
          .text_color(t.foreground)
          .child(
            !current
              ? 'All done'
              : current.status === 'in_progress'
                ? (current.activeForm ?? current.content ?? '')
                : (current.content ?? '')
          )
      )
      .child(icon(open ? 'chevron-down' : 'chevron-up', 10, t.dim));
    if (!open) return div().w_full().pb(6).child(head);
    return v_flex()
      .w_full()
      .pb(6)
      .gap(4)
      .child(
        v_flex()
          .w_full()
          .px(10)
          .py(6)
          .gap(2)
          .rounded(8)
          .bg(t.codeBg)
          .children(
            todos.map((todo, index) => {
              const isDone = todo.status === 'completed';
              const active = todo.status === 'in_progress';
              return h_flex()
                .id(`${id}-${index}`)
                .gap(8)
                .min_h(22)
                .items_center()
                .text_size(SIZE.small)
                .child(
                  icon(
                    isDone ? 'square-check' : active ? 'circle-dot' : 'square',
                    13,
                    isDone ? t.ok : active ? t.accent : t.dim
                  )
                )
                .child(
                  div()
                    .flex_1()
                    .min_w(0)
                    .truncate()
                    .text_color(
                      isDone ? t.dim : active ? t.foreground : t.muted
                    )
                    .child(todo.content ?? '')
                );
            })
          )
      )
      .child(head);
  }

  emptyState(t) {
    const link = this.session.link;
    const s = this.session.state;
    const starting = link === 'connecting' || s.run.state === 'starting';
    const text =
      link === 'offline'
        ? 'Cannot reach Claude Code'
        : starting
          ? 'Starting Claude…'
          : 'What should we build?';
    const detail =
      link === 'offline'
        ? this.session.error
        : s.history.loading
          ? 'Reading the conversation…'
          : this.cwd
            ? shortPath(this.cwd, null)
            : '';
    return v_flex()
      .w_full()
      .max_w(COLUMN)
      .px(20)
      .pt(90)
      .gap(8)
      .items_center()
      .child(
        link !== 'offline' && starting
          ? div().text_color(t.spark).text_size(26).frames(FRAMES, 130)
          : icon('spark', 28, link === 'offline' ? t.bad : t.spark)
      )
      .child(
        div()
          .text_size(15)
          .text_color(link === 'offline' ? t.bad : t.muted)
          .child(text)
      )
      .when(Boolean(detail), el =>
        el.child(
          div()
            .max_w(560)
            .text_size(SIZE.small)
            .text_color(t.dim)
            .child(String(detail))
        )
      );
  }

  // Claude Code is not running: why, and a way back.
  stoppedNote(t) {
    const s = this.session.state;
    const link = this.session.link;
    const exited = s.run.state === 'exited';
    if (link === 'offline' && s.items.length)
      return v_flex()
        .id(`${this.key}-offline`)
        .w_full()
        .mt(12)
        .px(12)
        .py(8)
        .rounded(8)
        .border_1()
        .border_color(t.line)
        .text_size(SIZE.small)
        .text_color(t.muted)
        .child(
          div().child(
            `Not connected${this.session.error ? `: ${oneLine(this.session.error, 200)}` : ''}. Trying again; what Claude does meanwhile shows when the link is back.`
          )
        );
    if (!exited && link !== 'stopped') return null;
    const code = s.run.exit?.code;
    const failed = exited && code !== 0 && code !== null && code !== undefined;
    const lines = failed ? (s.run.exit?.stderr ?? []).slice(-6) : [];
    // Its last words may say why (nobody logged in, credentials gone): then so does the note.
    const why = failed ? exitHelp(s.run.exit) : null;
    const text = why
      ? why.title
      : failed
        ? `Claude Code stopped (exit ${code})`
        : s.run.exit?.error
        ? `Claude Code did not start: ${s.run.exit.error}`
        : this.session.handedOff
          ? 'This conversation went to a terminal. A message here brings it back: quit Claude there first.'
          : 'This conversation is asleep. Send a message to wake it.';
    return v_flex()
      .id(`${this.key}-stopped`)
      .w_full()
      .mt(12)
      .px(12)
      .py(8)
      .gap(4)
      .rounded(8)
      .border_1()
      .border_color(failed || s.run.exit?.error ? alpha(t.bad, 0.4) : t.line)
      .bg(failed || s.run.exit?.error ? alpha(t.bad, 0.06) : t.codeBg)
      .child(
        h_flex()
          .gap(8)
          .items_center()
          .text_size(SIZE.small)
          .child(icon(failed ? 'alert' : 'clock', 13, failed ? t.bad : t.muted))
          .child(
            div()
              .flex_1()
              .min_w(0)
              .text_color(failed ? t.bad : t.muted)
              .child(text)
          )
          .child(
            h_flex()
              .id(`${this.key}-wake`)
              .h(24)
              .px(10)
              .items_center()
              .rounded(6)
              .cursor_pointer()
              .bg(t.selected)
              .text_color(t.foreground)
              .hover(st => st.bg(t.hover))
              .on_click((_e, cx) =>
                cx.spawn(async cx => {
                  try {
                    if (exited && this.session.link === 'live')
                      await this.session.restart({
                        resume: true,
                        reason: 'wake',
                      });
                    else {
                      this.session.handedOff = false;
                      await this.session.ensure();
                      this.session.wake?.();
                    }
                  } catch (e) {
                    this.error = `Could not start: ${e?.message ?? e}`;
                  }
                  cx.notify();
                })
              )
              .child(
                div().child(
                  failed ? 'Restart' : this.session.handedOff ? 'Continue here' : 'Wake'
                )
              )
          )
      )
      .when(Boolean(why), el =>
        el.child(div().text_size(SIZE.small).text_color(t.muted).child(why.help))
      )
      .when(lines.length > 0, el =>
        el.child(
          v_flex()
            .font_family(this.font)
            .text_size(SIZE.tiny)
            .text_color(t.dim)
            .children(lines.map(line => div().child(oneLine(line, 220))))
        )
      );
  }

  sheetView(t) {
    return sheetView(this, t);
  }

  sheetKey(e, cx) {
    return sheetKey(this, e, cx);
  }

  render(cx) {
    const t = colors(theme());
    this.t = t;
    this.font = codeFont();
    this.prose = proseFont(this.p?.font);
    this.lastRender = Date.now();
    if (!this.ready) {
      this.seen = Date.now();
      return v_flex()
        .id('mc-starting')
        .size_full()
        .items_center()
        .justify_center()
        .bg(t.background)
        .child(div().text_color(t.spark).text_size(24).frames(FRAMES, 130));
    }
    const began = Date.now();
    const s = this.session.state;
    const folderNow = s.session.cwd ?? this.p.cwd ?? null;
    // Rows show paths relative to the folder: a new folder, a new description of each.
    if (folderNow !== this.cwd && this.cwd !== undefined) this.cache.clear();
    this.cwd = folderNow;
    this.agent.frame(cx);
    this.composer.takeReturned(cx);
    const all = s.items;
    // `skip` newest rows are left out while the person reads further back than one
    // frame can draw. Rows that come meanwhile join them: what is read stays in place.
    if (this.skip > 0 && all.length > (this.rowCount ?? all.length))
      this.skip += all.length - this.rowCount;
    this.rowCount = all.length;
    this.skip = Math.max(0, Math.min(this.skip, Math.max(0, all.length - 1)));
    const until = all.length - this.skip;
    if (this.floor >= until) this.floor = 0;
    const view = recentRows(this, until < all.length ? all.slice(0, until) : all, {
      limit: this.shown,
      budget: BUDGET_MS,
      floor: this.floor,
    });
    const rows = view.elements;
    const from = view.from;
    if (view.cut && !this.refreshes?.length) this.refreshSoon();
    const busy = isBusy(s);
    const pending = this.session.outbox.filter(m => !m.failed && !busy);
    const failed = this.session.outbox.filter(m => m.failed);
    const ask = s.asks[0] ?? null;
    // Decided once, when the card arrives. It takes the keyboard only from this pane's
    // own empty box: someone typing in a terminal or another pane, in the find bar or the
    // prompt search, keeps it (their next key would have answered the card), and a click
    // into the box later stays in the box.
    const arrived = ask && this.focusedAsk !== ask.id && !checking();
    if (arrived) this.focusedAsk = ask.id;
    if (
      arrived &&
      this.composer.empty() &&
      this.composer.hasFocus &&
      !this.composer.search &&
      !this.find &&
      !this.fieldFocus
    ) {
      cx.timer.after(0, () => {
        const first = isForm(ask) ? [...this.askState(ask).inputs.values()][0] : null;
        if (first) first.focus();
        else this.askFocus.focus();
      });
    }
    const working = this.working(t);
    const stopped = this.stoppedNote(t) ?? authCard(this, t);
    const empty = !all.length && !pending.length && !failed.length;
    // The scroll area's own children, one per row: the kit scrolls to a direct child, so
    // the keys can bring a message into view.
    const wrap = el => div().w_full().max_w(COLUMN).px(20).child(el);
    const kids = [div().id(`${this.key}-top`).w_full().h(16).flex_none()];
    if (from > 0)
      kids.push(
        wrap(
          h_flex()
            .id(`${this.key}-earlier`)
            .w_full()
            .h(28)
            .mb(8)
            .justify_center()
            .items_center()
            .rounded(6)
            .cursor_pointer()
            .text_size(SIZE.tiny)
            .text_color(t.muted)
            .hover(st => st.bg(t.hover).text_color(t.foreground))
            .on_click((_e, cx) => {
              // The find bar's hold on the window goes, and earlier rows come, in one click.
              this.floor = 0;
              if (this.shown < MAX_ROWS) this.shown = Math.min(MAX_ROWS, this.shown + WINDOW);
              else this.skip += WINDOW;
              this.stick = false;
              cx.notify();
            })
            .child(div().child(`Show earlier (${from} more)`))
        )
      );
    if (s.history.loading)
      kids.push(
        wrap(
          div()
            .pb(8)
            .text_size(SIZE.tiny)
            .text_color(t.dim)
            .child('Reading the conversation…')
        )
      );
    // The kit brings a child into sight with the smallest scroll, so a message already in
    // view would not move. For the frame that asks, the message's box is made as tall as
    // the view: bringing that into sight puts the message at the top edge. The next frame
    // gives the box its own height back.
    this.userCount = view.users.length;
    if (this.keyAt !== null && this.keyAt >= view.users.length) this.keyAt = null;
    // The find bar brings a row to the top edge the same way. The box is exactly as tall
    // as the view, not at least: its row may be taller than the view. It also marks the
    // rows that hold its text, by the box's own style: an element more around a row would
    // change the shape of what the scroll area holds (see findbar.js).
    const stretch =
      this.wantProbe && this.keyAt !== null
        ? (view.users[this.keyAt] ?? -1)
        : findProbe(this, view, cx);
    const tall = Math.max(120, Math.round(this.viewH || (this.size.height || 700) - 150));
    rows.forEach((row, index) => {
      const box = this.find
        ? findMark(this, wrap(row), view.ids[index], index === stretch)
        : wrap(row);
      if (index !== stretch) return void kids.push(box);
      this.scroll.scroll_to_item(kids.length);
      // This child is at the top edge now: the distance to the end is what lies below it.
      if (this.awayFrom !== null) this.awayFrom = kids.length;
      kids.push(box.h(tall).flex_none().overflow_hidden());
      cx.timer.after(30, cx => cx.notify());
    });
    this.wantProbe = false;
    for (const m of pending)
      kids.push(
        wrap(
          div()
            .w_full()
            .pt(22)
            .child(userBubble(this, { ...m, id: `out-${m.uuid}` }, { pending: true }))
        )
      );
    for (const m of failed)
      kids.push(
        wrap(
          div()
            .w_full()
            .pt(22)
            .child(
              userBubble(this, { ...m, id: `out-${m.uuid}`, delivery: 'cancelled' }, {})
            )
        )
      );
    if (this.skip > 0)
      kids.push(
        wrap(
          h_flex()
            .id(`${this.key}-later`)
            .w_full()
            .h(28)
            .mt(10)
            .justify_center()
            .items_center()
            .rounded(6)
            .cursor_pointer()
            .text_size(SIZE.tiny)
            .text_color(t.muted)
            .hover(st => st.bg(t.hover).text_color(t.foreground))
            .on_click((_e, cx) => {
              this.skip = Math.max(0, this.skip - WINDOW);
              if (!this.skip) this.sticky();
              cx.notify();
            })
            .child(div().child(`Show later (${this.skip} newer)`))
        )
      );
    if (working && !this.skip) kids.push(wrap(working));
    // An element has one place: with nothing said yet the note goes under the greeting.
    if (stopped && !empty) kids.push(wrap(stopped));
    // While the keys walk the messages, the end has room for the last one to reach the top;
    // the same for the row the find bar went to (`room`).
    kids.push(
      div()
        .id(`${this.key}-end`)
        .w_full()
        .h(this.keyAt !== null || this.room ? tall : 20)
        .flex_none()
    );
    const shownKids = empty
      ? [
          v_flex()
            .w_full()
            .items_center()
            .child(this.emptyState(t))
            .when(Boolean(stopped), el => el.child(wrap(stopped))),
          div().id(`${this.key}-end`).w_full().h(1).flex_none(),
        ]
      : kids;
    this.endIndex = shownKids.length - 1;
    this.heights.length = shownKids.length; // each child's height, as the layout reports it
    // While the view follows the conversation, a frame whose rows differ from the last
    // one's asks for the end again: rows drawn late (a long conversation fills in over a
    // few frames) and rows that grew push it away. A frame with the same rows leaves the
    // view where the person may have dragged it.
    const last = all[all.length - 1];
    const drawn = `${shownKids.length}|${from}|${view.cut}|${last?.id}|${last?.rev}|${Boolean(working)}|${s.asks.length}`;
    const asked = this.wantEnd || (this.stick && this.keyAt === null && drawn !== this.drawn);
    if (asked) {
      this.wantEnd = false;
      this.scroll.scroll_to_item(this.endIndex);
      if (!this.settleTick) this.settleSoon(cx);
    }
    this.settleTick = false;
    (this.trace ??= []).push([Date.now() % 100000, drawn, asked ? 1 : 0, this.endIndex, Date.now() - began]);
    if (this.trace.length > 60) this.trace.shift();
    this.drawn = drawn;
    const queue = this.queue(t);
    const todos = this.todos(t);
    this.perf.render = Date.now() - began;
    // A frame that came close to the app's limit gets fewer rows next time.
    if (this.perf.render > 36 && this.shown > 16) this.shown = Math.max(16, this.shown - 8);
    this.perf.worst = Math.max(this.perf.worst, this.perf.render);
    this.perf.frames += 1;
    return v_flex()
      .id(`${this.key}-root`)
      .size_full()
      .bg(t.background)
      .text_color(t.foreground)
      .track_focus(this.rootFocus)
      .when(true, el => this.agent.keyed(el))
      .on_key_down((e, cx) => this.rootKey(e, cx))
      .on_size_change((size, cx) => {
        this.size = size;
        cx.notify();
      })
      .on_drop((e, cx) => this.composer.dropped(e.paths, cx))
      .child(this.header(t))
      .child(
        div()
          .relative()
          .flex_1()
          .min_h(0)
          .w_full()
          .on_size_change(size => {
            this.viewH = size.height;
          })
          .child(
            v_flex()
              .id(`${this.key}-scroll`)
              .size_full()
              .items_center()
              .overflow_y_scrollbar()
              .track_scroll(this.scroll)
              .on_scroll_wheel((e, cx) => {
                // How far the view is from the end, counted from the wheel (the kit does
                // not say where a scroll area stands). It cannot be further than there is
                // to scroll: without that bound, wheeling past the top was counted too, and
                // the end was never "reached" again.
                const dy = e?.delta?.y ?? 0;
                const all = this.heights.reduce((sum, h) => sum + (h ?? 0), 0);
                const room = Math.max(0, all - (this.viewH || 0));
                if (this.awayFrom !== null) {
                  // After a jump: the rows from the one at the top edge down, less a view.
                  const below = this.heights
                    .slice(this.awayFrom)
                    .reduce((sum, h) => sum + (h ?? 0), 0);
                  this.away = Math.max(0, below - (this.viewH || 0));
                  this.awayFrom = null;
                }
                this.away = Math.min(room, Math.max(0, this.away + dy));
                // The end of the rows drawn is the conversation's end only when nothing
                // newer is paged out: with rows held back, the bottom is not "latest".
                const stick = this.away < 4 && !this.skip;
                if (stick === this.stick) return;
                // Following again is one thing, wherever it starts: the window, the find
                // bar's hold and the key walk are all let go.
                if (stick) this.sticky();
                else this.stick = false;
                cx.notify(); // the "Latest" button comes and goes with it
              })
              .on_mouse_down('left', (_e, cx) => {
                if (this.composer.picker) {
                  this.composer.picker = null;
                  cx.notify();
                }
              })
              .children(
                shownKids.map((kid, i) =>
                  kid.on_size_change(size => {
                    this.heights[i] = size.height;
                  })
                )
              )
          )
          .when(!this.stick && !empty, el =>
            el.child(
              h_flex()
                .absolute()
                .bottom(10)
                .left(0)
                .w_full()
                .justify_center()
                .child(
                  h_flex()
                    .id(`${this.key}-latest`)
                    .h(26)
                    .px(10)
                    .gap(6)
                    .items_center()
                    .rounded(13)
                    .cursor_pointer()
                    .bg(t.popover ?? t.surface)
                    .border_1()
                    .border_color(t.line)
                    .shadow_md()
                    .text_size(SIZE.tiny)
                    .text_color(t.muted)
                    .hover(st => st.text_color(t.foreground))
                    .on_click((_e, cx) => {
                      this.sticky();
                      cx.notify();
                    })
                    .child(icon('arrow-down', 11))
                    .child(div().child(busy ? 'New output' : 'Latest'))
                )
            )
          )
          .when(Boolean(this.find), el => el.child(findBar(this, t)))
          .when(Boolean(this.sheet), el =>
            el.child(
              v_flex()
                .id(`${this.key}-veil`)
                .absolute()
                .inset_0()
                .items_center()
                .pt(24)
                .px(16)
                .bg(alpha(t.background, 0.82))
                .on_mouse_down('left', (_e, cx) => {
                  this.sheet = null;
                  cx.notify();
                })
                .child(
                  div()
                    .w_full()
                    .max_w(
                      this.sheet === 'file' || (this.sheet === 'info' && this.info?.what === 'diff')
                        ? 1040
                        : 720
                    )
                    .on_mouse_down('left', (_e, cx) => cx.stop_propagation())
                    .child(this.sheetView(t))
                )
            )
          )
      )
      .child(
        h_flex()
          .w_full()
          .flex_none()
          .justify_center()
          .px(12)
          .pb(10)
          .child(
            v_flex()
              .w_full()
              .max_w(COLUMN)
              .when(Boolean(this.error), el =>
                el.child(
                  h_flex()
                    .id(`${this.key}-error`)
                    .w_full()
                    .pb(6)
                    .gap(6)
                    .items_center()
                    .text_size(SIZE.tiny)
                    .text_color(t.bad)
                    .child(icon('alert', 11))
                    .child(
                      div()
                        .flex_1()
                        .min_w(0)
                        .truncate()
                        .child(String(this.error))
                    )
                    .child(
                      div()
                        .id(`${this.key}-error-x`)
                        .cursor_pointer()
                        .text_color(t.dim)
                        .on_click((_e, cx) => {
                          this.error = null;
                          cx.notify();
                        })
                        .child(icon('x', 10))
                    )
                )
              )
              .when(Boolean(ask), el =>
                el.child(
                  div()
                    .id(`${this.key}-asks`)
                    .w_full()
                    .pb(6)
                    .track_focus(this.askFocus)
                    .on_key_down((e, cx) => this.askKey(e, cx))
                    .child(askCard(this, ask))
                )
              )
              .when(Boolean(todos), el => el.child(todos))
              .when(Boolean(queue), el => el.child(queue))
              .child(this.composer.render(t))
          )
      );
  }
}
