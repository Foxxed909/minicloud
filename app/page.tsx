'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import {
  Cloud, Upload, File, Image, Trash2, Download, Lock, LogOut, X,
  FileText, Film, Music, Archive, Loader2, AlertCircle,
} from 'lucide-react';
import { createStorageClient, BUCKET } from '@/lib/supabase';
import { listFiles, objectPath, previewUrl } from '@/lib/files.mjs';

const MAX_FILE_SIZE = 50 * 1024 * 1024; // 50 MB (Supabase free tier)

interface StoredFile {
  id: string;
  name: string;
  type: string;
  size: number;
  path: string;
  uploadedAt: string;
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

function getIcon(type: string) {
  if (type.startsWith('image/')) return <Image size={24} />;
  if (type.startsWith('video/')) return <Film size={24} />;
  if (type.startsWith('audio/')) return <Music size={24} />;
  if (type.includes('zip') || type.includes('rar') || type.includes('tar') || type.includes('7z')) return <Archive size={24} />;
  if (type.includes('pdf') || type.includes('text') || type.includes('document')) return <FileText size={24} />;
  return <File size={24} />;
}

function guessMime(name: string): string {
  const ext = name.split('.').pop()?.toLowerCase() || '';
  const map: Record<string, string> = {
    jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif',
    webp: 'image/webp', svg: 'image/svg+xml', mp4: 'video/mp4', webm: 'video/webm',
    mp3: 'audio/mpeg', wav: 'audio/wav', pdf: 'application/pdf', txt: 'text/plain',
    zip: 'application/zip', rar: 'application/x-rar-compressed',
  };
  return map[ext] || 'application/octet-stream';
}

export default function Home() {
  const [supabase] = useState(createStorageClient);
  const [uid, setUid] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!supabase) return;
    const { data } = supabase.auth.onAuthStateChange((_, session) => {
      setUid(session?.user.id ?? '');
      setPassword('');
    });
    return () => data.subscription.unsubscribe();
  }, [supabase]);

  if (!supabase) return <main role="alert">Configure Supabase HTTPS URL and public key before signing in.</main>;
  if (uid) return <Drive key={uid} uid={uid} supabase={supabase} />;

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase || busy) return;
    setBusy(true);
    setError('');
    try {
      const result = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (result.error) setError('Sign-in failed. Check your email and password.');
    } catch {
      setError('Unable to sign in. Try again.');
    } finally {
      setBusy(false);
      setPassword('');
    }
  }

    return (
      <div style={styles.loginContainer}>
        <div style={styles.loginCard}>
          <div style={styles.logo}>
            <Cloud size={48} color="#6366f1" />
            <h1 style={{ marginTop: 16, fontSize: 28, fontWeight: 700 }}>Minicloud</h1>
            <p style={{ color: 'var(--text-muted)', marginTop: 8 }}>Sign in to your private storage</p>
          </div>
          <form onSubmit={handleLogin} style={{ marginTop: 32 }}>
            <input type="email" aria-label="Email" required autoComplete="username" placeholder="Email"
              value={email} onChange={e => setEmail(e.target.value)} style={{ ...styles.input, marginBottom: 12 }} />
            <div style={{ position: 'relative' }}>
              <Lock size={18} style={{ position: 'absolute', left: 14, top: 14, color: 'var(--text-muted)' }} />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password"
                style={styles.input}
                required autoComplete="current-password" aria-label="Password"
              />
            </div>
            {error && <p style={{ color: 'var(--danger)', marginTop: 12, fontSize: 14 }}>{error}</p>}
            <button type="submit" disabled={busy} style={styles.primaryBtn}>
              {busy ? 'Signing in…' : 'Sign in'}
            </button>
          </form>
        </div>
      </div>
    );
  }

function Drive({ uid, supabase }: { uid: string; supabase: NonNullable<ReturnType<typeof createStorageClient>> }) {
  const [error, setError] = useState('');
  const [files, setFiles] = useState<StoredFile[]>([]);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [loading, setLoading] = useState(false);
  const [preview, setPreview] = useState<(StoredFile & { url: string }) | null>(null);
  const pending = useRef(false);
  const [signingOut, setSigningOut] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadFiles = useCallback(async () => {
    setLoading(true);
    try {
      setFiles(await listFiles(uid, async (offset, limit) => {
        const { data, error } = await supabase.storage.from(BUCKET).list(uid, {
          limit, offset, sortBy: { column: 'name', order: 'asc' },
        });
        if (error) throw error;
        return data;
      }));
    } catch {
      setError('Could not load files. Check your connection and storage policies.');
    } finally {
      setLoading(false);
    }
  }, [uid, supabase]);

  useEffect(() => { void loadFiles(); }, [loadFiles]);

  async function handleLogout() {
    setSigningOut(true);
    const timeout = setTimeout(() => window.location.reload(), 4000);
    try {
      await supabase.auth.signOut({ scope: 'local' });
    } finally {
      clearTimeout(timeout);
      // Discard the in-memory session even if revocation failed offline.
      window.location.reload();
    }
  }

  async function showPreview(file: StoredFile) {
    try {
      const url = await previewUrl(supabase.storage.from(BUCKET), file.path);
      setPreview({ ...file, url });
    } catch {
      setError('Preview unavailable. Please retry.');
    }
  }

  const processFiles = async (fileList: FileList | File[]) => {
    if (pending.current) return;
    pending.current = true;
    setUploading(true);
    setError('');
    try {
      for (const file of Array.from(fileList)) {
        if (file.size > MAX_FILE_SIZE) {
          alert(`${file.name} is too large (max 50MB)`);
          continue;
        }
        const path = objectPath(uid, file.name);
        const { error: uploadError } = await supabase.storage
          .from(BUCKET)
          .upload(path, file, {
            cacheControl: '0',
            upsert: false,
            contentType: file.type || guessMime(file.name),
          });

        if (uploadError) {
          console.error(uploadError);
          alert(`Failed to upload ${file.name}: ${uploadError.message}`);
        }
      }
      await loadFiles();
    } catch (err) {
      console.error(err);
      setError('Upload failed');
    } finally {
      pending.current = false;
      setUploading(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files.length) processFiles(e.dataTransfer.files);
  };

  const handleDelete = async (file: StoredFile) => {
    if (!confirm(`Delete "${file.name}"?`)) return;
    try {
      const { error: delError } = await supabase.storage.from(BUCKET).remove([file.path]);
      if (delError) throw delError;
      setFiles((prev) => prev.filter((f) => f.id !== file.id));
      setPreview(current => current?.id === file.id ? null : current);
    } catch (err) {
      console.error(err);
      alert('Failed to delete file');
    }
  };

  async function handleDownload(file: StoredFile) {
    try {
      const { data, error } = await supabase.storage.from(BUCKET).download(file.path);
      if (error || !data) throw new Error();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(data);
      a.download = file.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    } catch {
      setError('Download failed. Please retry.');
    }
  }

  if (signingOut) return <main>Signing out…</main>;

  return (
    <div style={styles.app}>
      <header style={styles.header}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <Cloud size={28} color="#6366f1" />
          <h1 style={{ fontSize: 22, fontWeight: 700 }}>Minicloud</h1>
          <span style={styles.badge}>Supabase</span>
        </div>
        <button onClick={handleLogout} style={styles.ghostBtn}>
          <LogOut size={18} /> Logout
        </button>
      </header>

      <main style={styles.main}>
        {error && <div role="alert" style={styles.alert}><AlertCircle size={20} />{error}</div>}
        <div
          style={{
            ...styles.dropzone,
            ...(dragging ? styles.dropzoneActive : {}),
            ...(uploading ? { opacity: 0.7, pointerEvents: 'none' as const } : {}),
          }}
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          onClick={() => !uploading && fileInputRef.current?.click()}
        >
          <input
            ref={fileInputRef}
            type="file"
            multiple
            style={{ display: 'none' }}
            onChange={(e) => { if (e.target.files) void processFiles(Array.from(e.target.files)); e.target.value = ""; }}
          />
          {uploading ? (
            <Loader2 size={40} color="#6366f1" style={{ animation: 'spin 1s linear infinite' }} />
          ) : (
            <Upload size={40} color={dragging ? '#818cf8' : '#6366f1'} />
          )}
          <p style={{ marginTop: 16, fontWeight: 600 }}>
            {uploading ? 'Uploading to cloud…' : 'Drop files here or click to upload'}
          </p>
          <p style={{ color: 'var(--text-muted)', fontSize: 14, marginTop: 8 }}>
            Images, documents, videos & more (max 50MB each)
          </p>
        </div>

        {loading && (
          <div style={{ textAlign: 'center', marginTop: 48, color: 'var(--text-muted)' }}>
            <Loader2 size={24} style={{ animation: 'spin 1s linear infinite' }} />
            <p style={{ marginTop: 8 }}>Loading files…</p>
          </div>
        )}

        {!loading && files.length > 0 && (
          <div style={styles.fileGrid}>
            {files.map((file) => {
              const displayName = file.name;
              return (
                <div key={file.id} style={styles.fileCard}>
                  <div style={styles.filePreview} onClick={() => showPreview(file)}>
                    {file.type.startsWith('image/') ? (
                      <Thumbnail file={file} client={supabase} />
                    ) : (
                      <div style={{ color: 'var(--accent)' }}>{getIcon(file.type)}</div>
                    )}
                  </div>
                  <div style={styles.fileInfo}>
                    <p style={styles.fileName} title={displayName}>{displayName}</p>
                    <p style={styles.fileMeta}>
                      {formatSize(file.size)} · {new Date(file.uploadedAt).toLocaleDateString()}
                    </p>
                  </div>
                  <div style={styles.fileActions}>
                    <button onClick={() => handleDownload(file)} style={styles.iconBtn} title="Download">
                      <Download size={16} />
                    </button>
                    <button
                      onClick={() => handleDelete(file)}
                      style={{ ...styles.iconBtn, color: 'var(--danger)' }}
                      title="Delete"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {!loading && !error && files.length === 0 && (
          <p style={{ textAlign: 'center', color: 'var(--text-muted)', marginTop: 48 }}>
            No files yet. Upload something to get started!
          </p>
        )}
      </main>

      {preview && (
        <div style={styles.modal} onClick={() => setPreview(null)}>
          <div style={styles.modalContent} onClick={(e) => e.stopPropagation()}>
            <button onClick={() => setPreview(null)} style={styles.closeBtn}>
              <X size={20} />
            </button>
            {preview.type.startsWith('image/') ? (
              <img
                src={preview.url}
                alt={preview.name}
                style={{ maxWidth: '100%', maxHeight: '70vh', borderRadius: 8 }}
              />
            ) : preview.type.startsWith('video/') ? (
              <video src={preview.url} controls style={{ maxWidth: '100%', maxHeight: '70vh' }} />
            ) : preview.type.startsWith('audio/') ? (
              <audio src={preview.url} controls style={{ width: '100%' }} />
            ) : (
              <div style={{ textAlign: 'center', padding: 40 }}>
                {getIcon(preview.type)}
                <p style={{ marginTop: 16 }}>{preview.name}</p>
                <button
                  onClick={() => handleDownload(preview)}
                  style={{ ...styles.primaryBtn, marginTop: 16, width: 'auto', padding: '10px 24px' }}
                >
                  Download
                </button>
              </div>
            )}
            <p style={{ marginTop: 12, color: 'var(--text-muted)', fontSize: 14 }}>
              {preview.name}
            </p>
          </div>
        </div>
      )}

      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  loginContainer: {
    minHeight: '100vh',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
    background: 'radial-gradient(ellipse at top, #1a1a2e 0%, #0a0a0f 70%)',
  },
  loginCard: {
    background: 'var(--surface)',
    border: '1px solid var(--border)',
    borderRadius: 20,
    padding: '40px 36px',
    width: '100%',
    maxWidth: 380,
    boxShadow: '0 25px 50px -12px rgba(0,0,0,0.5)',
  },
  logo: { textAlign: 'center' },
  input: {
    width: '100%',
    padding: '12px 14px 12px 42px',
    background: 'var(--surface-2)',
    border: '1px solid var(--border)',
    borderRadius: 10,
    color: 'var(--text)',
    fontSize: 16,
    outline: 'none',
  },
  primaryBtn: {
    width: '100%',
    marginTop: 16,
    padding: '12px 20px',
    background: 'var(--accent)',
    color: 'white',
    border: 'none',
    borderRadius: 10,
    fontSize: 16,
    fontWeight: 600,
  },
  app: { minHeight: '100vh', background: 'var(--bg)' },
  header: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '16px 24px',
    borderBottom: '1px solid var(--border)',
    background: 'var(--surface)',
  },
  badge: {
    fontSize: 11,
    fontWeight: 600,
    background: 'rgba(99,102,241,0.15)',
    color: '#818cf8',
    padding: '2px 8px',
    borderRadius: 6,
  },
  ghostBtn: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    background: 'transparent',
    border: '1px solid var(--border)',
    color: 'var(--text-muted)',
    padding: '8px 14px',
    borderRadius: 8,
    fontSize: 14,
  },
  main: { maxWidth: 960, margin: '0 auto', padding: '32px 24px' },
  alert: {
    display: 'flex',
    gap: 12,
    padding: 16,
    background: 'rgba(239,68,68,0.1)',
    border: '1px solid rgba(239,68,68,0.3)',
    borderRadius: 12,
    marginBottom: 24,
    color: '#fca5a5',
  },
  dropzone: {
    border: '2px dashed var(--border)',
    borderRadius: 16,
    padding: '48px 24px',
    textAlign: 'center',
    cursor: 'pointer',
    transition: 'all 0.2s',
    background: 'var(--surface)',
  },
  dropzoneActive: {
    borderColor: 'var(--accent)',
    background: 'rgba(99, 102, 241, 0.08)',
  },
  fileGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))',
    gap: 16,
    marginTop: 32,
  },
  fileCard: {
    background: 'var(--surface)',
    border: '1px solid var(--border)',
    borderRadius: 12,
    overflow: 'hidden',
  },
  filePreview: {
    height: 120,
    background: 'var(--surface-2)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    cursor: 'pointer',
  },
  fileInfo: { padding: '10px 12px 4px' },
  fileName: {
    fontSize: 13,
    fontWeight: 500,
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
  },
  fileMeta: { fontSize: 11, color: 'var(--text-muted)', marginTop: 2 },
  fileActions: { display: 'flex', gap: 4, padding: '4px 8px 10px' },
  iconBtn: {
    background: 'transparent',
    border: 'none',
    color: 'var(--text-muted)',
    padding: 6,
    borderRadius: 6,
    display: 'flex',
  },
  modal: {
    position: 'fixed',
    inset: 0,
    background: 'rgba(0,0,0,0.85)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 100,
    padding: 20,
  },
  modalContent: {
    position: 'relative',
    background: 'var(--surface)',
    borderRadius: 16,
    padding: 24,
    maxWidth: '90vw',
    maxHeight: '90vh',
    overflow: 'auto',
  },
  closeBtn: {
    position: 'absolute',
    top: 12,
    right: 12,
    background: 'var(--surface-2)',
    border: 'none',
    color: 'var(--text)',
    width: 36,
    height: 36,
    borderRadius: 8,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  },
};

function Thumbnail({ file, client }: { file: StoredFile; client: NonNullable<ReturnType<typeof createStorageClient>> }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    let active = true;
    previewUrl(client.storage.from(BUCKET), file.path)
      .then(value => { if (active) setUrl(value); })
      .catch(() => { if (active) setUrl(''); });
    return () => { active = false; };
  }, [client, file.path]);
  return url ? <img src={url} alt={file.name} onError={() => setUrl('')}
    style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : getIcon(file.type);
}

