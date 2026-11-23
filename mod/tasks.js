// A task of Claude Code's (a command or an agent in the background, a watch, a workflow)
// by the word its status is said in. Pure, and it reads no other file: the store, the
// rows and "Background work" all ask here, so that they say the same of one task.
//
// The words: `task_updated` has pending, running, paused, completed, failed and killed
// (ref/protocol/system.task_updated.txt); the store writes "stopped" for "killed", and
// the news of a task's end says "stopped" itself.

// Whether a task has not ended: nothing said yet, or a word for work that goes on or is
// about to. Any other word is an end, one nobody knows too: nothing runs for ever on it.
// "paused" is an end. In Claude Code 2.1.328 (byte offsets in its text) only a workflow
// gets the word, by the terminal's dialog, never from a host like this one; it comes as
// `task_updated {status: "paused", end_time}` with nothing after it (no news of an end,
// no last list); the run never goes on: a resume is a new Workflow call and a new task.
// Claude Code's own list has it settled: left out of the work that runs (@28090839),
// its time standing at `end_time`, its Stop refused ("Task … is not running (status:
// paused)"), and no list of the background names it (@25202559: only what is running
// or pending). So here: its row, its agents and "Background work" read as of a run that
// ended, by its own word (not "stopped", not "finished").
export const taskRuns = status => !status || status === 'running' || status === 'pending';

// Whether it ended by a pause: the end no news follows (store.js: the word itself is
// when it ended), named in no list of what runs.
export const taskPaused = status => status === 'paused';

// How a task's end is said, by the word of its status: the one table.
//   word  beside it, on its row and in "Background work"
//   did   in a sentence about it: 'Agent "x" was stopped'
// A word that is not here is said as it is (`endWord`: "paused", "killed" from a list
// read by hand, one no Claude Code has yet). In a sentence a task whose end has another
// word, or none, "finished": the news of an end says completed, failed or stopped.
const ENDS = {
  completed: { word: 'finished', did: 'finished' },
  failed: { word: 'failed', did: 'failed' },
  stopped: { word: 'stopped', did: 'was stopped' },
};
const endOf = status => (Object.hasOwn(ENDS, status ?? '') ? ENDS[status] : null);
export const endWord = status => endOf(status)?.word ?? status;
export const endDid = status => (endOf(status) ?? ENDS.completed).did;

// For how long a task was held while it ran, in ms (`total_paused_ms`). 2.1.328 writes
// it for one kind of task, an in-process teammate (an agent in the background whose
// permission asks waited: its status stays "running"), and takes it off that agent's
// time. So do the clocks here: a task's clock counts from `taskSince`.
const heldFor = task =>
  Number.isFinite(task?.total_paused_ms) && task.total_paused_ms > 0 ? task.total_paused_ms : 0;

// When a task's clock counts from: its start, later by the time it was held; null for
// one with no start.
export const taskSince = task =>
  Number.isFinite(task?.startedAt) && task.startedAt > 0 ? task.startedAt + heldFor(task) : null;

// How long a paused task took, in ms, or null where that is not known: from its start
// to the end Claude Code named (`end_time`), else to the word of the pause, less the
// time it was held.
export function taskTook(task) {
  const end = task?.end_time ?? task?.endedAt;
  const since = taskSince(task);
  const took = Number.isFinite(end) && since !== null ? end - since : 0;
  return took > 0 ? took : null;
}

