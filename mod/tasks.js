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

// How long a paused task took, in ms, or null where that is not known: from its start
// to the end Claude Code named (`end_time`), else to the word of the pause.
export function taskTook(task) {
  const end = task?.end_time ?? task?.endedAt;
  const took = Number.isFinite(end) && Number.isFinite(task.startedAt) ? end - task.startedAt : 0;
  return took > 0 ? took : null;
}
