// `fs/promises` as the app's runtime has it (0.1.16): these seven, and no other. A call
// by a name the app lacks fails here as it does there (`fs.stat is not a function`).
import { access } from 'node:fs/promises';

export { mkdir, readFile, readdir, rmdir, unlink, writeFile } from 'node:fs/promises';
export const exists = path => access(path).then(
  () => true,
  () => false
);
