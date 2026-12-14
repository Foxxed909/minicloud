export function objectPath(uid, name) {
  return (
    uid +
    '/' +
    crypto.randomUUID() +
    '_' +
    name.replace(/[^a-zA-Z0-9._-]/g, '_')
  );
}

/** @param {string} uid
 * @param {(offset:number, limit:number)=>Promise<any[]>} readPage */
export async function listFiles(uid, readPage) {
  const items = [];
  const limit = 100;
  for (let offset = 0; ; offset += limit) {
    const rows = await readPage(offset, limit);
    for (const row of rows) {
      if (!row.id || !row.name || row.name.includes('/')) continue;
      items.push({
        id: row.id,
        path: uid + '/' + row.name,
        name: row.name.replace(/^[a-f0-9-]{36}_/, ''),
        type: row.metadata?.mimetype || 'application/octet-stream',
        size: row.metadata?.size || 0,
        uploadedAt: row.created_at,
      });
    }
    if (rows.length < limit) return items;
  }
}

export async function previewUrl(bucket, path) {
  const { data, error } = await bucket.createSignedUrl(path, 300);
  if (error || !data?.signedUrl) throw new Error('Preview unavailable');
  return data.signedUrl;
}
