'use client';
import { useEffect, useRef, useState } from 'react';
import { useCourse } from '@/lib/course';
import { NAME_MAX, validateName } from '@/lib/username';
import { CodeField } from './Link';
import { Btn, initials } from './ui';

export default function Onboarding({ wiped, register, linkDevice, initialCode }: {
  wiped: boolean;
  register: (name: string) => Promise<string | null>;
  linkDevice: (code: string) => Promise<string | null>;
  initialCode?: string | null; // from a scanned QR (/?link=CODE)
}) {
  const course = useCourse();
  const [name, setName] = useState('');
  const [serverErr, setServerErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<'new' | 'code'>(initialCode ? 'code' : 'new');
  const [code, setCode] = useState(initialCode ?? '');
  const localErr = name.trim() ? validateName(name) : null;
  const err = localErr ?? serverErr;

  const claim = async () => {
    if (busy || code.length !== 6) return;
    setBusy(true);
    setServerErr(null);
    const r = await linkDevice(code);
    setBusy(false);
    if (r) setServerErr(r);
  };
  // a scanned QR brings the code in the URL: sign in right away
  const auto = useRef(false);
  useEffect(() => {
    if (auto.current || !initialCode || initialCode.length !== 6) return;
    auto.current = true;
    claim();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === 'code') return claim();
    if (busy || localErr || !name.trim()) return;
    setBusy(true);
    setServerErr(null);
    const r = await register(name);
    setBusy(false);
    if (r) setServerErr(r);
  };

  return (
    <div className="onboard">
      <form className="onboard-card card" onSubmit={submit}>
        <div className="logo">
          <span className="brand-mark lg" aria-hidden>{initials(course.title)}</span>
          <h1>{course.title}</h1>
          {course.subtitle && <p className="muted">{course.subtitle}</p>}
        </div>

        {wiped && (
          <p className="notice">This device&apos;s account is no longer on the server. Create a new profile or sign in with a code.</p>
        )}

        <div className="seg onboard-mode" role="tablist" aria-label="How do you want to start?">
          <button type="button" role="tab" aria-selected={mode === 'new'} className={mode === 'new' ? 'on' : ''} onClick={() => { setMode('new'); setServerErr(null); }}>Create profile</button>
          <button type="button" role="tab" aria-selected={mode === 'code'} className={mode === 'code' ? 'on' : ''} onClick={() => { setMode('code'); setServerErr(null); }}>Sign in with a code</button>
        </div>

        {mode === 'code' ? (
          <div className="stack">
            <label className="field-label">Code from your other device</label>
            <CodeField value={code} onChange={(v) => { setCode(v); setServerErr(null); }} autoFocus={!initialCode} />
            <p className={`field-hint ${serverErr ? 'bad' : ''}`}>{serverErr ?? 'On a device where you are already signed in, open Account → “Use on another device”, or scan its QR code.'}</p>
            <Btn type="submit" variant="primary" block disabled={busy || code.length !== 6}>{busy ? 'Signing in…' : 'Sign in'}</Btn>
          </div>
        ) : (
          <div className="stack">
            <label className="field-label" htmlFor="uname">Display name</label>
            <input
              id="uname"
              className={`text-input ${err ? 'bad' : ''}`}
              value={name}
              maxLength={NAME_MAX}
              autoComplete="off"
              spellCheck={false}
              placeholder="e.g. jane_doe"
              onChange={(e) => { setName(e.target.value.replace(/\s/g, '_')); setServerErr(null); }}
              autoFocus
            />
            <p className={`field-hint ${err ? 'bad' : ''}`}>{err ?? '3–16 letters, numbers or underscores. No password is needed: this browser keeps you signed in.'}</p>
            <Btn type="submit" variant="primary" block disabled={busy || !!localErr || !name.trim()}>
              {busy ? 'Creating…' : 'Continue'}
            </Btn>
          </div>
        )}
      </form>
    </div>
  );
}
