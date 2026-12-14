import 'fake-indexeddb/auto';
import { deleteDB } from 'idb';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { exists, unlock } from '../lib/vault.mjs';

test('vault encryption, locking and authenticated recovery', async (t) => {
  const secret = 'test only 1234567890';
  const file = new File(['original contents'], 'private.txt', {
    type: 'text/plain',
  });
  await assert.rejects(unlock('short', true));
  const vault = await unlock(secret, true);
  await vault.add(file, 'Research', 'digest');
  const [item] = await vault.list();
  await vault.update({ ...item, starred: true, trashed: true });
  const backup = await vault.backup();
  vault.close();
  await t.test('contents, name and folder are not plaintext', async () => {
    const bytes = Buffer.from(await backup.arrayBuffer());
    for (const word of ['original contents', 'private.txt', 'Research', secret])
      assert.equal(bytes.includes(word), false);
  });
  await t.test('bad password and accidental replacement fail', async () => {
    await assert.rejects(unlock('incorrect'));
    await assert.rejects(unlock(secret, true));
  });
  await deleteDB('minicloud-v1');
  await t.test('corrupted archive never partially imports', async () => {
    const bytes = new Uint8Array(await backup.arrayBuffer());
    bytes[bytes.length - 1] ^= 1;
    await assert.rejects(unlock(secret, true, new Blob([bytes])));
    assert.equal(await exists(), false);
    await assert.rejects(unlock('wrong password', true, backup));
    assert.equal(await exists(), false);
  });
  await t.test('restore retains trash, metadata and exact bytes', async () => {
    const restored = await unlock(secret, true, backup);
    assert.deepEqual(await restored.list(), [
      { ...item, starred: true, trashed: true },
    ]);
    assert.equal(await (await restored.read(item)).text(), 'original contents');
    await restored.remove(item);
    assert.deepEqual(await restored.list(), []);
    await assert.rejects(restored.update(item));
    restored.close();
  });
});
