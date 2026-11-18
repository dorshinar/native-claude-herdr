// Cards under the transcript for states that are not rows: a login in progress.
import { h_flex, v_flex } from 'gpui-base';
import { div } from 'gpui-kit';

import { linksIn } from './states.js';
import { SIZE, alpha, icon, oneLine } from './ui.js';

// The person's command for refreshing cloud credentials (awsAuthRefresh, gcpAuthRefresh in
// Claude Code's settings) is running, or just failed: its last lines, and the addresses in
// them as links, since a login page is usually what it asks for.
export function authCard(v, t) {
  const auth = v.session.state.auth;
  if (!auth || (!auth.authenticating && !auth.error)) return null;
  const failed = Boolean(auth.error);
  const lines = (auth.output ?? [])
    .filter(line => String(line).trim())
    .slice(-6);
  const links = linksIn(auth.output).slice(-3);
  const tone = failed ? t.bad : (t.blocked ?? t.warn);
  return v_flex()
    .id(`${v.key}-auth`)
    .w_full()
    .mt(12)
    .px(12)
    .py(8)
    .gap(4)
    .rounded(8)
    .border_1()
    .border_color(alpha(tone, 0.4))
    .bg(alpha(tone, 0.06))
    .child(
      h_flex()
        .gap(8)
        .items_center()
        .text_size(SIZE.small)
        .child(
          failed
            ? icon('alert', 13, t.bad)
            : icon('spinner', 13, tone).spin(900)
        )
        .child(
          div()
            .flex_1()
            .min_w(0)
            .text_color(failed ? t.bad : t.foreground)
            .child(
              failed
                ? 'Signing in failed'
                : links.length
                  ? 'Signing in: open the page below to continue'
                  : 'Signing in…'
            )
        )
    )
    .when(lines.length > 0, el =>
      el.child(
        v_flex()
          .w_full()
          .font_family(v.font)
          .text_size(SIZE.tiny)
          .text_color(t.dim)
          .children(
            lines.map(line => div().truncate().child(oneLine(line, 200)))
          )
      )
    )
    .children(
      links.map((url, index) =>
        h_flex()
          .id(`${v.key}-auth-link-${index}`)
          .w_full()
          .gap(6)
          .items_center()
          .cursor_pointer()
          .text_size(SIZE.small)
          .text_color(t.accent)
          .hover(st => st.text_color(t.foreground))
          .on_click((_e, cx) => v.openLink(url, cx))
          .child(icon('external', 11))
          .child(div().flex_1().min_w(0).truncate().child(url))
      )
    )
    .when(failed, el =>
      el
        .child(
          div()
            .text_size(SIZE.small)
            .text_color(t.muted)
            .child(String(auth.error))
        )
        .child(
          div()
            .text_size(SIZE.tiny)
            .text_color(t.dim)
            .child(
              'Refresh the credentials in a terminal, then send the message again.'
            )
        )
    );
}
