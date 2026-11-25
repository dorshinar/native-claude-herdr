// What a run of the window's walks keeps (26T9), run by test/scroll26b-mem.test.mjs in a
// process of its own with --expose-gc: the heap in use after a few walks and after
// some more, each time after a collection. One line of JSON: { before, after } in MB.
//   node --expose-gc test/stubs/scroll26b-heap.mjs [warm=3] [more=12]
import { walks } from './scroll26-walk.mjs';

const said = Object.fromEntries(
  process.argv.slice(2).map(word => word.split('='))
);
const warm = Number(said.warm ?? 3);
const more = Number(said.more ?? 12);
const used = () => {
  globalThis.gc();
  return Math.round((process.memoryUsage().heapUsed / 1048576) * 10) / 10;
};
const first = await walks(1, warm);
const before = used();
const rest = await walks(1 + warm, more);
const after = used();
console.log(
  JSON.stringify({
    before,
    after,
    flagged: first.failures.length + rest.failures.length,
  })
);
process.exit(0);
