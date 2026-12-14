import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { objectPath, listFiles, previewUrl } from '../lib/files.mjs';

test('random owner paths retain file extensions and prevent nested names', () => {
  const path = objectPath('alice', '../my doc.pdf');
  assert.match(path, /^alice\/[0-9a-f-]{36}_\.\._my_doc\.pdf$/);
  assert.notEqual(path, objectPath('alice', '../my doc.pdf'));
});

test('all pages are read and folder markers are skipped', async () => {
  const rows = Array.from({ length: 205 }, (_, i) => ({
    id: String(i),
    name: i + '.txt',
  }));
  rows.push({ id: null, name: 'folder' });
  const files = await listFiles('alice', async (start, count) =>
    rows.slice(start, start + count),
  );
  assert.equal(files.length, 205);
  assert.equal(files[204].path, 'alice/204.txt');
});

test('fresh signed previews expire in five minutes and errors fail closed', async () => {
  const bucket = {
    createSignedUrl: async (path, ttl) => {
      assert.equal(path, 'alice/photo');
      assert.equal(ttl, 300);
      return { data: { signedUrl: 'signed' } };
    },
  };
  assert.equal(await previewUrl(bucket, 'alice/photo'), 'signed');
  await assert.rejects(
    previewUrl({ createSignedUrl: async () => ({ error: true }) }, 'other'),
  );
});

test('client does not reintroduce shared login or public URLs', () => {
  const source = ['app/page.tsx', 'lib/supabase.ts', 'lib/files.mjs']
    .map((path) => readFileSync(path, 'utf8'))
    .join('\n');
  assert.doesNotMatch(
    source,
    /getPublicUrl|localStorage|const PASSWORD|SERVICE_ROLE/,
  );
  assert.match(source, /persistSession: true/);
  assert.match(source, /auth\.getUser/);
  assert.match(source, /auth\.signInWithPassword/);
});

test('PostgreSQL storage policies with legacy permissive grants', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  const sql = readFileSync('supabase/private-storage.sql', 'utf8');
  await db.exec(`
    create schema storage;
    create schema auth;
    create role authenticated;
    create role anon;
    create function auth.uid() returns text language sql as
      $$select current_setting('test.uid', true)$$;
    create function auth.jwt() returns jsonb language sql as
      $$select current_setting('test.claims', true)::jsonb$$;
    create table storage.buckets(id text, public boolean, file_size_limit bigint);
    insert into storage.buckets values ('minicloud',true,52428800);
    create table storage.objects(bucket_id text, name text, owner_id text);
    insert into storage.objects values ('minicloud','old.txt',null), ('other','example',null);
    alter table storage.objects enable row level security;
    grant usage on schema storage, auth to anon, authenticated;
    grant select, insert, update, delete on storage.objects to anon, authenticated;
    create policy legacy on storage.objects for all using (true) with check (true);
  `);
  await t.test('public bucket blocks migration', async () => {
    await assert.rejects(db.exec(sql), /private minicloud/);
    await db.exec('rollback; update storage.buckets set public=false');
  });
  await db.exec(sql);
  await db.exec(sql);
  const rows = async (query) => (await db.query(query)).rows;
  const visible = () =>
    rows("select name from storage.objects where bucket_id='minicloud'");
  const insert = (name, owner) =>
    db.query("insert into storage.objects values ('minicloud',$1,$2)", [
      name,
      owner,
    ]);
  await t.test(
    'anonymous requests denied and other buckets unaffected',
    async () => {
      await db.exec('set role anon');
      assert.deepEqual(await visible(), []);
      await assert.rejects(insert('alice/file', 'alice'), /row-level security/);
      assert.equal((await rows('select * from storage.objects')).length, 1);
    },
  );
  await db.exec(
    `set role authenticated; set test.uid='alice'; set test.claims='{"is_anonymous":true}'`,
  );
  await t.test('anonymous Auth sessions denied', async () => {
    await assert.rejects(insert('alice/file', 'alice'), /row-level security/);
  });
  await db.exec(`set test.claims='{"is_anonymous":false}'`);
  await t.test(
    'owner can insert and read, legacy and forged paths denied',
    async () => {
      await insert('alice/file', 'alice');
      assert.deepEqual(await visible(), [{ name: 'alice/file' }]);
      await assert.rejects(insert('bob/file', 'alice'), /row-level security/);
      await assert.rejects(insert('alice/file2', 'bob'), /row-level security/);
      assert.deepEqual(
        await rows(
          "update storage.objects set name='alice/changed' where bucket_id='minicloud' returning name",
        ),
        [],
      );
    },
  );
  await t.test('only the owner can read and delete the file', async () => {
    await db.exec("set test.uid='bob'");
    assert.deepEqual(await visible(), []);
    const remove = () =>
      rows(
        "delete from storage.objects where bucket_id='minicloud' returning name",
      );
    assert.deepEqual(await remove(), []);
    await db.exec("set test.uid='alice'");
    assert.deepEqual(await remove(), [{ name: 'alice/file' }]);
  });
});

test('file details remain private across users and anonymous sessions', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  const alice = crypto.randomUUID(),
    bob = crypto.randomUUID(),
    file = crypto.randomUUID();
  await db.exec(`
    create schema auth;
    create role anon;
    create role authenticated;
    create table auth.users(id uuid primary key);
    insert into auth.users values ('${alice}'), ('${bob}');
    create function auth.uid() returns uuid language sql as
      $$select current_setting('test.uid')::uuid$$;
    create function auth.jwt() returns jsonb language sql as
      $$select current_setting('test.claims')::jsonb$$;
    grant usage on schema auth to authenticated;
  `);
  const sql = readFileSync('supabase/file-details.sql', 'utf8');
  await db.exec(sql);
  await db.exec(sql);
  const list = async () =>
    (await db.query('select name from minicloud_items')).rows;
  await db.exec('set role anon');
  await assert.rejects(list(), /permission denied/);
  await db.exec(`set role authenticated; set test.uid='${alice}';set test.claims='{"is_anonymous":false}';
    insert into minicloud_items(account,object_id,name)values('${alice}','${file}','private');`);
  assert.deepEqual(await list(), [{ name: 'private' }]);
  await db.exec(`set test.uid='${bob}'`);
  assert.deepEqual(await list(), []);
  await assert.rejects(
    db.query(
      "insert into minicloud_items(account,object_id,name) values ($1,$2,'forged')",
      [alice, crypto.randomUUID()],
    ),
    /row-level security/,
  );
  await db.exec(
    "update minicloud_items set name='changed';delete from minicloud_items",
  );
  await db.exec(
    `set test.uid='${alice}';set test.claims='{"is_anonymous":true}'`,
  );
  assert.deepEqual(await list(), []);
  await db.exec(`set test.claims='{"is_anonymous":false}'`);
  assert.deepEqual(await list(), [{ name: 'private' }]);
});
