// Which files Claude Code would read into a message, as its program does it (2.1.328, the
// function found in its binary and held against a live session: "> … @/tmp/…/secret.txt"
// and "…。@/tmp/…" came back with the file's words and no tool call; "`@/tmp/…`",
// "(@/tmp/…)", "@@/tmp/…", "\@/tmp/…" and a zero-width space after the "@" did not). An
// "@" names a file where a word begins: after a blank, or after one of four marks.
export const MARKS = '\u3002\u3001\uFF1F\uFF01';
// The file a name found so is read as (the function after the scan in the same binary,
// and seen live in a session's own file: "@note#2.txt" attached the file `note`, with
// "#L3-5" a range of its lines; `@"sp "` attached the file `sp`): up to a "#", and
// without the blanks at its ends.
export function fileOf(name) {
  const found = name.match(/^([^#]+)(?:#L(\d+)(?:-(\d+))?)?(?:#[^#]*)?$/);
  return (found ? found[1] : name).trim();
}
export function attached(message) {
  const out = [];
  for (const m of message.matchAll(
    new RegExp(`(^|[\\s${MARKS}])@"([^"]+)"`, 'g')
  ))
    out.push(m[2]);
  const wordy = (word, i) => /[0-9A-Za-z_]/.test(word[i] ?? '');
  for (const [word] of message.matchAll(/[^\s]+/g)) {
    let at = word.indexOf('@');
    while (at > 0 && !MARKS.includes(word[at - 1]))
      at = word.indexOf('@', at + 1);
    if (at === -1) continue;
    let end = word.length;
    while (end >= at + 2 && wordy(word, end - 1) === wordy(word, end)) end -= 1;
    if (end >= at + 2 && word[at + 1] !== '"')
      out.push(word.slice(at + 1, end));
  }
  return out;
}
// The agents a message names to Claude Code (the scan beside the one for files in the
// same binary, 2.1.328): `@"name (agent)"` and `@agent-name`, each where a name may begin
// (after a blank or one of the four marks). It reads the message whole, not word by
// word: an "@agent-" after a mark is found inside a word and between quotation marks,
// where the scan for files reads one name ("@notes！@agent-x": the file, and the agent).
export function agents(message) {
  const out = [];
  const begins = `(^|[\\s${MARKS}])`;
  for (const m of message.matchAll(new RegExp(`${begins}@"([\\w:.@-]+) \\(agent\\)"`, 'g')))
    out.push(m[2]);
  for (const m of message.matchAll(new RegExp(`${begins}@(agent-[\\w:.@-]+)`, 'g')))
    out.push(m[2]);
  return out;
}
// The resources of MCP servers a message names to Claude Code ("@server:uri"; the same
// scan as the one for files, word by word, for a word with a ":" after the first
// character of its name), those whose server's name is one a server can have.
export function resources(message) {
  const out = [];
  const wordy = (word, i) => /[0-9A-Za-z_]/.test(word[i] ?? '');
  for (const [word] of message.matchAll(/[^\s]+/g)) {
    let at = word.indexOf('@');
    while (at > 0 && !MARKS.includes(word[at - 1]))
      at = word.indexOf('@', at + 1);
    if (at === -1) continue;
    const colon = word.indexOf(':', at + 2);
    if (colon === -1) continue;
    let end = word.length;
    while (end >= colon + 2 && wordy(word, end - 1) === wordy(word, end)) end -= 1;
    if (end >= colon + 2) out.push(word.slice(at + 1, end));
  }
  return out.filter(named => /^[A-Za-z0-9_.-]+$/.test(named.split(':')[0]));
}
