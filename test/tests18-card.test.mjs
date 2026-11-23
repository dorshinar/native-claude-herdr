// tools/test.sh node test/tests18-card.test.mjs
// Pass 18's table of single breaks (tools/reviews/mutations-pass18.tsv), 18T9 (a11):
// what a Workflow card works out from its request is kept by the card AND by the folder
// and the home its title says a path by (asks.js `permissionBody`, 17P2). With the
// folder and the home out of that name test/c17-perf.test.mjs stayed green: it draws by
// the pane's frame, and main.js `render` empties everything kept when either changes,
// before it draws. So through the pane the two are one guard; the name is what holds
// for `askCard` itself, the door a view of the cards alone would draw by (four test
// files do). Drawn by it here, with no frame of the pane between.
import './stubs/register-tree.mjs';

import assert from 'node:assert/strict';
import test from 'node:test';

const { askingPane, holdClock } = await import('./stubs/pane.mjs');
const { texts } = await import('./stubs/tree.mjs');
await import('../mod/main.js');
const { askCard } = await import('../mod/asks.js');

holdClock();

// (A home no rule knows of until the daemon says it: format.js `homeOf` reads /home/… itself.)
// What a call hands its script, counting how often it is written out (c17-perf's).
function counted(args, walks) {
  return new Proxy(args, {
    ownKeys(target) {
      walks.n += 1;
      return Reflect.ownKeys(target);
    },
  });
}
async function card(walks) {
  const pane = await askingPane({
    far: { ops: { respond: { ok: true } } },
    request: {
      tool_name: 'Workflow',
      display_name: 'Workflow',
      input: { scriptPath: '/srv/me/w/flows/review.js', args: counted({ first: 'alpha' }, walks) },
      description: 'Review the change',
    },
  });
  const session = pane.v.session.state.session;
  return { ...pane, session, title: () => texts(askCard(pane.v, pane.ask)).find(text => /^Run the workflow in /.test(text)) };
}

test('18T9 (a11): the kept Workflow card says its path by the folder it is drawn in: another folder, the title anew, with no frame of the pane between; the same folder again, nothing worked out again', async () => {
  const walks = { n: 0 };
  const c = await card(walks);
  c.session.cwd = '/srv/me/w';
  c.session.home = null;
  assert.equal(c.title(), 'Run the workflow in flows/review.js?');
  const once = walks.n;
  assert.ok(once > 0, 'the test: the args were written out');
  for (let i = 0; i < 10; i += 1) c.title();
  assert.equal(walks.n, once, 'kept: ten more drawings write nothing out');
  // Claude moved to another folder (`/cd`, a worktree): the path is said from there.
  c.session.cwd = '/elsewhere';
  assert.equal(c.v.cwd, '/elsewhere');
  assert.equal(c.title(), 'Run the workflow in /srv/me/w/flows/review.js?');
  // … and back: the first one's, as it was kept.
  const twice = walks.n;
  c.session.cwd = '/srv/me/w';
  assert.equal(c.title(), 'Run the workflow in flows/review.js?');
  assert.equal(walks.n, twice, 'the card of that folder is still kept');
  c.v.session.close?.();
});

test('18T9 (a11): …and by the home the daemon reports: known only after the card was first drawn, the title says "~/…" from then on', async () => {
  const walks = { n: 0 };
  const c = await card(walks);
  c.session.cwd = '/elsewhere';
  c.session.home = null;
  assert.equal(c.title(), 'Run the workflow in /srv/me/w/flows/review.js?');
  c.session.home = '/srv/me';
  assert.equal(c.title(), 'Run the workflow in ~/w/flows/review.js?');
  c.v.session.close?.();
});
