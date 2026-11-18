import * as fs from 'fs/promises';
import {
  h_flex,
  v_flex,
  ScrollHandle,
  TextareaState,
  Textarea,
} from 'gpui-base';
// my-claude: a native pane for Claude Code. The session runs headless on its machine behind
// bridge.py (see transport.js); this pane draws its transcript and takes what the person types.
//
// Opened as a pane or a tab with props:
//   { slot, cwd, machine, opts: { model, mode, effort, ... }, resume, fixture }
//   slot: the name of this pane's session daemon on that machine (made up when absent);
//   cwd: the folder Claude works in; machine: an hc machine, null for this one;
//   resume: a session id to continue; fixture: a recorded log to show (tests).
import { View, div } from 'gpui-kit';
import { appHome, checking, nextCommand, props, settings, theme } from 'herdr';

import { isBusy, applyLines, createState } from './store.js';
import { rowsOf, userBubble } from './transcript.js';
import { Session, newUuid } from './transport.js';
import {
  COLUMN,
  SIZE,
  alpha,
  codeFont,
  colors,
  cost,
  duration,
  icon,
  shortPath,
  tokens,
} from './ui.js';
import { verbFor } from './verbs.js';

const WINDOW = 120; // rows drawn from the end; "show earlier" adds as many

export default class MyClaude extends View {
  init(_props, cx) {
    const p = props() ?? {};
    this.p = p;
    this.slot =
      p.slot ?? localStorage.getItem('slot') ?? `p${newUuid().slice(0, 8)}`;
    if (!p.slot && !checking()) localStorage.setItem('slot', this.slot);
    this.key = `mc-${this.slot}`;
    this.open = new Map();
    this.cache = new Map();
    this.copied = null;
    this.shown = WINDOW;
    this.stick = true;
    this.away = 0;
    this.scroll = ScrollHandle.new();
    this.size = { width: 0, height: 0 };
    this.error = null;
    this.session = new Session({
      slot: this.slot,
      machine: p.machine ?? null,
      cwd: p.cwd ?? null,
      opts: p.opts ?? {},
      resume: p.resume ?? null,
    });
    this.session.onChange = () => this.changed();
    this.input = TextareaState.new({ placeholder: 'Ask Claude…', value: '' });
    this.input.set_auto_grow(1, 12);
    this.typed = ['', ''];
    this.input.on('change', () => {
      const text = this.input.value();
      if (text !== this.typed[1]) this.typed = [this.typed[1], text];
    });
    this.input.on('submit', (e, cx) => {
      if (!e?.shift) cx.spawn(async cx => this.submit(cx));
    });

    cx.spawn(async cx => {
      for (;;) {
        const command = await nextCommand();
        await this.command(command, cx);
        cx.notify();
      }
    });
    if (checking()) return;
    if (p.fixture) cx.spawn(async cx => this.loadFixture(p.fixture, cx));
    else cx.spawn(async cx => this.session.run(cx));
    // The working line's clock.
    cx.timer.every(1000, cx => {
      if (isBusy(this.session.state)) cx.notify();
    });
  }

  async close() {
    this.session.close();
    try {
      await this.session.send({ op: 'detach' }, 2000);
    } catch {
      // The daemon reaps itself anyway.
    }
  }

  async loadFixture(path, cx) {
    try {
      const text = await fs.readFile(path, 'utf8');
      const state = createState();
      applyLines(state, text);
      this.session.state = state;
      this.session.link = 'live';
    } catch (e) {
      this.error = `fixture: ${e?.message ?? e}`;
    }
    cx.notify();
  }

  changed() {
    if (this.stick) this.scroll.scroll_to_item(1);
  }

  userScrolled() {}

  async command(command, cx) {
    if (command === 'focus') this.input.focus();
    else if (command.startsWith('fill:'))
      this.input.set_value(command.slice(5));
    else if (command === 'send') await this.submit(cx);
    else if (command === 'stop') await this.session.interrupt().catch(() => {});
    else if (command === 'bottom') {
      this.stick = true;
      this.away = 0;
      this.scroll.scroll_to_item(1);
    } else if (command.startsWith('open:'))
      this.open.set(command.slice(5), true);
    else if (command === 'stats') await this.writeStats();
  }

  // How the stream arrived, for looking at smoothness: data/my-claude/stats-<slot>.json.
  async writeStats() {
    const at = this.session.arrivals;
    const gaps = [];
    for (let i = 1; i < at.length; i += 1) gaps.push(at[i] - at[i - 1]);
    const sorted = [...gaps].sort((a, b) => a - b);
    const pick = q =>
      sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))] ?? null;
    const stats = {
      polls: this.session.polls,
      pieces: at.length,
      median_ms: pick(0.5),
      p90_ms: pick(0.9),
      max_ms: sorted[sorted.length - 1] ?? null,
      link: this.session.link,
      offset: this.session.offset,
    };
    await fs.mkdir(`${appHome()}/data/my-claude`, { recursive: true });
    await fs.writeFile(
      `${appHome()}/data/my-claude/stats-${this.slot}.json`,
      JSON.stringify(stats)
    );
  }

  async submit(cx) {
    const text = this.input.value().replace(/\s+$/, '');
    if (!text.trim()) {
      this.input.set_value(text);
      return;
    }
    this.input.set_value('');
    this.typed = ['', ''];
    this.stick = true;
    this.away = 0;
    cx.notify();
    try {
      await this.session.user({ text });
    } catch (e) {
      this.error = `Not sent: ${e?.message ?? e}`;
      this.input.set_value(text);
    }
    cx.notify();
  }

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
    if (/^https?:\/\//.test(url)) cx.open_url(url);
  }

  imagePath(img) {
    return img?.local ?? null;
  }

  header(t) {
    const s = this.session.state;
    const title =
      s.session.title ||
      shortPath(s.session.cwd ?? this.p.cwd ?? '', null) ||
      'Claude';
    const link = this.session.link;
    const dot =
      link === 'live'
        ? isBusy(s)
          ? t.working
          : t.ok
        : link === 'connecting'
          ? t.warn
          : t.bad;
    const model = (s.session.modelUsed ?? s.session.model ?? '')
      .replace(/^claude-/, '')
      .replace(/[@-]\d{8}$/, '');
    return h_flex()
      .id(`${this.key}-head`)
      .w_full()
      .h(34)
      .flex_none()
      .px(12)
      .gap(10)
      .items_center()
      .border_b(1)
      .border_color(t.line)
      .text_size(SIZE.small)
      .child(icon('spark', 14, t.spark))
      .child(
        div()
          .flex_none()
          .max_w(360)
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
          .child(this.p.machine ? `${this.p.machine}` : '')
      )
      .when(Boolean(model), el =>
        el.child(div().flex_none().text_color(t.muted).child(model))
      )
      .when(s.usage.cost > 0, el =>
        el.child(div().flex_none().text_color(t.dim).child(cost(s.usage.cost)))
      )
      .when(s.usage.context > 0 && s.usage.window > 0, el =>
        el.child(
          div()
            .flex_none()
            .text_color(t.dim)
            .child(`${Math.round((s.usage.context / s.usage.window) * 100)}%`)
        )
      )
      .child(div().size(7).flex_none().rounded(4).bg(dot));
  }

  working(t) {
    const s = this.session.state;
    const run = s.run;
    if (!isBusy(s) || s.asks.length) return null;
    const elapsed = run.since ? Date.now() - run.since : 0;
    let label = `${verbFor(run.verb ?? 0)}…`;
    if (run.status === 'compacting') label = 'Compacting conversation…';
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
          .frames(['✢', '✳', '✶', '✻', '✽', '✻', '✶', '✳'], 130)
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

  render(cx) {
    const t = colors(theme());
    this.t = t;
    this.font = codeFont();
    const s = this.session.state;
    this.cwd = s.session.cwd ?? this.p.cwd ?? null;
    const all = s.items;
    const from = Math.max(0, all.length - this.shown);
    const rows = rowsOf(this, from > 0 ? all.slice(from) : all);
    const pending = this.session.outbox.filter(m => !m.failed);
    const busy = isBusy(s);
    const column = v_flex()
      .id(`${this.key}-column`)
      .w_full()
      .max_w(COLUMN)
      .px(20)
      .pt(16)
      .pb(20)
      .when(from > 0, el =>
        el.child(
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
              this.shown += WINDOW;
              this.stick = false;
              cx.notify();
            })
            .child(
              div().child(`Show ${Math.min(WINDOW, from)} earlier of ${from}`)
            )
        )
      )
      .children(rows)
      .children(
        pending.map(m =>
          div()
            .w_full()
            .pt(22)
            .child(
              userBubble(
                this,
                { ...m, id: `out-${m.uuid}` },
                { pending: !busy, queued: busy }
              )
            )
        )
      )
      .when(Boolean(this.working(t)), el => el.child(this.working(t)));
    const empty = !all.length && !pending.length;
    return v_flex()
      .id(`${this.key}-root`)
      .size_full()
      .bg(t.background)
      .text_color(t.foreground)
      .on_size_change((size, cx) => {
        this.size = size;
        cx.notify();
      })
      .child(this.header(t))
      .child(
        div()
          .relative()
          .flex_1()
          .min_h(0)
          .w_full()
          .child(
            v_flex()
              .id(`${this.key}-scroll`)
              .size_full()
              .items_center()
              .overflow_y_scrollbar()
              .track_scroll(this.scroll)
              .on_scroll_wheel(e => {
                const dy = e?.delta?.y ?? 0;
                this.away = Math.max(0, this.away + dy);
                this.stick = this.away < 4;
              })
              .child(empty ? this.emptyState(t) : column)
              .child(div().id(`${this.key}-end`).w_full().h(1).flex_none())
          )
      )
      .when(Boolean(this.error), el =>
        el.child(
          div()
            .px(16)
            .py(4)
            .text_size(SIZE.tiny)
            .text_color(t.bad)
            .child(this.error)
        )
      )
      .child(
        h_flex()
          .w_full()
          .flex_none()
          .justify_center()
          .px(12)
          .pb(12)
          .child(
            v_flex()
              .id(`${this.key}-box`)
              .w_full()
              .max_w(COLUMN)
              .px(12)
              .py(10)
              .rounded(14)
              .border_1()
              .border_color(t.line)
              .bg(t.codeBg)
              .child(
                Textarea.new(this.input)
                  .w_full()
                  .text_size(SIZE.text)
                  .text_color(t.foreground)
              )
          )
      );
  }

  emptyState(t) {
    const link = this.session.link;
    const text =
      link === 'connecting'
        ? 'Starting Claude…'
        : link === 'offline'
          ? `Cannot reach the session: ${this.session.error ?? ''}`
          : 'What should we build?';
    return v_flex()
      .w_full()
      .max_w(COLUMN)
      .px(20)
      .pt(80)
      .gap(10)
      .items_center()
      .child(icon('spark', 28, link === 'offline' ? t.bad : t.spark))
      .child(
        div()
          .text_size(15)
          .text_color(link === 'offline' ? t.bad : t.muted)
          .child(text)
      );
  }
}
