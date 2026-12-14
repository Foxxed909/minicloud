'use client';

import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Cloud,
  CloudUpload,
  HardDrive,
  KeyRound,
  LockKeyhole,
  ShieldCheck,
} from 'lucide-react';
import { createStorageClient } from '@/lib/supabase';
import { exists, unlock } from '@/lib/vault.mjs';
import { cloud, type Drive } from '@/lib/drive';
import Workspace from './workspace';

import { Brand } from './brand';

export default function Home() {
  const [client] = useState(createStorageClient);
  const [remote, setRemote] = useState(!!client);
  const [drive, setDrive] = useState<Drive>();
  const [hasVault, setHasVault] = useState<boolean>();
  const [backup, setBackup] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [email, setEmail] = useState('');

  useEffect(() => {
    if (process.env.NODE_ENV === 'production' && 'serviceWorker' in navigator) {
      void navigator.serviceWorker
        .register(
          '/sw.js?build=' +
            encodeURIComponent(
              document.querySelector<HTMLScriptElement>(
                'script[src*="app/page-"]',
              )?.src ?? 'v1',
            ),
        )
        .catch(() => {});
    }
    exists()
      .then(setHasVault)
      .catch(() => setError('Allow browser storage to use the device vault.'));
    const sub = client?.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT')
        setDrive((current) => (current?.local ? current : undefined));
    });
    return () => sub?.data.subscription.unsubscribe();
  }, [client]);

  function lock() {
    drive?.close();
    setDrive(undefined);
    setBackup(null);
    setEmail('');
    setError('');
  }

  useEffect(() => {
    if (!drive) return;
    let timer: ReturnType<typeof setTimeout>;
    const reset = () => {
      clearTimeout(timer);
      timer = setTimeout(lock, 15 * 60 * 1000);
    };
    const events = ['keydown', 'pointerdown', 'wheel', 'touchstart'];
    reset();
    events.forEach((event) => window.addEventListener(event, reset));
    return () => {
      clearTimeout(timer);
      events.forEach((event) => window.removeEventListener(event, reset));
    };
  }, [drive]);

  const creating = !remote && hasVault === false && !backup;
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = new FormData(e.currentTarget);
    const password = String(form.get('password'));
    setBusy(true);
    setError('');
    try {
      if (remote && client) {
        const { data, error } = await client.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error || !data.user) throw new Error();
        setDrive(cloud(client, data.user.id));
      } else {
        if (creating && password !== form.get('confirm')) {
          setError('The passphrases do not match.');
          return;
        }
        const local = await unlock(password, !hasVault, backup);
        setHasVault(true);
        setDrive(local);
        void navigator.storage?.persist?.().catch(() => {});
      }
    } catch {
      setError(
        remote
          ? 'Sign-in failed. Check your details and connection.'
          : backup
            ? 'Check your passphrase and backup. Nothing was imported.'
            : creating
              ? 'Could not create vault. Check available storage and refresh.'
              : 'Could not unlock. Check your passphrase and try again.',
      );
    } finally {
      setBusy(false);
    }
  }

  if (drive) return <Workspace drive={drive} lock={lock} />;
  return (
    <main className="landing">
      <section className="welcome">
        <Brand />
        <div className="login">
          {client && (
            <div className="switch">
              <button
                disabled={busy}
                aria-pressed={remote}
                onClick={() => {
                  setRemote(true);
                  setError('');
                }}
              >
                <Cloud size={16} /> Cloud
              </button>
              <button
                disabled={busy}
                aria-pressed={!remote}
                onClick={() => {
                  setRemote(false);
                  setError('');
                }}
              >
                <HardDrive size={16} /> Device
              </button>
            </div>
          )}
          <div className="eyebrow">
            <LockKeyhole size={14} />{' '}
            {remote ? 'Private cloud' : 'Encrypted device vault'}
          </div>
          <h1>
            {remote
              ? 'Welcome back'
              : backup
                ? 'Restore your vault'
                : hasVault
                  ? 'Unlock your vault'
                  : 'Create your vault'}
          </h1>
          <p>
            {remote
              ? 'Sign in with your Minicloud account.'
              : backup
                ? backup.name
                : hasVault
                  ? 'Your files are stored in this browser on this device.'
                  : 'Files stay in this browser. Save an encrypted backup before clearing site data or switching devices.'}
          </p>
          <form
            method="post"
            key={String(remote) + String(!!backup)}
            onSubmit={submit}
          >
            {remote && (
              <label>
                Email
                <input
                  type="email"
                  required
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>
            )}
            <label>
              {remote ? 'Password' : 'Passphrase'}
              <input
                name="password"
                type="password"
                required
                minLength={creating ? 12 : 1}
                autoComplete={creating ? 'new-password' : 'current-password'}
                placeholder={
                  creating ? 'At least 12 characters' : '••••••••••••'
                }
              />
            </label>
            {creating && (
              <label>
                Confirm passphrase
                <input
                  name="confirm"
                  type="password"
                  required
                  autoComplete="new-password"
                  placeholder="Repeat your passphrase"
                />
              </label>
            )}
            {creating && (
              <small>
                <KeyRound size={15} /> Keep it safe. Lost passphrases cannot be
                recovered.
              </small>
            )}
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <button
              className="primary"
              disabled={busy || (!remote && hasVault === undefined)}
            >
              {busy
                ? 'Working…'
                : remote
                  ? 'Sign in'
                  : backup
                    ? 'Restore backup'
                    : creating
                      ? 'Create vault'
                      : 'Unlock vault'}{' '}
              <ArrowRight size={18} />
            </button>
          </form>
          {!remote &&
            hasVault === false &&
            (backup ? (
              <button
                disabled={busy}
                onClick={() => {
                  setBackup(null);
                  setError('');
                }}
              >
                Cancel restore
              </button>
            ) : (
              <label className="import">
                <CloudUpload size={17} /> Restore from backup
                <input
                  className="sr"
                  type="file"
                  accept=".minicloud"
                  disabled={busy}
                  onChange={(e) => setBackup(e.target.files?.[0] ?? null)}
                />
              </label>
            ))}
        </div>
        <small>
          <ShieldCheck size={16} /> Locks after 15 minutes of inactivity
        </small>
      </section>
      <section className="art" aria-hidden="true">
        <div className="orbit" />
        <div className="orbit second" />
        <div className="folder">
          <div />
          <i />
          <b />
          <span>
            <Cloud size={76} strokeWidth={1.6} />
          </span>
        </div>
        <div className="caption">
          <span>MINICLOUD &nbsp; / &nbsp; 02</span>
          <h2>Space of your own.</h2>
        </div>
      </section>
    </main>
  );
}
