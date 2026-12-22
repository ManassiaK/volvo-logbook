// database.js: a pretend version of the browser's database (IndexedDB), so
// that js/db.js and everything built on it can be tested without a browser.
//
// It keeps its records in ordinary Maps and does only what js/db.js asks of a
// database. What it does copy faithfully is what the app relies on:
//   - a transaction saves all of its writes or none of them
//   - transactions wait for each other, so none sees another half done
//   - records are copied on the way in and out, never shared
//   - a closed database refuses to work until it is opened again
//
//   import { database } from './helpers/database.js';   puts it in place
//   database.wipe()              start again from nothing
//   database.use('phone')        switch to another device's database
//   database.records('fillups')  look straight at what is stored
//   database.failOn = (store, record) => ...   refuse a write (a full disk)
//   database.close()             close it behind the app's back, as iOS does

const devices = new Map(); // device name -> { version, stores: Map(name -> { keyPath, rows }) }
let device = 'this one';
let connection = null;

export const database = {
  failOn: null,
  blocked: false, // true: another tab holds an older copy open
  opened: 0,      // how many times it has been opened

  wipe() {
    devices.clear();
    device = 'this one';
    this.failOn = null;
    connection?.onclose?.(); // so that the app opens the new one
    connection = null;
  },
  use(name) {
    device = name;
    connection?.onclose?.();
    connection = null;
  },
  close() { if (connection) connection.closed = true; },
  records: (store) => [...here().stores.get(store).rows.values()].map(copy),
  /** Leaves an older database behind, as an earlier version of the app would have. */
  leaveOlder(version, stores) {
    devices.set(device, { version, stores: new Map(Object.entries(stores).map(([name, rows]) =>
      [name, { keyPath: keyPathOf(name), rows: new Map(rows.map((row) => [row[keyPathOf(name)], row])) }])) });
  },
};

const keyPathOf = (name) => (name === 'settings' ? 'key' : 'id');

function here() {
  if (!devices.has(device)) devices.set(device, { version: 0, stores: new Map() });
  return devices.get(device);
}

// A picture (a Blob) cannot be changed, so the copy may share it.
function copy(record) {
  if (!record || !('blob' in record)) return structuredClone(record);
  const { blob, ...rest } = record;
  return { ...structuredClone(rest), blob };
}

const soon = (work) => setImmediate(work);

globalThis.indexedDB = {
  open(name, version) {
    const request = {};
    soon(() => {
      database.opened += 1;
      const data = here();
      if (version < data.version) {
        request.error = new Error('The database has a higher version.');
        request.onerror?.();
        return;
      }
      if (database.blocked) request.onblocked?.();
      connection = new Connection(data);
      request.result = connection;
      if (version > data.version) {
        data.version = version;
        request.onupgradeneeded?.();
      }
      request.onsuccess?.();
    });
    return request;
  },
};

class Connection {
  constructor(data) {
    this.data = data;
    this.closed = false;
    this.queue = Promise.resolve();
    this.objectStoreNames = { contains: (name) => data.stores.has(name) };
  }
  createObjectStore(name, { keyPath }) { this.data.stores.set(name, { keyPath, rows: new Map() }); }
  transaction(names, mode) {
    if (this.closed) throw new Error('The database connection is closing.');
    return new Transaction(this, [names].flat(), mode);
  }
}

class Transaction {
  constructor(db, names, mode) {
    this.error = null;
    this.over = false;
    this.asked = []; // requests not answered yet
    this.working = new Map(); // store name -> its rows, as this transaction has left them
    this.names = names;
    this.mode = mode;
    this.db = db;
    // One at a time: wait for the transaction before this one to finish.
    db.queue = db.queue.then(() => new Promise((done) => { soon(() => this.run(done)); }));
  }

  rows(name) {
    if (!this.working.has(name)) this.working.set(name, new Map(this.db.data.stores.get(name).rows));
    return this.working.get(name);
  }

  objectStore(name) {
    if (!this.names.includes(name)) throw new Error(`The transaction does not cover ${name}.`);
    const { keyPath } = this.db.data.stores.get(name);
    const ask = (work) => {
      if (this.over) throw new Error('The transaction has finished.');
      const request = {};
      this.asked.push({ request, work });
      return request;
    };
    const write = (work) => {
      if (this.mode !== 'readwrite') throw new Error('The transaction is read-only.');
      return ask(work);
    };
    return {
      keyPath,
      get: (key) => ask(() => copy(this.rows(name).get(key))),
      getAll: () => ask(() => [...this.rows(name).values()].map(copy)),
      clear: () => write(() => { this.rows(name).clear(); }),
      put: (record) => {
        const stored = copy(record); // as it is now, whatever happens to it later
        if (stored[keyPath] == null) throw new Error(`A record for ${name} has no ${keyPath}.`);
        return write(() => {
          if (database.failOn?.(name, stored)) throw new Error('The disk is full.');
          this.rows(name).set(stored[keyPath], stored);
          return stored[keyPath];
        });
      },
    };
  }

  abort() {
    if (this.over) return;
    this.over = true;
    soon(() => this.onabort?.());
  }

  // Answers the requests in order. An answer may lead to another request, so
  // it carries on until there are none left, and only then saves.
  run(done) {
    while (this.asked.length > 0 && !this.over) {
      const { request, work } = this.asked.shift();
      try {
        request.result = work();
      } catch (err) {
        this.error = err;
        this.abort();
        break;
      }
      request.onsuccess?.();
    }
    if (!this.over) {
      this.over = true;
      for (const [name, rows] of this.working) this.db.data.stores.get(name).rows = rows;
      this.oncomplete?.();
    }
    done();
  }
}
