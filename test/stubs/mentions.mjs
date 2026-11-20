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
