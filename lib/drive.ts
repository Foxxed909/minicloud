import type { SupabaseClient } from '@supabase/supabase-js';
import { listFiles, objectPath, previewUrl } from './files.mjs';
import { expire, forget, remaining } from './session';
import { BUCKET } from './supabase';

export type Item = {
  id: string;
  name: string;
  type: string;
  size: number;
  uploadedAt: string;
  folder: string;
  hash?: string;
  starred: boolean;
  trashed: boolean;
  path?: string;
};

export interface Drive {
  local: boolean;
  close(): void;
  list(): Promise<Item[]>;
  add(file: File, folder: string, hash: string): Promise<void>;
  update(item: Item): Promise<void>;
  remove(item: Item): Promise<void>;
  read(item: Item): Promise<Blob>;
  preview?(item: Item): Promise<string>;
  backup?(): Promise<Blob>;
}

export function cloud(client: SupabaseClient, uid: string): Drive {
  const bucket = client.storage.from(BUCKET);
  const table = () => client.from('minicloud_items');
  async function update(item: Item) {
    const { error } = await table().upsert({
      account: uid,
      object_id: item.id,
      name: item.name,
      folder: item.folder,
      starred: item.starred,
      trashed: item.trashed,
      digest: item.hash ?? null,
    });
    if (error) throw error;
  }

  return {
    local: false,
    close() {
      expire();
      const cleanup = () => {
        if (!(remaining() > 0)) forget();
      };
      void client.auth.signOut({ scope: 'local' }).then(cleanup, cleanup);
    },
    async list() {
      const objects = await listFiles(uid, async (offset, limit) => {
        const { data, error } = await bucket.list(uid, {
          offset,
          limit,
          sortBy: { column: 'name', order: 'asc' },
        });
        if (error) throw error;
        return data;
      });
      const result: Item[] = [];
      for (let start = 0; start < objects.length; start += 50) {
        const chunk = objects.slice(start, start + 50);
        const { data, error } = await table()
          .select('*')
          .eq('account', uid)
          .in(
            'object_id',
            chunk.map((row) => row.id),
          );
        if (error) throw error;
        const info = new Map(data.map((row) => [row.object_id, row]));
        for (const obj of chunk) {
          const row = info.get(obj.id);
          result.push({
            ...obj,
            name: row?.name ?? obj.name,
            folder: row?.folder ?? '',
            hash: row?.digest,
            starred: !!row?.starred,
            trashed: !!row?.trashed,
          });
        }
      }
      return result;
    },
    async add(file, folder, hash) {
      const { data, error } = await bucket.upload(
        objectPath(uid, file.name),
        file,
        {
          upsert: false,
          cacheControl: '0',
          contentType: file.type || 'application/octet-stream',
        },
      );
      if (error) throw error;
      try {
        await update({
          id: data.id,
          name: file.name,
          folder,
          hash,
          starred: false,
          trashed: false,
          type: file.type,
          size: file.size,
          uploadedAt: new Date().toISOString(),
        });
      } catch {
        throw new Error('Uploaded to root. Could not save file details.');
      }
    },
    update,
    async remove(item) {
      const { data, error } = await bucket.remove([item.path!]);
      if (error || !data.length) throw new Error('Could not remove file.');
      const result = await table()
        .delete()
        .eq('account', uid)
        .eq('object_id', item.id);
      if (result.error)
        throw new Error('File removed. Metadata cleanup failed.');
    },
    async read(item) {
      const { data, error } = await bucket.download(item.path!);
      if (error) throw error;
      return data;
    },
    preview: (item) => previewUrl(bucket, item.path),
  };
}
