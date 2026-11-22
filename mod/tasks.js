// A task of Claude Code's (a command or an agent in the background, a watch, a workflow)
// by the word its status is said in. Pure, and it reads no other file: the store, the
// rows and "Background work" all ask here, so that they say the same of one task.
//
// The words: `task_updated` has pending, running, paused, completed, failed and killed
// (ref/protocol/system.task_updated.txt); the store writes "stopped" for "killed", and
// the news of a task's end says "stopped" itself.

// Whether a task has not ended: nothing said yet, or a word for work that goes on or may.
// "paused" is one: a paused run is held, not over (Claude Code's own list keeps it, as
// "· paused"). It stays with what runs, with its Stop, and its agents stand as they
// stood. Any other word is an end, one nobody knows too: nothing runs for ever on it.
export const taskRuns = status =>
  !status || status === 'running' || status === 'pending' || status === 'paused';

// Whether it is held: not ended, and nothing of it works meanwhile. Its row says so in
// the place of "running", and no clock counts for it (one would count while nothing runs).
export const taskPaused = status => status === 'paused';
