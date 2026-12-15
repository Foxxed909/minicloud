'use client';

import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Cloud,
  CloudUpload,
  HardDrive,
  KeyRound,
  LockKeyhole,
  Eye,
  EyeOff,
  Mail,
  ShieldCheck,
} from 'lucide-react';
import { createStorageClient } from '@/lib/supabase';
import { exists, unlock } from '@/lib/vault.mjs';
import { cloud, type Drive } from '@/lib/drive';
import Workspace from './workspace';

import { forget, idleLimit, remaining, touch } from '@/lib/session';
import { Brand } from './brand';

import { useDriveTheme } from './theme';
import { Sky } from './sky';

function Secret({
  title,
  name,
  creating,
  disabled,
}: {
  title: string;
  name: string;
  creating: boolean;
  disabled: boolean;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="field">
      <label htmlFor={name}>{title}</label>
      <div className="entry">
        <LockKeyhole size={17} />
        <input
          name={name}
          id={name}
          required
          disabled={disabled}
          type={visible ? 'text' : 'password'}
          minLength={creating && name === 'password' ? 12 : 1}
          autoComplete={creating ? 'new-password' : 'current-password'}
          placeholder={
            name === 'confirm'
              ? 'Repeat to confirm'
              : creating
                ? 'At least 12 characters'
                : 'Enter your ' + title.toLowerCase()
          }
        />
        <button
          type="button"
          aria-label={(visible ? 'Hide ' : 'Show ') + title.toLowerCase()}
          onClick={() => setVisible(!visible)}
        >
          {visible ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      </div>
    </div>
  );
}

export default function Home() {
  const { light, toggle } = useDriveTheme();
  const [client] = useState(createStorageClient);
  const [remote, setRemote] = useState(!!client);
  const [drive, setDrive] = useState<Drive>();
  const [hasVault, setHasVault] = useState<boolean>();
  const [backup, setBackup] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [register, setRegister] = useState(false);
  const [sent, setSent] = useState(false);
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
    if (!client) return;
    let cancelled = false;
    const sub = client.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') {
        cancelled = true;
        setBusy(false);
        forget();
        setDrive((current) => (current?.local ? current : undefined));
      }
    });
    async function resume() {
      if (!client || !(remaining() > 0)) return;
      setBusy(true);
      try {
        const { data, error } = await client.auth.getUser();
        if (!cancelled && !error && data.user && remaining() > 0)
          setDrive(cloud(client, data.user.id));
      } catch {
        if (!cancelled)
          setError(
            'Could not reconnect. Check your connection or sign in again.',
          );
      } finally {
        if (!cancelled) setBusy(false);
      }
    }
    void resume();
    return () => {
      cancelled = true;
      sub.data.subscription.unsubscribe();
    };
  }, [client]);

  function lock() {
    drive?.close();
    setDrive(undefined);
    setBackup(null);
    setRegister(false);
    setSent(false);
    setEmail('');
    setError('');
  }

  useEffect(() => {
    if (!drive) return;
    let timer: ReturnType<typeof setTimeout>;
    let localDeadline = Date.now() + idleLimit;
    const check = (activity = false) => {
      const left = drive.local ? localDeadline - Date.now() : remaining();
      if (!(left > 0)) {
        lock();
        return;
      }
      if (activity) {
        if (drive.local) localDeadline = Date.now() + idleLimit;
        else touch();
      }
      clearTimeout(timer);
      timer = setTimeout(() => check(), activity ? idleLimit : left);
    };
    const reset = () => check(true);
    const wake = () => check();
    const events = ['keydown', 'pointerdown', 'wheel', 'touchstart'];
    check();
    events.forEach((event) => window.addEventListener(event, reset));
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('pageshow', wake);
    return () => {
      clearTimeout(timer);
      events.forEach((event) => window.removeEventListener(event, reset));
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('pageshow', wake);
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
        if (register) {
          if (password !== form.get('confirm')) {
            setError('Passwords do not match.');
            return;
          }
          const { error } = await client.auth.signUp({
            email: email.trim(),
            password,
            options: {
              emailRedirectTo:
                process.env.NEXT_PUBLIC_MINICLOUD_SITE_URL ||
                'https://minicloud-nine.vercel.app/',
            },
          });
          if (error) {
            setError(
              'Setup failed. Use the authorized email, or sign in if you already registered.',
            );
            return;
          }
          setRegister(false);
          setSent(true);
          return;
        }
        const { data, error } = await client.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error || !data.user) {
          setError(
            error?.code === 'email_not_confirmed'
              ? 'Confirm your email first, then return here to sign in.'
              : error?.code === 'invalid_credentials'
                ? 'Email or password is incorrect. Use your cloud account, not your device passphrase.'
                : 'Could not sign in. Check your connection and try again.',
          );
          return;
        }
        touch();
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
    <main className={light ? 'landing day' : 'landing night'}>
      <section className="welcome">
        <div className="authBar">
          <Brand />
          {toggle}
        </div>
        <Sky />
        <div className="login">
          <h1>
            {remote
              ? register
                ? 'Create account'
                : sent
                  ? 'Check your email'
                  : 'Welcome back'
              : backup
                ? 'Restore your vault'
                : hasVault
                  ? 'Unlock your vault'
                  : 'Create your vault'}
          </h1>
          <p aria-live="polite">
            {remote
              ? register
                ? 'Use the email invited to this private cloud.'
                : sent
                  ? 'Confirm your address, then sign in here.'
                  : 'Sign in to your private cloud.'
              : backup
                ? backup.name
                : hasVault
                  ? 'Unlock the files saved in this browser.'
                  : 'Files stay in this browser. Save a backup before switching devices.'}
          </p>
          {client && (
            <div className="switch">
              <button
                disabled={busy}
                aria-pressed={remote}
                onClick={() => {
                  setRemote(true);
                  setRegister(false);
                  setSent(false);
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
                  setRegister(false);
                  setSent(false);
                  setError('');
                }}
              >
                <HardDrive size={16} /> Device
              </button>
            </div>
          )}
          <form
            method="post"
            key={String(remote) + String(!!backup) + String(register)}
            onSubmit={submit}
          >
            {remote && (
              <div className="field">
                <label htmlFor="email">Email</label>
                <div className="entry">
                  <Mail size={18} />
                  <input
                    placeholder="you@example.com"
                    id="email"
                    type="email"
                    required
                    autoComplete="username"
                    autoCapitalize="none"
                    spellCheck={false}
                    value={email}
                    disabled={busy}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
              </div>
            )}
            <Secret
              title={remote ? 'Password' : 'Passphrase'}
              name="password"
              creating={creating || register}
              disabled={busy}
            />
            {(creating || register) && (
              <Secret
                title={register ? 'Confirm password' : 'Confirm passphrase'}
                name="confirm"
                creating
                disabled={busy}
              />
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
                  ? register
                    ? 'Send confirmation email'
                    : 'Sign in'
                  : backup
                    ? 'Restore backup'
                    : hasVault === undefined
                      ? 'Checking storage…'
                      : creating
                        ? 'Create vault'
                        : 'Unlock vault'}{' '}
              <ArrowRight size={18} />
            </button>
          </form>
          {remote &&
            !sent &&
            process.env.NEXT_PUBLIC_MINICLOUD_SETUP === 'enabled' && (
              <button
                type="button"
                className="import"
                disabled={busy}
                onClick={() => {
                  setRegister(!register);
                  setError('');
                  setSent(false);
                }}
              >
                {register ? 'Back to sign in' : 'Create account'}
              </button>
            )}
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
    </main>
  );
}
