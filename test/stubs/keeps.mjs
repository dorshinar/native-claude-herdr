// What the app keeps for a mod, as a probe mod found the real app (0.1.16) to keep it
// (LOG.md), for tests of mod/kept.js and of the panes over it. Import a register module
// first. Three things:
//
// - Files under the app's own folder (`fs/promises`, `readTextFile`, `writeTextFile` of
//   the stand-ins look here while a test has such an app: `globalThis.__disk`). Every
//   call takes a turn of the loop. `fs.writeFile` writes in place and needs its folder:
//   two writes of one file at once leave a mix of both (`mixed` counts them).
//   `writeTextFile` puts the whole file in place, makes the folders on the way, and
//   only while the file holds what the writer expects (null: no file); it and
//   `readTextFile` take a megabyte and no more.
// - The mod's own storage (`localStorage`): one file per text of the props (store.json
//   without props), and each copy of the mod has its own view of it, as the file was
//   when the copy was made; a write is the whole file from that view. A pane the app
//   brings back at its start has its props' keys sorted: another text, another file.
//   A key that is not there reads as undefined.
// - Shared state: one for all copies, there again after a restart (`globalThis.__shared`).
//
// const app = appKeeps();
// const a = app.copy();            a copy of the mod without props, as `tab.new` makes it
// a.run(() => v.init({}, cx));     what runs in that copy's turn has its storage
// await app.settled();             what the mod reads and writes has come to its end
// app.restart();                   the app ends and starts: every copy is gone
// app.end();
const { keptAnew, settled } = await import('../../mod/kept.js');
const { appHome } = await import('herdr');
// Until a test asks for such an app nothing is kept under a key: no pane of a test finds
// what a pane before it left.
keptAnew(false);

const MIB = 1024 * 1024;
const big = text => Buffer.byteLength(String(text)) > MIB;
const turn = () => new Promise(resolve => setImmediate(resolve));
const above = path => path.slice(0, path.lastIndexOf('/'));
const CHANGED =
  '`herdr.writeTextFile`: The file changed outside Herdr. Reload before saving; your draft is still here.';

class Disk {
  constructor(root) {
    this.root = root;
    this.files = new Map(); // path → text
    this.folders = new Set([root]);
    this.busy = new Map(); // path → writes in place on their way
    this.mixed = 0;
    this.calls = []; // [name, path], in order
    this.lost = new Set(); // calls by these names never come back (their pane closed)
  }

  covers(path) {
    return String(path).startsWith(`${this.root}/`);
  }

  async call(name, path) {
    this.calls.push([name, path.slice(this.root.length + 1)]);
    if (this.lost.has(name)) await new Promise(() => {});
    await turn();
  }

  makeFolders(path) {
    for (let at = path; at.length > this.root.length; at = above(at))
      this.folders.add(at);
  }

  async readText(path) {
    await this.call('readTextFile', path);
    const text = this.files.get(path);
    if (text === undefined) return null;
    if (big(text))
      throw new Error('`herdr.readTextFile`: Text file exceeds 1 MiB');
    return text;
  }

  async writeText(path, text, expected) {
    await this.call('writeTextFile', path);
    const now = this.files.get(path) ?? null;
    if (big(text) || (now !== null && big(now)))
      throw new Error('`herdr.writeTextFile`: Text file exceeds 1 MiB');
    if (now !== expected) throw new Error(CHANGED);
    this.makeFolders(above(path));
    this.files.set(path, String(text));
    return null;
  }

  async readFile(path) {
    await this.call('readFile', path);
    if (!this.files.has(path))
      throw new Error(
        `cannot read \`${path}\`: No such file or directory (os error 2)`
      );
    return this.files.get(path);
  }

  async writeFile(path, text) {
    if (!this.folders.has(above(path))) {
      await this.call('writeFile', path);
      throw new Error(
        `cannot write \`${path}\`: No such file or directory (os error 2)`
      );
    }
    const others = this.busy.get(path) ?? 0;
    this.busy.set(path, others + 1);
    this.files.set(path, others ? `${this.files.get(path)}` : '');
    await this.call('writeFile', path);
    this.busy.set(path, this.busy.get(path) - 1);
    if (others || this.busy.get(path)) {
      this.mixed += 1;
      this.files.set(path, `${String(text).slice(0, 6)}…a mix of two writes`);
    } else this.files.set(path, String(text));
  }

  async unlink(path) {
    await this.call('unlink', path);
    if (!this.files.delete(path))
      throw new Error(
        `cannot remove \`${path}\`: No such file or directory (os error 2)`
      );
  }

  async mkdir(path, { recursive = false } = {}) {
    await this.call('mkdir', path);
    if (recursive) this.makeFolders(path);
    else if (this.folders.has(above(path))) this.folders.add(path);
    else
      throw new Error(
        `cannot make \`${path}\`: No such file or directory (os error 2)`
      );
  }

  async readdir(path) {
    await this.call('readdir', path);
    if (!this.folders.has(path))
      throw new Error(
        `cannot list \`${path}\`: No such file or directory (os error 2)`
      );
    const under = name =>
      name.startsWith(`${path}/`)
        ? name.slice(path.length + 1).split('/')[0]
        : null;
    return [
      ...new Set(
        [...this.files.keys(), ...this.folders].map(under).filter(Boolean)
      ),
    ];
  }

  async rmdir(path) {
    await this.call('rmdir', path);
    this.folders.delete(path);
  }

  async exists(path) {
    await this.call('exists', path);
    return this.files.has(path) || this.folders.has(path);
  }
}

const hash = text => {
  let h = 0x811c9dc5;
  for (const c of text) h = Math.imul(h ^ c.codePointAt(0), 0x01000193) >>> 0;
  return h.toString(16).padStart(8, '0');
};
const sorted = value =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(
        Object.keys(value)
          .sort()
          .map(key => [key, sorted(value[key])])
      )
    : value;

export function appKeeps({ mod = 'my-claude' } = {}) {
  const root = appHome();
  const disk = new Disk(root);
  const before = { storage: globalThis.localStorage, disk: globalThis.__disk };
  const app = {
    disk,
    root,
    // The mod's files of its own, by their name under data/<mod>/kept/.
    file: name => disk.files.get(`${root}/data/${mod}/kept/${name}`),
    names: () =>
      [...disk.files.keys()]
        .filter(path => path.startsWith(`${root}/data/${mod}/kept/`))
        .map(path => path.slice(path.lastIndexOf('/') + 1))
        .sort(),
    // The file of the mod's own storage for these props, and what it holds.
    storePath: (props = null) =>
      `${root}/data/${mod}/${props === null ? 'store' : `store-${hash(JSON.stringify(props))}`}.json`,
    store: (props = null) =>
      JSON.parse(disk.files.get(app.storePath(props)) ?? '{}'),
    storeWrites: 0,
    // A copy of the mod, as the app makes one for a pane: `tab.new` gives the props as
    // they were written; a pane brought back at the app's start has their keys sorted.
    copy(props = null, { restored = false } = {}) {
      const given = restored ? sorted(props) : props;
      const path = app.storePath(given);
      const view = new Map(Object.entries(app.store(given)));
      const write = () => {
        app.storeWrites += 1;
        disk.makeFolders(above(path));
        disk.files.set(path, JSON.stringify(Object.fromEntries(view), null, 2));
      };
      const storage = {
        get length() {
          return view.size;
        },
        // (A key that is not there reads as undefined, not null as in a browser: seen.)
        key: i => [...view.keys()][i],
        getItem: key => view.get(key),
        setItem(key, value) {
          view.set(key, String(value));
          write();
        },
        removeItem(key) {
          if (view.delete(key)) write();
        },
        clear() {
          view.clear();
          write();
        },
        flush: async () => {},
      };
      const copy = {
        props: given,
        storage,
        // What `f` does at once runs as this copy: the storage is this copy's view.
        // (What it leaves to a later turn finds the storage of whoever runs then.)
        run(f) {
          const was = app.running;
          app.running = copy;
          try {
            return f();
          } finally {
            app.running = was;
          }
        },
      };
      app.running ??= copy;
      return copy;
    },
    running: null, // the copy whose turn it is
    settled,
    // The app ends and starts again: every copy is gone, and with them their views and
    // what the mod's code held; the files and the shared state are as they were saved.
    restart() {
      app.running = null;
      keptAnew(true);
    },
    end() {
      keptAnew(false);
      globalThis.localStorage = before.storage;
      globalThis.__disk = before.disk;
    },
  };
  const now =
    name =>
    (...call) => {
      app.running ??= app.copy();
      return app.running.storage[name](...call);
    };
  globalThis.localStorage = {
    get length() {
      return (app.running ??= app.copy()).storage.length;
    },
    key: now('key'),
    getItem: now('getItem'),
    setItem: now('setItem'),
    removeItem: now('removeItem'),
    clear: now('clear'),
    flush: now('flush'),
  };
  globalThis.__disk = disk;
  keptAnew(true);
  return app;
}
