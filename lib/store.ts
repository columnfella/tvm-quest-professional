'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CourseIndex } from './course';
import { apply, dayKey, diff, hydrate, initialState, isEmpty, merge, type GameState } from './state';

export type { GameState, LessonProgress, Settings } from './state';
export { dayKey, initialState } from './state';

/** Records a finished lesson: marks it done and keeps the best score. */
export function recordLesson(s: GameState, id: string, acc: number): GameState {
  const prev = s.lessons[id];
  const stars = acc >= 0.9 ? 3 : acc >= 0.7 ? 2 : 1; // kept for compatibility with saved progress
  return completeDay({
    ...s,
    lessons: { ...s.lessons, [id]: { done: true, stars: Math.max(prev?.stars ?? 0, stars), bestAcc: Math.max(prev?.bestAcc ?? 0, acc), plays: (prev?.plays ?? 0) + 1 } },
  });
}

function rollDay(s: GameState): GameState {
  const t = dayKey();
  return s.today === t ? s : { ...s, today: t, todayXp: 0 };
}

export function completeDay(s: GameState): GameState {
  const t = dayKey();
  if (s.lastDay === t) return s;
  const y = new Date();
  y.setDate(y.getDate() - 1);
  return { ...s, streak: s.lastDay === dayKey(y) ? s.streak + 1 : 1, lastDay: t };
}

// ---------- profile (server account) ----------
export type Profile = { name: string; avatar: string; token: string; key?: string };
/** Name the account is stored under on the server (differs from the shown name after a moderator rename). */
const apiName = (p: Profile) => p.key ?? p.name;
type MeReply = { state?: Partial<GameState>; user?: { name: string }; notice?: string | null; mustRename?: boolean };

async function post<T>(url: string, data: unknown): Promise<{ ok: boolean; status: number; data: T }> {
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
  return { ok: res.ok, status: res.status, data: (await res.json().catch(() => ({}))) as T };
}

/** 'loading' until we know whether the saved account still exists; 'wiped' = the server no longer has it. */
export type AuthStatus = 'loading' | 'guest' | 'wiped' | 'in';

// ---------- hook ----------
export function useGame(course: CourseIndex) {
  const KEY = `quest-${course.id}-state`;
  const PKEY = `quest-${course.id}-profile`;
  const BKEY = `quest-${course.id}-base`; // last state agreed with the server (see lib/state.ts)

  const [state, setState] = useState<GameState>(initialState);
  const [ready, setReady] = useState(false);
  const [profile, setProfileState] = useState<Profile | null>(null);
  const [auth, setAuth] = useState<AuthStatus>('loading');
  const [notice, setNotice] = useState<string | null>(null); // message from the site owner
  const [mustRename, setMustRename] = useState(false);
  // ---- cross-device sync (algorithm in lib/state.ts) ----
  const stateRef = useRef<GameState>(state); // latest state, readable from async callbacks
  stateRef.current = state;
  const profileRef = useRef<Profile | null>(null);
  profileRef.current = profile;
  const baseRef = useRef<GameState | null>(null); // last state this device and the server agreed on
  const inflight = useRef(false);
  const dirty = useRef(false); // something changed while a request was running
  const resetPending = useRef(false);
  const avatarSent = useRef<string | null>(null);
  const syncTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Bumped whenever this device takes a new copy from the server (a save's reply, a sign-in, a recovery). A pull
  // that started before such a change must not overwrite it with its older copy.
  const epoch = useRef(0);

  const store = useMemo(() => ({
    loadProfile(): Profile | null {
      try {
        const p = JSON.parse(localStorage.getItem(PKEY) || 'null') as Profile | null;
        return p && typeof p.name === 'string' && typeof p.token === 'string' ? p : null;
      } catch { return null; }
    },
    hasProfile: () => { try { return !!localStorage.getItem(PKEY); } catch { return false; } },
    saveProfile(p: Profile | null) {
      try {
        if (p) localStorage.setItem(PKEY, JSON.stringify(p));
        else { localStorage.removeItem(PKEY); localStorage.removeItem(KEY); localStorage.removeItem(BKEY); }
      } catch { /* storage unavailable */ }
    },
    // The device's progress, the copy it last agreed on with the server and a pending reset are saved together as
    // one record, so they always match. (Saved separately, two open tabs could leave one tab's progress next to the
    // other tab's agreed copy, and the next sync would then re-send or undo progress.)
    load(): { state: GameState; base: GameState | null; reset: boolean } {
      try {
        const v = JSON.parse(localStorage.getItem(KEY) || 'null');
        if (v && v.v === 2) return { state: hydrate(v.state), base: v.base ? hydrate(v.base) : null, reset: v.reset === true };
        const b = localStorage.getItem(BKEY); // older versions kept the agreed copy under its own key
        return { state: hydrate(v), base: b ? hydrate(JSON.parse(b)) : null, reset: false };
      } catch { return { state: initialState(), base: null, reset: false }; }
    },
    save(state: GameState, base: GameState | null, reset: boolean) {
      try {
        localStorage.setItem(KEY, JSON.stringify({ v: 2, state, base, reset }));
        localStorage.removeItem(BKEY);
      } catch { /* storage unavailable */ }
    },
  }), [KEY, PKEY, BKEY]);

  const persist = useCallback(() => store.save(stateRef.current, baseRef.current, resetPending.current), [store]);
  const setBase = useCallback((s: GameState | null) => { baseRef.current = s; persist(); }, [persist]);

  const wipe = useCallback((why: AuthStatus) => {
    store.saveProfile(null);
    baseRef.current = null;
    setProfileState(null);
    setState(initialState());
    setAuth(why);
  }, [store]);

  const schedulePush = useRef<(delay?: number) => void>(() => {});

  // The server answered "no such account" (its storage was reset, or it isn't persistent). Signing out would throw
  // this device's progress away, so instead re-create the account under the same name and upload the local copy.
  // Only if someone else has taken the name meanwhile does the device fall back to the start screen.
  const recovering = useRef<Promise<boolean> | null>(null);
  const recover = useCallback((): Promise<boolean> => {
    const p = profileRef.current;
    if (!p) return Promise.resolve(false);
    recovering.current ??= (async () => {
      try {
        const r = await post<{ token?: string; error?: string }>('/api/register', { name: p.name });
        if (profileRef.current?.token !== p.token) return false; // signed in elsewhere meanwhile
        if (r.ok && r.data.token) {
          const np: Profile = { name: p.name, avatar: p.avatar, token: r.data.token };
          store.saveProfile(np);
          profileRef.current = np;
          setProfileState(np);
          epoch.current++;
          setBase(null); // no common copy yet: the next sync joins the (empty) server copy with this device's
          schedulePush.current(100);
          return true;
        }
        if (r.status === 409) wipe('wiped');
        return false;
      } catch { return false; /* offline: retried on the next sync */ } finally {
        recovering.current = null;
      }
    })();
    return recovering.current;
  }, [store, setBase, wipe]);

  /** Takes the server's copy, keeping whatever this device changed since the last agreement on top of it. */
  const adopt = useCallback((remote: GameState) => {
    const local = stateRef.current;
    const next = rollDay(baseRef.current ? apply(remote, diff(baseRef.current, local)) : merge(remote, local));
    setBase(remote);
    if (JSON.stringify(next) !== JSON.stringify(local)) { stateRef.current = next; setState(next); }
    if (!isEmpty(diff(remote, next))) schedulePush.current(300); // this device has progress the server lacks
  }, [setBase]);

  /** Fetches the server's copy and adopts it. Skipped while a save is running (its reply carries the same). */
  const pull = useCallback(async () => {
    const p = profileRef.current;
    if (!p || inflight.current) return;
    const started = epoch.current;
    try {
      const r = await post<MeReply>('/api/me', { name: apiName(p), token: p.token });
      if (profileRef.current?.token !== p.token || apiName(profileRef.current) !== apiName(p) || inflight.current) return;
      if (epoch.current !== started) return; // a save finished meanwhile: its reply is newer than this one
      if (r.status === 404) return void recover();
      if (!r.ok) return;
      adopt(r.data.state ? hydrate(r.data.state) : { ...initialState(), today: stateRef.current.today });
    } catch { /* offline */ }
  }, [adopt, recover]);

  /** Sends what changed since the last agreement and adopts the merged reply. One request at a time. */
  const push = useCallback(async () => {
    const p = profileRef.current;
    if (!p) return;
    if (inflight.current) { dirty.current = true; return; }
    if (!baseRef.current) return void pull(); // first sync on this device: pull (join), which then pushes
    const sent = stateRef.current;
    const delta = resetPending.current ? { reset: sent } : diff(baseRef.current, sent);
    if (isEmpty(delta) && avatarSent.current === p.avatar) return;
    inflight.current = true;
    dirty.current = false;
    const wasReset = resetPending.current;
    try {
      const r = await post<{ state?: unknown }>('/api/sync', { name: apiName(p), token: p.token, avatar: p.avatar, delta });
      if (profileRef.current?.token !== p.token || apiName(profileRef.current) !== apiName(p)) return;
      if (r.status === 404) return void recover();
      if (!r.ok || !r.data.state) return; // server error: retried on the next change or tick
      if (wasReset) resetPending.current = false;
      epoch.current++;
      avatarSent.current = p.avatar;
      const merged = hydrate(r.data.state);
      const now = stateRef.current;
      const next = rollDay(apply(merged, diff(sent, now))); // re-apply what changed during the request
      setBase(merged);
      if (JSON.stringify(next) !== JSON.stringify(now)) { stateRef.current = next; setState(next); }
      if (!isEmpty(diff(merged, next))) dirty.current = true;
    } catch { /* offline: retried later */ } finally {
      inflight.current = false;
      if (dirty.current) schedulePush.current(400);
    }
  }, [pull, setBase, recover]);

  schedulePush.current = (delay = 1200) => {
    if (syncTimer.current) clearTimeout(syncTimer.current);
    syncTimer.current = setTimeout(() => { syncTimer.current = null; void push(); }, delay);
  };

  useEffect(() => {
    const had = store.hasProfile();
    const p = store.loadProfile();
    if (!p) {
      if (had) wipe('wiped'); else setAuth('guest');
      setReady(true);
      return;
    }
    const saved = store.load();
    const local = rollDay(saved.state);
    baseRef.current = saved.base;
    resetPending.current = saved.reset; // a "Reset progress" made offline is still sent
    stateRef.current = local;
    profileRef.current = p;
    setProfileState(p);
    setState(local);
    setReady(true);
    // confirm the account still exists on the server and merge in progress from the player's other devices
    post<MeReply>('/api/me', { name: apiName(p), token: p.token })
      .then((r) => {
        if (r.status === 404) { setAuth('in'); return void recover(); }
        if (r.ok) {
          adopt(r.data.state ? hydrate(r.data.state) : { ...initialState(), today: local.today });
          // the shown name was changed on the server (moderation): show it, keep using the stored key
          if (r.data.user && r.data.user.name !== p.name) {
            const np: Profile = { ...p, name: r.data.user.name, key: apiName(p) };
            store.saveProfile(np);
            setProfileState(np);
          }
          setNotice(r.data.notice || null);
          setMustRename(!!r.data.mustRename);
        }
        setAuth('in');
      })
      .catch(() => setAuth('in')); // offline: keep playing locally
  }, [store, wipe, adopt, recover]);

  useEffect(() => {
    const id = setInterval(() => {
      setState((s) => rollDay(s));
    }, 30_000);
    return () => clearInterval(id);
  }, []);

  // Pick up progress from the player's other devices: every 15 s while visible, and right away when the tab
  // comes back into view, the window gets focus, or the connection returns (which also retries failed saves).
  useEffect(() => {
    if (!profile) return;
    const refresh = () => {
      if (document.visibilityState !== 'visible') return;
      if (baseRef.current && !isEmpty(diff(baseRef.current, stateRef.current))) void push(); // unsaved changes first
      else void pull();
    };
    const id = setInterval(refresh, 15_000);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('focus', refresh);
    window.addEventListener('online', refresh);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('online', refresh);
    };
  }, [profile, pull, push]);

  // every change is saved on the device at once and sent to the server shortly after (batched)
  useEffect(() => {
    if (!ready || !profile) return;
    store.save(state, baseRef.current, resetPending.current);
    if (!baseRef.current) return; // the first pull sets the base, then pushes
    if (resetPending.current || !isEmpty(diff(baseRef.current, state)) || avatarSent.current !== profile.avatar) schedulePush.current();
  }, [state, ready, profile, store]);

  const register = useCallback(async (name: string): Promise<string | null> => {
    const avatar = '';
    try {
      const r = await post<{ token?: string; error?: string }>('/api/register', { name });
      if (!r.ok || !r.data.token) return r.data.error ?? 'Something went wrong';
      const p: Profile = { name: name.trim(), avatar, token: r.data.token };
      const fresh = initialState();
      store.saveProfile(p);
      epoch.current++;
      stateRef.current = fresh;
      setBase(fresh);
      avatarSent.current = avatar;
      setState(fresh);
      setProfileState(p);
      setAuth('in');
      return null;
    } catch {
      return 'Cannot reach the server';
    }
  }, [store, setBase]);

  /** Signs this device in to the account that created a link code (from another device). */
  const linkDevice = useCallback(async (code: string): Promise<string | null> => {
    try {
      const r = await post<{ token?: string; key?: string; user?: { name: string; avatar: string }; state?: Partial<GameState>; error?: string }>('/api/link/claim', { code });
      if (!r.ok || !r.data.token || !r.data.user) return r.data.error ?? 'Something went wrong';
      const p: Profile = { name: r.data.user.name, avatar: r.data.user.avatar, token: r.data.token };
      if (r.data.key && r.data.key !== r.data.user.name.toLowerCase()) p.key = r.data.key;
      const st = rollDay(hydrate(r.data.state));
      store.saveProfile(p);
      epoch.current++;
      stateRef.current = st;
      setBase(hydrate(r.data.state));
      avatarSent.current = p.avatar;
      setState(st);
      setProfileState(p);
      setAuth('in');
      return null;
    } catch {
      return 'Cannot reach the server';
    }
  }, [store, setBase]);

  /** Creates a one-time code (valid 10 minutes) that lets another device sign in to this account. */
  const createLink = useCallback(async (): Promise<{ code: string; expiresAt: number } | { error: string }> => {
    if (!profile) return { error: 'Not signed in' };
    try {
      const r = await post<{ code?: string; expiresAt?: number; error?: string }>('/api/link', { name: apiName(profile), token: profile.token });
      if (r.status === 404) return { error: (await recover()) ? 'Reconnected to the server. Try again.' : 'Cannot reach your account on the server' };
      if (!r.ok || !r.data.code || !r.data.expiresAt) return { error: r.data.error ?? 'Something went wrong' };
      return { code: r.data.code, expiresAt: r.data.expiresAt };
    } catch {
      return { error: 'Cannot reach the server' };
    }
  }, [profile, recover]);

  /** Renames the account; progress and token stay the same. */
  const rename = useCallback(async (newName: string): Promise<string | null> => {
    if (!profile) return 'Not signed in';
    if (syncTimer.current) clearTimeout(syncTimer.current); // a queued save would still use the old name
    try {
      const r = await post<{ user?: { name: string }; error?: string }>('/api/rename', { name: apiName(profile), token: profile.token, newName: newName.trim() });
      if (r.status === 404) return (await recover()) ? 'Reconnected to the server. Try again.' : 'Cannot reach your account on the server';
      if (!r.ok || !r.data.user) return r.data.error ?? 'Something went wrong';
      const np: Profile = { name: r.data.user.name, avatar: profile.avatar, token: profile.token };
      store.saveProfile(np);
      profileRef.current = np;
      setProfileState(np);
      setMustRename(false);
      schedulePush.current(300);
      return null;
    } catch {
      return 'Cannot reach the server';
    }
  }, [profile, store, recover]);

  /** Marks the site owner's notice as seen. */
  const ackNotice = useCallback(() => {
    setNotice(null);
    if (profile) post('/api/notice', { name: apiName(profile), token: profile.token }).catch(() => { /* retried next load */ });
  }, [profile]);

  const update = useCallback((fn: (s: GameState) => GameState) => setState(fn), []);
  const reset = useCallback(() => { resetPending.current = true; setState((s) => ({ ...initialState(), settings: s.settings })); }, []);

  return { state, ready, update, reset, profile, auth, register, linkDevice, createLink, rename, notice, mustRename, ackNotice };
}

export type Game = ReturnType<typeof useGame>;
