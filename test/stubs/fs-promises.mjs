// `fs/promises` as the app's runtime has it (0.1.16): these seven, and no other. A call
// by a name the app lacks fails here as it does there (`fs.stat is not a function`).
// (While a test has an app that keeps files, what is under the app's own folder is read
// and written there: keeps.mjs.)
import * as node from 'node:fs/promises';

const call =
  name =>
  (path, ...more) =>
    globalThis.__disk?.covers(path)
      ? globalThis.__disk[name](path, ...more)
      : node[name](path, ...more);
export const mkdir = call('mkdir'),
  readFile = call('readFile'),
  readdir = call('readdir'),
  rmdir = call('rmdir'),
  unlink = call('unlink'),
  writeFile = call('writeFile');
export const exists = path =>
  globalThis.__disk?.covers(path)
    ? globalThis.__disk.exists(path)
    : node.access(path).then(
        () => true,
        () => false
      );
