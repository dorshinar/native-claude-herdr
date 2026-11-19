// `fs/promises` as the app's runtime has it: node's own, and `exists`, which node's lacks.
import { access } from 'node:fs/promises';

export * from 'node:fs/promises';
export const exists = path => access(path).then(
  () => true,
  () => false
);
