// What each row of the transcript shows, part by part, and what has to be unfolded for a
// part to show. Pure: no host calls.
//
// transcript.js draws from this and find.js searches from it, so that what a find stops
// at is what is there to see. The caps ("show more" after so many lines), the names of the
// things a click opens and the rules for what a row shows at all are written here, once.
//
// A tool call's body is a list of parts (`bodyParts`): each says how it is drawn (`type`,
// with what that kind of drawing needs) and what of it can be read (`texts`). A text that
// can be read: { name, text, md, open, more }. `md`: drawn from markdown. `open`: what has
// to be unfolded for it to show, besides the row itself. `more`: { id, after, page, window },
// lines from `after` on show only once `id` is open, `page` more of them for each time
// "show more" was asked (the pane keeps that count under `id`: see `pagesOpen`), and at
// most `window` of them at once: paging further folds the first ones away (`shownRange`).
import { asJson, baseName, joined, notShown, plural, stripAnsi } from './format.js';
import { segments } from './markdown.js';
import { diagram, diagramCost, sound, sourceSize } from './mermaid-layout.js';
import { scene } from './mermaid-scenes.js';
import { errorHelp } from './states.js';
import {
  answerTo,
  asText,
  deniedReason,
  describe,
  diffOf,
  errorText,
  resultImages,
  resultText,
  todoText,
} from './tools.js';
import { flowAgentId, workflowGroups, workflowOutcome, workflowResult } from './workflow.js';

export const CAPS = {
  output: 10, // lines of a tool's output before "show more"
  command: 6, // of a long command
  input: 12, // of a call's input, shown as JSON
  diff: 28,
  code: 40, // of a file that was read, and of a fenced block in an answer
  page: 100, // lines each "show more" adds: a long block is never drawn whole at one click
  // Lines of one block drawn at once, past the ones that show folded (a view that takes
  // over 50 ms is not drawn at all): coloured ones a page, by what they cost (45 to 60
  // calls a line: 200 of them with the folded ones were 12,000 to 14,000 calls for one
  // drawing, and a page is what a row pays for when asked, `rowAsked`), and plain ones
  // (1,000 take 7 ms).
  window: 100,
  windowPlain: 1000,
  // What a row draws without being asked, all its blocks together, in calls of the kit
  // (a frame can take about 12,000, and a row being written is drawn again at every
  // piece): a block past it shows no line, only how many there are to show. And what a
  // line costs of that, counted for a line of a dozen words: a plain one, a coloured
  // one, one with its number, one of a diff; and a search result. What shows of a block
  // or a step whatever is left is paid first: a block's frame with the line that pages
  // it, a step's own line.
  row: 6000,
  // And what a row draws besides because the person asked for it (a block paged, a call
  // unfolded by hand), all of that together: a page of the costliest lines (so that one
  // block alone is never held back).
  rowAsked: 6000,
  plainLine: 3,
  codeLine: 45,
  numberedLine: 55,
  diffLine: 60,
  // A coloured line is an element for each of its pieces, so what it costs grows with its
  // length: the sums above pay `linePieces` calls of a line's pieces (ten pieces, half of
  // them coloured, at `piece` calls each: a plain one is one less), and what the lines of
  // a block cost over that is paid from the row's budget too, all of it or nothing: a
  // block whose pieces the row cannot pay draws its lines plain, one piece a line. (A
  // line was 45 to 60 calls whatever its length: a Write of a `.json` with one line of
  // 30 KB was 42,733 calls, forty lines of 2,000 characters in a fence 103,793, and no
  // frame of a pane with such a row came to its end.) `overLines`: the most the lines
  // of one block may cost over their charge, whatever the row has (a card's 750 pieces:
  // one line of 2,000 characters of minified code has its colours, one of 8 KB has not).
  piece: 4,
  linePieces: 35,
  overLines: 3000,
  // And the characters one drawing gives the colourer, all its blocks together (it reads
  // a text letter by letter, about 1 ms for 1,000: a line of 500 KB took 400 ms, and a
  // view has 50): a block past that draws its lines plain, unread.
  colourChars: 16000,
  figureLine: 28, // one of a text figure: a few coloured runs
  // A diagram that takes more calls than this to draw (mermaid-layout.js `diagramCost`:
  // some fifty nodes of a flowchart) shows as its source until it is asked for.
  diagram: 3000,
  link: 28,
  frame: 60,
  head: 65,
  fold: 32, // the line of a folded run of calls, which the pane draws itself at every frame
  // The parts of an answer (words, a fenced block, words…) drawn before "show more", and
  // what each "show more" adds: every part has a line of its own whatever the budget (the
  // words; the line that shows a block), and an answer of 165 blocks was more than a
  // frame takes. `part`: what such a line costs of the row's budget, where parts page.
  parts: 100,
  partsPage: 50,
  part: 14,
  links: 10, // search results before "show more"
  linksPage: 50, // and what each "show more" adds
  // The other lists of items, paged the same way (`LISTS`): a review's findings, the
  // to-dos in the row of the call that wrote them, the pictures of one message or one
  // answer. So many show folded, a page more for each "show more", and an item costs so
  // much of the row's budget, counted for the fullest one. (They had no cap by count
  // and were charged nothing: a row of 135 findings, of 317 to-dos or of 247 pictures
  // was over what a row may cost, and a TaskCreate adds to the list for a whole
  // conversation.)
  findings: 25,
  findingsPage: 50,
  finding: 48,
  todos: 40,
  todosPage: 100,
  todo: 21,
  pictures: 20,
  picturesPage: 50,
  picture: 26,
  // To-dos the checklist over the box shows when it is open, around the one the list is
  // at: that part is drawn in the pane's own frame, at every frame.
  checklist: 20,
  steps: 15, // steps of an agent shown before "N earlier steps"
  // What "Background work" draws of an agent's steps, in calls of the kit. The sheet is
  // drawn with every frame of the pane (a row is drawn when it changed), so it is held to
  // this whatever is unfolded in it: `sheet` for what shows by itself, `sheetAsked` for
  // the blocks the person paged. (The steps' heads are 2,200 calls more at the worst:
  // with these sums the sheet's costliest drawing stays under 6,000.)
  sheet: 1800,
  sheetAsked: 1800,
  userLong: 16, // a message of the person with more lines than this is folded
  userHead: 12, // to this many
  notice: 40, // lines of a plugin's note
  card: 24, // lines of what a permission card asks about, before "show more"
  cardLine: 240, // characters of one line on a card: a longer line counts as several
  cardDiff: 18, // and of a diff on one
  // Lines an opened card draws at a time, the others by "before" and "more": the pane
  // describes the card at every frame (a key on it, output arriving behind it), and a
  // page of 100 coloured lines took 6,000 to 8,000 of a frame's 12,000 calls.
  cardPage: 50,
  cardPieces: 750, // coloured pieces a card draws in a frame: a page with more is plain
};

// The names of what a click opens (`v.open` in the pane) and of the rows' elements.
export const ids = {
  tool: (key, row) => `${key}-tool-${row.id}`,
  thinking: (key, row) => `${key}-think-${row.id}`,
  userAll: (key, row) => `${key}-user-all-${row.id}`,
  md: (key, row, index) => `${key}-md-${row.id}-${index}`,
  parts: (key, row) => `${key}-parts-${row.id}`, // the parts of a long answer, paged
  row: (key, row) => `${key}-${row.id}`, // a summary of a compaction, a `!` command, a note
  all: id => `${id}:all`, // the "show more" of the block named `id`
  prompt: id => `${id}:prompt`, // an agent's prompt
  steps: id => `${id}:steps`, // an agent's earlier steps
  script: id => `${id}:script`, // a workflow's script
  // One agent of a workflow, as "Background work" lists it once it was opened from the
  // run's row: by the run's task and the agent's own id (workflow.js makes its entry).
  flowAgent: flowAgentId,
  stepsBack: id => `${id}:steps:back`, // and how far back "Background work" shows them
};

const lines = (name, text, more = null, open = []) => ({
  name,
  text: String(text ?? ''),
  md: false,
  open,
  more,
});
const prose = (name, text, open = []) => ({
  name,
  text: String(text ?? ''),
  md: true,
  open,
  more: null,
});
const fold = (id, after, window = CAPS.window) => ({
  id: ids.all(id),
  after,
  page: CAPS.page,
  window,
});

// How the parts of an answer page, when it has more of them than show at once (each
// part counts as a line of a block does), or null. Two pages are drawn at once: paged on
// as it is written (transcript.js `tailOpen`), an answer keeps a page of parts over the
// newest when the ones before fold away.
export const partsFold = (key, row, count) =>
  count > CAPS.parts
    ? {
        id: ids.all(ids.parts(key, row)),
        after: CAPS.parts,
        page: CAPS.partsPage,
        window: 2 * CAPS.partsPage,
      }
    : null;

// How a list of items pages, as a block pages its lines: { after, page, cost, word }.
// `word`: what its paging lines call an item. One page shows at once past the ones that
// show folded: paged further, the first ones fold away (`shownRange`), so every item is
// reached and no drawing holds more than a page of them.
export const LISTS = {
  links: { after: CAPS.links, page: CAPS.linksPage, cost: CAPS.link, word: 'result' },
  findings: { after: CAPS.findings, page: CAPS.findingsPage, cost: CAPS.finding, word: 'finding' },
  todos: { after: CAPS.todos, page: CAPS.todosPage, cost: CAPS.todo, word: 'to-do' },
  pictures: { after: CAPS.pictures, page: CAPS.picturesPage, cost: CAPS.picture, word: 'picture' },
};
// …and for a find, which reads such a list as a text of `per` lines an item: the lines
// that show with so many pages open; null for a list of `count` items that shows whole
// (it is drawn with no paging: transcript.js `pagedList`).
const listFold = (id, how, count, per = 1) =>
  count > how.after
    ? { id: ids.all(id), after: how.after * per, page: how.page * per, window: how.page * per }
    : null;

// How many pages of a block are open, from what the pane keeps under the block's "show
// more": none while it is folded, one for a plain "open" (a scripted command), else the
// number of times more was asked for.
export const pagesOpen = kept =>
  kept === true ? 1 : typeof kept === 'number' && kept > 0 ? Math.floor(kept) : 0;

// How far down a block's lines show with that many pages open.
export const linesShown = (more, pages) =>
  pages > 0 ? more.after + pages * more.page : more.after;

// How many pages of a block are drawn at once.
const pagesKept = more =>
  Number.isFinite(more.window) ? Math.max(1, Math.floor(more.window / more.page)) : Infinity;

// The lines of a block that show with that many pages open: { start, end }, from line
// `start` up to but not `end`. The first lines fold away once more pages are open than
// are drawn at once.
export function shownRange(more, pages) {
  const kept = pagesKept(more);
  return {
    start: pages > kept ? more.after + (pages - kept) * more.page : 0,
    end: linesShown(more, pages),
  };
}

// How many pages have to be open for the line `line` (from 0) to show.
export const pagesFor = (more, line) =>
  line < more.after
    ? 0
    : more.page === Infinity
      ? 1
      : Math.ceil((line + 1 - more.after) / more.page);

// And how many at most: with more than that, the line has folded away above.
export const pagesUpTo = (more, line) => Math.max(pagesFor(more, line), 1) + pagesKept(more) - 1;

// Whether the lines of a text stand in columns (what `docker ps` prints, a table drawn
// with bars): most of them begin a field at the same two places or more, after a gap of
// two spaces or at a bar. Such lines are kept whole and scroll sideways (wrapped, their
// columns are lost); any other text wraps at the edge. Told by its first 200 lines.
const GAP = /(?<=\S) {2,}(?=\S)|[|│┃]/g;
export function inColumns(text) {
  const places = new Map();
  let lines = 0;
  let from = 0;
  for (let n = 0; n < 200 && from <= text.length; n += 1) {
    const end = text.indexOf('\n', from);
    const line = end < 0 ? text.slice(from) : text.slice(from, end);
    from = end < 0 ? text.length + 1 : end + 1;
    if (!line.trim()) continue;
    lines += 1;
    for (const gap of line.matchAll(GAP)) {
      // Where the field after the gap begins; a bar, where it stands.
      const at = gap.index + (gap[0].length > 1 ? gap[0].length : 0);
      places.set(at, (places.get(at) ?? 0) + 1);
    }
  }
  if (lines < 3) return false;
  let shared = 0;
  for (const count of places.values()) if (count * 5 >= lines * 3) shared += 1;
  return shared >= 2;
}

// -- the parts of a tool call's body -----------------------------------------------------------

// Plain lines in the code font, folded after `cap` lines.
const pre = (name, id, text, { tone = 'muted', cap = CAPS.output } = {}) => ({
  type: 'pre',
  name,
  id,
  text,
  tone,
  cap,
  texts: () => [lines(name, text, fold(id, cap, CAPS.windowPlain))],
});

// Markdown in a box: "quiet" for what a tool answered, "plan" for a plan to approve.
const box = (name, id, text, look = 'quiet') => ({
  type: 'box',
  id,
  text,
  look,
  texts: () => [prose(name, text)],
});

// The steps of an agent that show: the last ones, or all once "earlier steps" is open.
export function shownSteps(every, all) {
  return all || every.length <= CAPS.steps ? every : every.slice(-CAPS.steps);
}

// The steps of an agent that "Background work" shows: the last ones, and a page of the
// ones before for each time they were asked for (`pages`), never more than two pages at
// once: paged further back, the newest fold away. { from, to }: the steps from `from` up
// to but not `to`; `pages`: how many pages back that is, at most as many as there are.
const STEPS_BACK = { after: CAPS.steps, page: CAPS.steps, window: CAPS.steps };
export function stepsBack(count, asked) {
  const pages = Math.min(pagesOpen(asked), pagesFor(STEPS_BACK, count - 1));
  const { start, end } = shownRange(STEPS_BACK, pages);
  return { pages, from: Math.max(0, count - end), to: Math.max(0, count - start) };
}

// Whether an agent's last words, already among its rows, are its report.
function saidLast(kids, report) {
  for (let i = kids.length - 1; i >= 0; i -= 1)
    if (kids[i].kind === 'text')
      return String(kids[i].text ?? '').trim() === String(report).trim();
  return false;
}

// A review's finding as the row shows it. Read while still being typed: every field may be
// missing or half there.
function findingOf(raw) {
  const f = {};
  for (const [key, value] of Object.entries(raw ?? {}))
    f[key] = typeof value === 'object' ? '' : String(value ?? '');
  const state = f.outcome || f.verdict || '';
  return {
    file: f.file ?? '',
    line: f.line ?? '',
    where: `${f.file ?? ''}${f.line ? `:${f.line}` : ''}`,
    short: f.short_summary ?? '',
    summary: f.summary ?? '',
    state,
    label: [f.category, state.toLowerCase().replace(/_/g, ' ')]
      .filter(Boolean)
      .join(' · '),
    risk: f.failure_scenario ? `Goes wrong when: ${f.failure_scenario}` : '',
  };
}

// What unfolding a tool call shows: { parts, stacked }. `d` is what tools.js says of the
// call, `id` its name (`ids.tool`). `stacked`: the body is a column of parts, even of one.
// `depth`: how deep inside agents the call is; `allSteps`: an agent's earlier steps are
// open. Each part: { type, … , texts() }.
export function bodyParts(row, d, id, { depth = 0, allSteps = false } = {}) {
  const err = row.state === 'error' ? errorText(row) : '';
  const failed = () => [pre('error', `${id}-err`, err, { tone: 'bad' })];
  const one = parts => ({ parts, stacked: false });
  const column = parts => ({ parts, stacked: true });
  switch (d.body) {
    case 'output': {
      const parts = [];
      if (d.command && (d.command.includes('\n') || d.command.length > 90))
        parts.push(
          pre('command', `${id}-cmd`, `$ ${d.command}`, {
            tone: 'foreground',
            cap: CAPS.command,
          })
        );
      const out = err || d.output;
      if (out && out.trim())
        parts.push(
          pre(err ? 'error' : 'output', `${id}-out`, out, {
            tone: err ? 'bad' : 'muted',
          })
        );
      else if (row.result && !d.background)
        parts.push({ type: 'note', text: '(no output)' });
      if (d.background && d.taskId)
        parts.push({
          type: 'background',
          id: `${id}-bg-out`,
          taskId: d.taskId,
          running: d.running,
        });
      return column(parts);
    }
    case 'diff':
      if (err) return one(failed());
      return one([
        {
          type: 'diff',
          id,
          // (The words of its lines, and no line made: tools.js `diffOf`.)
          texts: () => [lines('diff', diffOf(row).text(), fold(id, CAPS.diff))],
        },
      ]);
    case 'code':
      if (err) return one(failed());
      if (!d.code) return one([]);
      return one([
        {
          type: 'code',
          id,
          code: d.code,
          path: d.path,
          startLine: d.startLine ?? 1,
          endLine: d.endLine ?? null,
          texts: () => [lines('code', d.code, fold(id, CAPS.code))],
        },
      ]);
    case 'workflow': {
      // A run from its start to its end: the phases with their agents; once it ended,
      // how it ended and what it returned; its script, folded. Each a part where there
      // is something of it.
      const groups = workflowGroups(d);
      const parts = [];
      if (groups.length)
        parts.push({
          type: 'workflow',
          id,
          groups,
          // (What a click on an agent's line opens it by: the run's task and its own id.)
          task: d.taskId && d.runId ? d.taskId : '',
          // (What the row draws, line by line: found as it shows.)
          texts: () => [
            lines(
              'workflow',
              groups
                .flatMap(g => [
                  g.title,
                  g.says,
                  ...g.agents.flatMap(a => [
                    a.label,
                    a.right,
                    a.facts,
                    a.what,
                    a.result,
                  ]),
                  g.more,
                ])
                .filter(Boolean)
                .join('\n')
            ),
          ],
        });
      if (err) parts.push(...failed());
      const outcome = workflowOutcome(d);
      const result = d.running ? null : workflowResult(d.report);
      if (!d.running && (outcome.counts || outcome.error || outcome.failures || result)) {
        parts.push({
          type: 'outcome',
          id: `${id}-end`,
          ...outcome,
          texts: () => [
            lines('result', ['Result', outcome.counts, outcome.error].filter(Boolean).join('\n')),
          ],
        });
        if (outcome.failures)
          parts.push(pre('failures', `${id}-failures`, outcome.failures, { tone: 'bad' }));
        if (result)
          parts.push(
            result.md
              ? box('result', `${id}-result`, result.text)
              : pre('result', `${id}-result`, result.text)
          );
      }
      if (d.script || d.args) {
        const code = `${id}-script`;
        parts.push({
          type: 'script',
          id: ids.script(id),
          code: d.script ?? '',
          codeId: code,
          path: 'workflow.js',
          size: d.script ? plural(d.script.split('\n').length, 'line') : '',
          args: d.args ?? '',
          argsId: `${id}-args`,
          texts: () => [
            lines('script', d.script ?? '', fold(code, CAPS.code), [ids.script(id)]),
            lines('args', d.args ?? '', fold(`${id}-args`, CAPS.input, CAPS.windowPlain), [
              ids.script(id),
            ]),
          ],
        });
      }
      return column(parts);
    }
    case 'list':
      if (err) return one(failed());
      if (!d.list?.length) return one([]);
      return one([
        pre(
          'list',
          `${id}-list`,
          d.list.map(asText).join('\n')
        ),
      ]);
    case 'links': {
      // Search results, two lines each for a find (what it is called, where it is), and
      // under them what the search itself answered.
      const links = d.links ?? [];
      const said = d.text && d.text.trim() ? d.text : '';
      return one([
        {
          type: 'links',
          id,
          links,
          count: links.length,
          said,
          saidId: `${id}-said`,
          texts: () => [
            lines(
              'links',
              links
                .map(link => `${joined(link.title)}\n${joined(link.url)}`)
                .join('\n'),
              listFold(id, LISTS.links, links.length, 2)
            ),
            prose('answer', said),
          ],
        },
      ]);
    }
    case 'findings': {
      const findings = (d.findings ?? []).map(findingOf);
      const said = some =>
        lines(
          'findings',
          some
            .flatMap(f => [f.where, f.short || f.summary, f.label, f.short && f.summary ? f.summary : '', f.risk])
            .filter(Boolean)
            .map(joined)
            .join('\n')
        );
      // More of them than show at once page (transcript.js `pagedList`): a finding has
      // as many lines as it has words, so each is a text of its own, and `within` says
      // which page it is on (its place among them, as a part's in a long answer).
      const paged = listFold(id, LISTS.findings, findings.length);
      return one([
        {
          type: 'findings',
          id,
          findings,
          texts: () =>
            paged ? findings.map((f, at) => ({ ...said([f]), within: { more: paged, at } })) : [said(findings)],
        },
      ]);
    }
    case 'none':
      return one(err ? failed() : []);
    case 'todos': {
      const todos = d.todos ?? [];
      return one([
        {
          type: 'todos',
          id,
          todos,
          // (What the list's paging lines call an item: a TaskList's are tasks.)
          word: row.name === 'TodoWrite' ? LISTS.todos.word : 'task',
          // (A line each, paged as the row pages them: transcript.js `pagedList`.)
          texts: () => [
            lines('todos', todos.map(todoText).map(joined).join('\n'), listFold(id, LISTS.todos, todos.length)),
          ],
        },
      ]);
    }
    case 'question': {
      // (Its words as text, whatever the call holds in their place: tools.js `asText`.)
      const questions = (d.questions ?? []).map(q => ({
        question: asText(q.question),
        answer: answerTo(d.answers, q.question),
      }));
      return one([
        {
          type: 'question',
          id,
          questions,
          // (A call cut short has no result either, and nobody is asked any more.)
          answered: Boolean(row.result) || row.state === 'interrupted',
          texts: () => [
            lines(
              'question',
              questions
                .map(q => `${joined(q.question)}\n${joined(q.answer)}`)
                .join('\n')
            ),
          ],
        },
      ]);
    }
    case 'plan':
      return one(d.plan ? [box('plan', `${id}-plan`, d.plan, 'plan')] : []);
    case 'agent': {
      // What the agent did is its own rows, each drawn and searched as a row.
      const every = row.children ?? [];
      const parts = [];
      if (d.prompt)
        parts.push({
          type: 'prompt',
          id: ids.prompt(id),
          text: d.prompt,
          texts: () => [prose('prompt', d.prompt, [ids.prompt(id)])],
        });
      if (every.length)
        parts.push({ type: 'steps', id: ids.steps(id), rows: every });
      if (err) parts.push(...failed());
      if (
        d.report &&
        row.state === 'done' &&
        depth === 0 &&
        !saidLast(shownSteps(every, allSteps), d.report)
      )
        parts.push(box('report', `${id}-report`, d.report));
      return column(parts);
    }
    case 'images': {
      const images = resultImages(row.result);
      if (!images.length) return one(err ? failed() : []);
      return one([{ type: 'images', images }]);
    }
    case 'text': {
      // What the description made of the answer, where it made anything, be it nothing: a
      // search that found no link and said no word unfolded to the words Claude Code
      // wrote for the model ("REMINDER: You MUST include the sources…").
      const said = err || (d.text ?? resultText(row.result));
      if (!said || !said.trim()) return one([]);
      return one(err ? failed() : [box('output', `${id}-text`, said)]);
    }
    default: {
      const input = asJson(row.input ?? {}, 2);
      const said = err || resultText(row.result);
      const parts = [];
      if (input !== '{}')
        parts.push(pre('input', `${id}-in`, input, { cap: CAPS.input }));
      if (said && said.trim())
        parts.push(
          pre(err ? 'error' : 'output', `${id}-out`, said, {
            tone: err ? 'bad' : 'muted',
          })
        );
      return column(parts);
    }
  }
}

// What a tool call's row says under its line, whether it is unfolded or not: the person's
// words when they refused it, else who refused it.
export function headNotes(row) {
  const denied = row.state === 'denied';
  return {
    said: denied && row.feedback ? `You said: ${row.feedback}` : '',
    refused: denied && !row.feedback ? deniedReason(row) : '',
  };
}

// -- the other rows ----------------------------------------------------------------------------

// A message of the person: a long one (a pasted log, say) shows its head until opened.
export function userLines(row, whole) {
  const every = String(row.text ?? '').split('\n');
  const long = every.length > CAPS.userLong;
  return {
    every,
    long,
    lines: long && !whole ? every.slice(0, CAPS.userHead) : every,
  };
}

export const textShows = row => Boolean(row.text?.trim());
export const thinkingShows = row =>
  Boolean(row.text || row.streaming || row.redacted);

// An answer cut into what is drawn differently (markdown.js), each part with its name.
export function textParts(row, key) {
  return segments(row.text).map((part, index) => ({
    ...part,
    id: ids.md(key, row, index),
  }));
}

// What the line that ends a turn shows: "failure" (why it failed), "footer" (how long it
// took, what it cost), or nothing: a slash command's turn, the echo of an error the
// conversation already shows as a row, an interrupted turn, one with nothing to say.
export function turnShows(row) {
  if (row.local || row.echo) return null;
  if (row.failed) return 'failure';
  if (row.interrupted) return null;
  return row.ms || row.cost ? 'footer' : null;
}

export function failureTitle(row) {
  switch (row.subtype) {
    case 'error_max_turns':
      return 'Stopped: reached the turn limit';
    case 'error_max_budget_usd':
      return 'Stopped: reached the budget';
    case 'error_during_execution':
      return 'The turn failed';
    case 'error_max_structured_output_retries':
      return 'Stopped: could not produce the required output';
    default:
      return 'The turn failed';
  }
}

// The words under a failed turn's title, when they say more than its kind.
export const failureWords = row =>
  row.error && row.error !== row.subtype ? String(row.error) : '';

// A note whose text nobody here wrote is plain lines, never markup: a plugin's, a hook's,
// what a watch saw, a peer's message, a task's sentence (it holds an agent's
// description). As
// markup such a row read "# The pane was updated", a link, "type `/mode bypass`", under
// the row's own sign.
// (Said the other way round since pass 23: markup only for the notes whose words are
// Claude Code's own, Claude's, or the daemon's. Named one by one the plain kinds left
// out a hook's name and output, a failed plugin install, a note with no plugin named.)
// (What a command PRINTED is among them; what it said as its error is not, and has a
// kind of its own, `command_error`: store.js.)
const MARKED = new Set(['command_output', 'away', 'tool_summary', 'scheduled', 'bridge']);
export const plainNotice = row => Boolean(row.plugin) || !MARKED.has(row.subtype);
// Such a note's lines, the first of them.
// (Cut after so many, and the cut is said: what a watch saw and a peer's message were
// whole before they were plain lines.)
// (Asked at every frame that draws the row: the first lines are cut out of the text,
// the rest are counted where they end and never made. The whole text was split: a note
// of 100,000 lines was 6 to 7 ms a frame.)
export const noticeLines = row => {
  const text = String(row.text);
  const lines = [];
  let from = 0;
  while (lines.length < CAPS.notice) {
    const end = text.indexOf('\n', from);
    if (end < 0) return [...lines, text.slice(from)];
    lines.push(text.slice(from, end));
    from = end + 1;
  }
  let more = 1;
  for (let at = text.indexOf('\n', from); at >= 0; at = text.indexOf('\n', at + 1)) more += 1;
  return [...lines, `… ${notShown(more, 'more line')}`];
};

// What a `!` command printed.
export const bashOutput = row =>
  [row.stdout, row.stderr]
    .map(x => stripAnsi(x ?? ''))
    .filter(x => x.trim())
    .join('\n');

// What a fenced block of a text figure shows: its lines without the {tone:…} marks.
const figureText = text => text.replace(/\{[a-z]+:([^{}]*)\}/g, '$1');

// The words on a diagram that is drawn as a picture, one a line (mod/mermaid.js draws
// them from the same fields); null for one that shows as its source: it cannot be laid
// out, or is large.
const WORDS = new Set([
  'title',
  'lines',
  'rows',
  'label',
  'word',
  'text',
  'name',
  'xLabel',
  'yLabel',
]);
function diagramWords(source) {
  // (A large one shows as its source too, until it is asked for, and a long one is not
  // even laid out: mermaid.js.)
  if (sourceSize(source).large) return null;
  const d = diagram(source) ?? scene(source);
  if (!d || !sound(d) || diagramCost(d) > CAPS.diagram) return null;
  const words = [];
  const walk = (value, key) => {
    if (typeof value === 'string') {
      if (WORDS.has(key) && value.trim()) words.push(value);
    } else if (Array.isArray(value)) value.forEach(item => walk(item, key));
    else if (value && typeof value === 'object')
      for (const [k, item] of Object.entries(value)) walk(item, k);
  };
  walk(d, '');
  return words;
}

// -- what can be read in a row -----------------------------------------------------------------

// Everything a find can stop at in one row: { texts, nested }. `nested`: the rows inside
// it (an agent's steps), { rows, open, steps, last }: they show once `open` is unfolded,
// and all but the `last` ones only once `steps` is open too. `footer`: what the pane
// writes under a turn that ended well (its words are made where the numbers are
// formatted, mod/transcript.js `turnFooter`); without it no footer is read.
export function rowTexts(
  row,
  { key = '', cwd = null, home = null, depth = 0, footer = null } = {}
) {
  const only = texts => ({ texts, nested: null });
  switch (row.kind) {
    case 'user': {
      const { long } = userLines(row, true);
      return only([
        // A long message pages as what a command printed does (transcript.js `userPaged`).
        lines(
          'text',
          row.text,
          long ? fold(ids.userAll(key, row), CAPS.userHead, CAPS.windowPlain) : null
        ),
        lines(
          'file',
          (row.files ?? []).map(baseName).join('\n')
        ),
      ]);
    }
    case 'text': {
      if (!textShows(row)) return only([]);
      const parts = textParts(row, key);
      // An answer of very many parts shows a page of them: `within` says which page a
      // part is on (the part's place among them, as a line's in a block).
      const paged = partsFold(key, row, parts.length);
      const said = part => {
        if (part.type === 'md') return prose('text', part.raw);
        if (part.type === 'alert') return prose('text', part.text);
        if (part.type === 'figure')
          return lines('text', figureText(part.text), fold(part.id, CAPS.code));
        // A diagram is a picture: the words on it. (Its source, one click away, says
        // the same words.) While it is being written, and when it cannot be laid out,
        // it shows as the fenced block it is.
        const words =
          part.type === 'mermaid' && !(part.open && row.streaming)
            ? diagramWords(part.text)
            : null;
        if (words) return lines('diagram', words.join('\n'));
        return lines('block', part.text, fold(part.id, CAPS.code));
      };
      return only(
        paged ? parts.map((part, at) => ({ ...said(part), within: { more: paged, at } })) : parts.map(said)
      );
    }
    case 'thinking':
      if (!thinkingShows(row)) return only([]);
      return only([prose('thinking', row.text, [ids.thinking(key, row)])]);
    case 'tool': {
      const d = describe(row, cwd, home);
      const id = ids.tool(key, row);
      const { said, refused } = headNotes(row);
      const texts = [
        lines(
          'title',
          [d.title, d.detail, d.under, said, refused].filter(Boolean).join('\n')
        ),
      ];
      let nested = null;
      for (const part of bodyParts(row, d, id, { depth }).parts) {
        for (const text of part.texts?.() ?? [])
          texts.push({ ...text, open: [id, ...text.open] });
        if (part.type === 'steps')
          nested = {
            rows: part.rows,
            open: id,
            steps: part.id,
            last: CAPS.steps,
          };
      }
      return { texts, nested };
    }
    case 'notice':
      return only([
        plainNotice(row)
          ? lines('text', noticeLines(row).join('\n'))
          : prose('text', row.text),
      ]);
    case 'compact':
      return only([
        lines('text', 'Conversation compacted'),
        prose('summary', row.summary, [ids.row(key, row)]),
      ]);
    case 'bash':
      if (row.running) return only([]);
      return only([
        lines('output', bashOutput(row), fold(ids.row(key, row), CAPS.output, CAPS.windowPlain)),
      ]);
    case 'error':
      return only([
        lines('text', row.text),
        lines('help', errorHelp(row.code, row.text) ?? ''),
      ]);
    case 'turn':
      if (turnShows(row) === 'footer')
        return only(footer ? [lines('text', footer(row))] : []);
      if (turnShows(row) !== 'failure') return only([]);
      return only([
        lines('text', `${failureTitle(row)}\n${failureWords(row)}`),
      ]);
    default:
      return only([]);
  }
}
