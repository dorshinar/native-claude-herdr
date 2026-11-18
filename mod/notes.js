// Cards under the transcript for states that are not rows: a login in progress.
import { h_flex, v_flex } from 'gpui-base';
import { div } from 'gpui-kit';

import { oneLine } from './format.js';
import { linksIn } from './states.js';
import { SIZE, alpha, icon } from './ui.js';

// The person's command for refreshing cloud credentials (awsAuthRefresh, gcpAuthRefresh in
// Claude Code's settings) is running: what it printed last, and the addresses in that as
// links, since a login page is usually what it asks for. How it failed is a line of the
// transcript, which stays.
export function authCard(v, t) {
  const auth = v.session.state.auth;
  if (!auth?.authenticating) return null;
  // What it wrote on stderr while it runs is more of its words (gcloud asks there).
  const said = [...(auth.output ?? []), ...(auth.error ? [auth.error] : [])].flatMap(chunk =>
    String(chunk).split('\n')
  );
  const links = linksIn(said).slice(-3);
  const lines = said.filter(line => line.trim() && !links.includes(line.trim())).slice(-5);
  const tone = t.blocked ?? t.warn;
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
        .child(icon('spinner', 13, tone).spin(900))
        .child(
          div()
            .flex_1()
            .min_w(0)
            .text_color(t.foreground)
            .child(links.length ? 'Signing in: open the page below to go on' : 'Signing in…')
        )
    )
    .when(lines.length > 0, el =>
      el.child(
        v_flex()
          .w_full()
          .font_family(v.font)
          .text_size(SIZE.tiny)
          .text_color(t.dim)
          .children(lines.map(line => div().truncate().child(oneLine(line, 200))))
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
    );
}
