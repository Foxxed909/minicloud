import { useEffect, useRef, useState } from 'react';
import {
  Archive,
  ArrowDownToLine,
  Check,
  Sun,
  Moon,
  Sparkle,
  ArrowUp,
  Ellipsis,
  CircleAlert,
  Cloud,
  Download,
  File,
  FileImage,
  FileMusic,
  FileText,
  Film,
  Folder,
  FolderInput,
  HardDrive,
  LayoutGrid,
  List,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Star,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import type { Drive, Item } from '@/lib/drive';
import { Brand } from './brand';

function format(n: number) {
  if (n < 1024) return n + ' B';
  if (n < 1048576) return (n / 1024).toFixed(1) + ' KB';
  return (n / 1048576).toFixed(1) + ' MB';
}

function kind(item: Item) {
  if (item.type.startsWith('image/')) return 'Images';
  if (item.type.startsWith('video/')) return 'Video';
  if (item.type.startsWith('audio/')) return 'Audio';
  if (/pdf|text|document|sheet/.test(item.type)) return 'Documents';
  return 'Other';
}

function Icon({ item }: { item: Item }) {
  const type = kind(item);
  const Glyph = {
    Images: FileImage,
    Video: Film,
    Audio: FileMusic,
    Documents: FileText,
    Other: File,
  }[type];
  return (
    <span className={'glyph ' + type}>
      <Glyph size={23} />
    </span>
  );
}

function save(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}

type Action = 'Preview' | 'Rename' | 'Move' | 'Delete forever';
const tabs = ['All files', 'Starred', 'Trash'] as const;
type Tab = (typeof tabs)[number];

function Tile({ drive, item }: { drive: Drive; item: Item }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(false);
  const image = kind(item) === 'Images' && item.size <= 8 * 1024 * 1024;
  useEffect(() => {
    if (!image || !ref.current || !window.IntersectionObserver) return;
    const observer = new IntersectionObserver((entries) =>
      setVisible(entries[0].isIntersecting),
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [image]);
  return (
    <span ref={ref} className="tile">
      {image && visible ? (
        <Preview drive={drive} item={item} tile />
      ) : (
        <Icon item={item} />
      )}
    </span>
  );
}

function Preview({
  drive,
  item,
  tile = false,
}: {
  drive: Drive;
  item: Item;
  tile?: boolean;
}) {
  const [src, setSrc] = useState('');
  const [failed, setFailed] = useState(false);
  const type = kind(item);
  const media = ['Images', 'Video', 'Audio'].includes(type);
  useEffect(() => {
    if (!media) return;
    let disposed = false;
    let url = '';
    async function get() {
      url = drive.preview
        ? await drive.preview(item)
        : URL.createObjectURL(await drive.read(item));
      if (!disposed) setSrc(url);
      else if (url.startsWith('blob:')) URL.revokeObjectURL(url);
    }
    get().catch(() => setFailed(true));
    return () => {
      disposed = true;
      if (url.startsWith('blob:')) URL.revokeObjectURL(url);
    };
  }, [drive, item, media]);
  if (tile && (!src || failed)) return <Icon item={item} />;
  if (!media || failed)
    return (
      <div className="placeholder">
        <Icon item={item} />
        <p>Download to open this file.</p>
      </div>
    );
  if (!src) return <p>Opening…</p>;
  const props = { src, onError: () => setFailed(true) };
  return type === 'Images' ? (
    <img alt={item.name} {...props} />
  ) : type === 'Video' ? (
    <video controls {...props} />
  ) : (
    <audio controls {...props} />
  );
}

export default function Workspace({
  drive,
  lock,
}: {
  drive: Drive;
  lock: () => void;
}) {
  const [light, setLight] = useState(() => {
    try {
      return window.localStorage.getItem('minicloud-theme') === 'light';
    } catch {
      return false;
    }
  });
  const [expanded, setExpanded] = useState<string>();
  const [items, setItems] = useState<Item[]>([]);
  const [tab, setTab] = useState<Tab>('All files');
  const [folder, setFolder] = useState('');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('Newest');
  const [filter, setFilter] = useState('All types');
  const [grid, setGrid] = useState(false);
  const [busy, setBusy] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [drag, setDrag] = useState(false);
  const [dialog, setDialog] = useState<{ item: Item; action: Action }>();
  const input = useRef<HTMLInputElement>(null);
  const modal = useRef<HTMLDialogElement>(null);
  const active = useRef(false);
  const mounted = useRef(false);

  async function run(label: string, work: () => Promise<void>, reload = true) {
    if (active.current) return;
    active.current = true;
    setBusy(label);
    setError('');
    setNotice('');
    try {
      await work();
    } catch (e) {
      setError(
        e instanceof DOMException && e.name === 'QuotaExceededError'
          ? 'Storage full. Free up space and try again.'
          : label + ' failed. Check storage and try again.',
      );
    } finally {
      if (reload && mounted.current) {
        try {
          setItems(await drive.list());
        } catch {
          setError(
            'Could not load files. Refresh and check your storage setup.',
          );
        }
      }
      active.current = false;
      setBusy('');
    }
  }

  useEffect(() => {
    mounted.current = true;
    void run('Loading', async () => {});
    return () => {
      mounted.current = false;
    };
  }, [drive]);

  useEffect(() => {
    if (dialog) modal.current?.showModal();
  }, [dialog]);

  const live = items.filter((i) => !i.trashed);
  const folders = Array.from(
    new Set(
      live
        .flatMap((i) => {
          const parts = i.folder.split('/');
          return parts.map((_, n) => parts.slice(0, n + 1).join('/'));
        })
        .filter(Boolean),
    ),
  ).sort();
  const used = items.reduce((sum, i) => sum + i.size, 0);
  const shown = items
    .filter(
      (i) =>
        (tab === 'Trash'
          ? i.trashed
          : !i.trashed && (tab !== 'Starred' || i.starred)) &&
        (!folder || i.folder === folder || i.folder.startsWith(folder + '/')) &&
        (filter === 'All types' || kind(i) === filter) &&
        (i.name + ' ' + i.folder)
          .toLowerCase()
          .includes(query.trim().toLowerCase()),
    )
    .sort((a, b) =>
      sort === 'Name'
        ? a.name.localeCompare(b.name)
        : sort === 'Largest'
          ? b.size - a.size
          : (Date.parse(b.uploadedAt) - Date.parse(a.uploadedAt)) *
            (sort === 'Oldest' ? -1 : 1),
    );

  function navigate(next: Tab, path = '') {
    setTab(next);
    setFolder(path);
    setFilter('All types');
    setQuery('');
  }

  function upload(files: File[]) {
    if (!files.length || tab === 'Trash') return;
    const hashes = new Set(live.map((i) => i.hash));
    const dest = folder;
    navigate('All files', dest);
    void run('Upload', async () => {
      let added = 0,
        skipped = 0;
      const failures: string[] = [];
      for (const [index, file] of files.entries()) {
        if (!mounted.current) return;
        setBusy('Uploading ' + (index + 1) + ' of ' + files.length);
        if (file.size > 52428800) {
          failures.push(file.name + ' exceeds 50 MiB');
          continue;
        }
        try {
          const bytes = await crypto.subtle.digest(
            'SHA-256',
            await file.arrayBuffer(),
          );
          const hash = Array.from(new Uint8Array(bytes), (n) =>
            n.toString(16).padStart(2, '0'),
          ).join('');
          if (hashes.has(hash)) {
            skipped++;
            continue;
          }
          if (!mounted.current) return;
          await drive.add(file, dest, hash);
          hashes.add(hash);
          added++;
        } catch (e) {
          failures.push(
            file.name +
              (e instanceof Error && e.message.startsWith('Uploaded to root')
                ? ' uploaded without details'
                : ' failed'),
          );
        }
      }
      setNotice(
        added +
          ' added' +
          (skipped ? ' · ' + skipped + ' duplicates skipped' : ''),
      );
      if (failures.length) setError(failures.join(' · '));
    });
  }

  function download(item: Item) {
    void run(
      'Download',
      async () => {
        const blob = await drive.read(item);
        if (mounted.current) save(blob, item.name);
      },
      false,
    );
  }

  function modify(item: Item, changes: Partial<Item>, message: string) {
    void run('Update', async () => {
      await drive.update({ ...item, ...changes });
      setNotice(message);
    });
  }

  function confirm(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!dialog) return;
    const { item, action } = dialog;
    const value = String(
      new FormData(e.currentTarget).get('value') ?? '',
    ).trim();
    if (action === 'Rename' || action === 'Move') {
      if (
        (action === 'Rename' && (!value || value.includes('/'))) ||
        (value &&
          value
            .split('/')
            .some(
              (part) =>
                !part.trim() ||
                part === '.' ||
                part === '..' ||
                part.includes('\\'),
            ))
      ) {
        const field = e.currentTarget.querySelector('input')!;
        field.setCustomValidity(
          'Use a valid name. Separate nested folders with a slash.',
        );
        field.reportValidity();
        return;
      }
      modify(
        item,
        action === 'Move' ? { folder: value } : { name: value },
        action === 'Move' ? 'File moved' : 'File renamed',
      );
    }
    if (action === 'Delete forever')
      void run('Delete', async () => {
        await drive.remove(item);
        setNotice('Permanently deleted');
      });
    setDialog(undefined);
  }

  const first =
    !items.length &&
    tab === 'All files' &&
    !query &&
    !folder &&
    filter === 'All types';
  return (
    <div
      className={light ? 'shell day' : 'shell night'}
      onDragOver={(e) => {
        e.preventDefault();
        if (tab !== 'Trash' && !busy) setDrag(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrag(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDrag(false);
        if (!busy) upload(Array.from(e.dataTransfer.files));
      }}
    >
      {drag && (
        <div className="drop">
          <UploadCloud size={50} />
          Drop files here
        </div>
      )}
      <aside>
        <Brand />
        <nav>
          {tabs.map((name, i) => {
            const Glyph = [HardDrive, Star, Trash2][i];
            return (
              <button
                key={name}
                aria-pressed={tab === name && !folder}
                onClick={() => navigate(name)}
              >
                <Glyph size={18} />
                {name}
                <small>
                  {
                    [
                      live.length,
                      live.filter((i) => i.starred).length,
                      items.length - live.length,
                    ][i]
                  }
                </small>
              </button>
            );
          })}
        </nav>
        <section className="folders">
          <small>Folders</small>

          {folders.map((path) => (
            <button
              key={path}
              aria-pressed={folder === path}
              onClick={() => navigate('All files', path)}
            >
              <Folder size={17} />
              <span>{path}</span>
            </button>
          ))}
        </section>
        <footer>
          <small>
            {drive.local ? <HardDrive size={16} /> : <Cloud size={16} />}
            {drive.local ? 'This browser' : 'Cloud storage'}
          </small>
          <b>{format(used)}</b>
          <p>Stored including trash</p>
          {drive.backup && (
            <button
              disabled={!!busy}
              onClick={() =>
                run(
                  'Backup',
                  async () => {
                    const blob = await drive.backup!();
                    if (mounted.current)
                      save(
                        blob,
                        'Minicloud-' +
                          new Date().toISOString().slice(0, 10) +
                          '.minicloud',
                      );
                  },
                  false,
                )
              }
            >
              <Archive size={16} /> Save backup
            </button>
          )}
        </footer>
      </aside>
      <main className="content">
        <header>
          <label className="search">
            <Search size={19} />
            <input
              type="search"
              aria-label="Search files"
              placeholder="Search files"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <button
            title="Refresh"
            aria-label="Refresh"
            disabled={!!busy}
            onClick={() => run('Refresh', async () => {})}
          >
            <RefreshCw size={17} />
          </button>
          <button
            aria-label={light ? 'Dark mode' : 'Light mode'}
            onClick={() => {
              setLight(!light);
              try {
                window.localStorage.setItem(
                  'minicloud-theme',
                  light ? 'dark' : 'light',
                );
              } catch {}
            }}
          >
            {light ? <Moon size={19} /> : <Sun size={19} />}
          </button>
          <button onClick={lock} aria-label="Lock" title="Lock">
            <Lock size={17} /> <span>Lock</span>
          </button>
        </header>
        <div className="heading">
          <div>
            <h1>{folder || tab}</h1>
            <small>
              {shown.length} {shown.length === 1 ? 'file' : 'files'} ·{' '}
              {format(used)} stored
            </small>
          </div>
          {!first && tab !== 'Trash' && (
            <button
              className="primary"
              disabled={!!busy}
              onClick={() => input.current?.click()}
            >
              <Plus size={20} /> Upload
            </button>
          )}
          <input
            type="file"
            multiple
            hidden
            ref={input}
            aria-label="Upload files"
            onChange={(e) => {
              upload(Array.from(e.target.files ?? []));
              e.target.value = '';
            }}
          />
        </div>
        {!first && (
          <div className="tools">
            <select
              aria-label="File type"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            >
              {[
                'All types',
                'Images',
                'Documents',
                'Audio',
                'Video',
                'Other',
              ].map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
            <select
              aria-label="Sort files"
              value={sort}
              onChange={(e) => setSort(e.target.value)}
            >
              {['Newest', 'Oldest', 'Name', 'Largest'].map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
            <div className="switch">
              <button
                title="List"
                aria-label="List"
                aria-pressed={!grid}
                onClick={() => setGrid(false)}
              >
                <List size={17} />
              </button>
              <button
                title="Grid"
                aria-label="Grid"
                aria-pressed={grid}
                onClick={() => setGrid(true)}
              >
                <LayoutGrid size={17} />
              </button>
            </div>
          </div>
        )}
        <div role="status">
          {(busy || notice) && (
            <small className="status">
              <Check size={16} />
              {busy || notice}
            </small>
          )}
        </div>
        {error && (
          <p className="error" role="alert">
            <CircleAlert size={16} />
            {error}
          </p>
        )}
        {!shown.length && !busy && !error && (
          <section className={first ? 'empty debut' : 'empty'}>
            {first ? (
              <div className="scene" aria-hidden="true">
                <div className="rings" />
                <Sparkle className="spark one" size={22} />
                <Sparkle className="spark two" size={13} />
                <div className="stack">
                  <i />
                  <b />
                  <span>
                    <Cloud size={50} strokeWidth={1.7} />
                  </span>
                </div>
              </div>
            ) : tab === 'Starred' ? (
              <Star size={38} />
            ) : tab === 'Trash' ? (
              <Trash2 size={38} />
            ) : (
              <Search size={38} />
            )}
            <h2>
              {query || filter !== 'All types'
                ? 'No matches'
                : tab === 'Trash'
                  ? 'Trash is empty'
                  : tab === 'Starred'
                    ? 'No starred files'
                    : folder
                      ? 'Folder is empty'
                      : 'Add your first file'}
            </h2>
            <p>
              {query || filter !== 'All types'
                ? 'Try another search or file type.'
                : tab === 'Trash'
                  ? 'Deleted files appear here until you remove them permanently.'
                  : tab === 'Starred'
                    ? 'Star files to keep them handy.'
                    : first
                      ? drive.local
                        ? 'Keep files encrypted in this browser.'
                        : 'Access your files from any device.'
                      : 'Use Upload to add a file.'}
            </p>
            {first && (
              <>
                <button
                  className="primary launch"
                  onClick={() => input.current?.click()}
                >
                  <ArrowUp size={20} />
                  Upload files
                </button>
                <small>Up to 50 MiB per file</small>
              </>
            )}
            {(query || filter !== 'All types' || folder) && (
              <button onClick={() => navigate(tab)}>Clear filters</button>
            )}
          </section>
        )}
        <section className={grid ? 'files grid' : 'files'}>
          {shown.map((item) => (
            <article key={item.id}>
              <button
                className="title"
                onClick={() => setDialog({ item, action: 'Preview' })}
              >
                <Tile drive={drive} item={item} />
                <span>
                  <b>
                    {item.starred && (
                      <Star size={13} fill="#efb134" stroke="none" />
                    )}{' '}
                    {item.name}
                  </b>
                  <small>
                    {item.folder ? item.folder + ' · ' : ''}
                    {format(item.size)} ·{' '}
                    {new Date(item.uploadedAt).toLocaleDateString()}
                  </small>
                </span>
              </button>
              <button
                className="more"
                aria-label={'Actions for ' + item.name}
                aria-expanded={expanded === item.id}
                onClick={() =>
                  setExpanded(expanded === item.id ? undefined : item.id)
                }
              >
                <Ellipsis size={21} />
              </button>
              <div className="actions">
                {(!item.trashed
                  ? ([
                      [
                        item.starred ? 'Unstar' : 'Star',
                        Star,
                        () =>
                          modify(
                            item,
                            { starred: !item.starred },
                            item.starred ? 'Star removed' : 'Starred',
                          ),
                      ],
                      ['Download', ArrowDownToLine, () => download(item)],
                      [
                        'Rename',
                        Pencil,
                        () => setDialog({ item, action: 'Rename' }),
                      ],
                      [
                        'Move',
                        FolderInput,
                        () => setDialog({ item, action: 'Move' }),
                      ],
                      [
                        'Move to trash',
                        Trash2,
                        () => modify(item, { trashed: true }, 'Moved to trash'),
                      ],
                    ] as const)
                  : ([
                      [
                        'Restore',
                        RotateCcw,
                        () => modify(item, { trashed: false }, 'Restored'),
                      ],
                      [
                        'Delete forever',
                        Trash2,
                        () => setDialog({ item, action: 'Delete forever' }),
                      ],
                    ] as const)
                ).map(([label, Glyph, click]) => (
                  <button
                    title={label}
                    aria-label={label + ' ' + item.name}
                    key={label}
                    className={label === 'Unstar' ? 'gold' : ''}
                    disabled={!!busy}
                    onClick={() => {
                      setExpanded(undefined);
                      click();
                    }}
                  >
                    <Glyph size={17} />
                  </button>
                ))}
              </div>
            </article>
          ))}
        </section>
      </main>
      {dialog && (
        <dialog ref={modal} onCancel={() => setDialog(undefined)}>
          <form onSubmit={confirm}>
            <div className="between">
              <h2>{dialog.action}</h2>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setDialog(undefined)}
              >
                <X size={18} />
              </button>
            </div>
            <p>{dialog.item.name}</p>
            {dialog.action === 'Preview' ? (
              <>
                <Preview drive={drive} item={dialog.item} />
                <button
                  type="button"
                  className="primary"
                  disabled={!!busy}
                  onClick={() => download(dialog.item)}
                >
                  <Download size={16} />
                  Download
                </button>
              </>
            ) : (
              <>
                {dialog.action === 'Delete forever' ? (
                  <p>
                    This file cannot be recovered from trash after deletion.
                  </p>
                ) : (
                  <label>
                    {dialog.action === 'Move'
                      ? 'Folder path · leave blank for root'
                      : 'File name'}
                    <input
                      autoFocus
                      name="value"
                      maxLength={256}
                      required={dialog.action === 'Rename'}
                      list={dialog.action === 'Move' ? 'paths' : undefined}
                      defaultValue={
                        dialog.action === 'Move'
                          ? dialog.item.folder
                          : dialog.item.name
                      }
                      onChange={(e) => e.target.setCustomValidity('')}
                      placeholder="Projects/Design"
                    />
                    <datalist id="paths">
                      {folders.map((path) => (
                        <option key={path}>{path}</option>
                      ))}
                    </datalist>
                  </label>
                )}
                <button
                  disabled={!!busy}
                  className={
                    dialog.action === 'Delete forever'
                      ? 'primary danger'
                      : 'primary'
                  }
                >
                  {dialog.action}
                </button>
              </>
            )}
          </form>
        </dialog>
      )}
    </div>
  );
}
