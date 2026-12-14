import { openDB } from 'idb';

const utf8 = new TextEncoder();
const decode = (bytes) => JSON.parse(new TextDecoder().decode(bytes));
const encode = (value) => utf8.encode(JSON.stringify(value));
const random = (n) => crypto.getRandomValues(new Uint8Array(n));
const magic = 'minicloud-v1';
const max = 50 * 1024 * 1024;

async function derive(password, salt) {
  const material = await crypto.subtle.importKey(
    'raw',
    utf8.encode(password),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 600000, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

async function seal(key, label, bytes) {
  const iv = random(12);
  const data = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: utf8.encode(label) },
    key,
    bytes,
  );
  return new Blob([iv, data]);
}

async function open(key, label, blob) {
  const iv = await blob.slice(0, 12).arrayBuffer();
  return crypto.subtle.decrypt(
    { name: 'AES-GCM', iv, additionalData: utf8.encode(label) },
    key,
    await blob.slice(12).arrayBuffer(),
  );
}

function database() {
  return openDB(magic, 1, {
    upgrade(db) {
      for (const name of ['config', 'items', 'bytes'])
        db.createObjectStore(name);
    },
  });
}

export async function exists() {
  const db = await database();
  try {
    return Boolean(await db.get('config', 'header'));
  } finally {
    db.close();
  }
}

/** @param {string} password @param {boolean} create @param {Blob | null} [backup] */
export async function unlock(password, create = false, backup = undefined) {
  const db = await database();
  try {
    let header = await db.get('config', 'header');
    if (!!header === create)
      throw new Error('Vault state changed. Refresh the page.');
    if (create && !backup && password.length < 12)
      throw new Error('Use at least 12 characters.');
    const salt =
      header?.salt ??
      (backup
        ? new Uint8Array(await backup.slice(0, 16).arrayBuffer())
        : random(16));
    const key = await derive(password, salt);
    if (create) {
      const records = backup ? await restore(key, backup) : [];
      header = { salt, check: await seal(key, magic, encode(magic)) };
      const tx = db.transaction(['config', 'items', 'bytes'], 'readwrite');
      await Promise.all([
        tx.objectStore('config').add(header, 'header'),
        ...records.flatMap((r) => [
          tx.objectStore('items').add(r.item, r.id),
          tx.objectStore('bytes').add(r.bytes, r.id),
        ]),
        tx.done,
      ]);
    } else {
      await open(key, magic, header.check);
    }
    return device(db, key, salt);
  } catch (error) {
    db.close();
    throw error;
  }
}

function device(db, key, salt) {
  return {
    local: true,
    close: () => db.close(),
    async list() {
      const tx = db.transaction('items');
      const [ids, items] = await Promise.all([
        tx.store.getAllKeys(),
        tx.store.getAll(),
      ]);
      return Promise.all(
        items.map(async (item, i) =>
          decode(await open(key, 'item:' + ids[i], item)),
        ),
      );
    },
    async add(file, folder, hash) {
      if (file.size > max) throw new Error('File exceeds 50 MiB.');
      const id = crypto.randomUUID();
      const meta = {
        id,
        name: file.name,
        type: file.type,
        size: file.size,
        folder,
        hash,
        uploadedAt: new Date().toISOString(),
        starred: false,
        trashed: false,
      };
      const item = await seal(key, 'item:' + id, encode(meta));
      const bytes = await seal(key, 'file:' + id, await file.arrayBuffer());
      const tx = db.transaction(['items', 'bytes'], 'readwrite');
      await Promise.all([
        tx.objectStore('items').add(item, id),
        tx.objectStore('bytes').add(bytes, id),
        tx.done,
      ]);
    },
    async update(meta) {
      const item = await seal(key, 'item:' + meta.id, encode(meta));
      const tx = db.transaction('items', 'readwrite');
      if (!(await tx.store.count(meta.id)))
        throw new Error('File no longer exists.');
      await tx.store.put(item, meta.id);
      await tx.done;
    },
    async remove({ id }) {
      const tx = db.transaction(['items', 'bytes'], 'readwrite');
      await Promise.all([
        tx.objectStore('items').delete(id),
        tx.objectStore('bytes').delete(id),
        tx.done,
      ]);
    },
    async read({ id, type }) {
      return new Blob(
        [await open(key, 'file:' + id, await db.get('bytes', id))],
        { type },
      );
    },
    async backup() {
      const tx = db.transaction(['items', 'bytes']);
      const store = tx.objectStore('items');
      const [ids, items, files] = await Promise.all([
        store.getAllKeys(),
        store.getAll(),
        tx.objectStore('bytes').getAll(),
      ]);
      const manifest = await seal(
        key,
        'index',
        encode(ids.map((id, i) => [id, items[i].size, files[i].size])),
      );
      const size = new DataView(new ArrayBuffer(4));
      size.setUint32(0, manifest.size);
      return new Blob(
        [salt, size, manifest, ...items.flatMap((item, i) => [item, files[i]])],
        { type: 'application/octet-stream' },
      );
    },
  };
}

async function restore(key, backup) {
  const length = new DataView(
    await backup.slice(16, 20).arrayBuffer(),
  ).getUint32(0);
  if (length > 16 * 1024 * 1024) throw new Error('Invalid backup.');
  let pos = 20 + length;
  const rows = decode(await open(key, 'index', backup.slice(20, pos)));
  const records = [];
  for (const [id, a, b] of rows) {
    if (a > 65536 || b > max + 28 || pos + a + b > backup.size)
      throw new Error('Invalid record.');
    const item = backup.slice(pos, pos + a);
    const bytes = backup.slice(pos + a, pos + a + b);
    const meta = decode(await open(key, 'item:' + id, item));
    if (meta.id !== id || meta.size !== b - 28)
      throw new Error('Invalid file.');
    await open(key, 'file:' + id, bytes);
    records.push({ id, item, bytes });
    pos += a + b;
  }
  if (pos !== backup.size) throw new Error('Unexpected backup data.');
  return records;
}
