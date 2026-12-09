'use client';
// The notebook: typed and handwritten notes, organised in a folder per chapter and lesson, saved in this browser
// (lib/notes.ts). Opens as a side drawer from a lesson (that lesson's folder) or from a chapter page (every folder).
import { ArrowLeft, ChevronRight, Download, Eraser, FileUp, Folder, Highlighter, Pen, Plus, Trash2, Undo2, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { allNotes, deleteNote, exportNotes, importNotes, newNote, saveNote, type Note, type Point, type Stroke } from '@/lib/notes';

const INKS = ['ink', '#0ecb81', '#f6465d', '#3b82f6', '#f0b90b', '#8b7cff'];
type Tool = 'pen' | 'highlighter' | 'eraser';

// ---------------------------------------------------------------------------------------------------
/** Handwriting canvas. Points are stored relative to the width, so notes keep their shape on any screen. */
function DrawPad({ note, onChange }: { note: Note; onChange: (strokes: Stroke[], height?: number) => void }) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(0);
  const [tool, setTool] = useState<Tool>('pen');
  const [color, setColor] = useState('ink');
  const [size, setSize] = useState(2);
  const [penSeen, setPenSeen] = useState(false);
  const live = useRef<Stroke | null>(null);
  const strokes = useRef<Stroke[]>(note.strokes);
  useEffect(() => { strokes.current = note.strokes; }, [note.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.floor(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const height = Math.round(width * note.height);
  const draw = useCallback(() => {
    const c = canvas.current;
    if (!c || !width) return;
    const dpr = window.devicePixelRatio || 1;
    if (c.width !== width * dpr || c.height !== height * dpr) { c.width = width * dpr; c.height = height * dpr; }
    const ctx = c.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const ink = getComputedStyle(c).color;
    const all = live.current ? [...strokes.current, live.current] : strokes.current;
    for (const s of all) {
      ctx.strokeStyle = s.color === 'ink' ? ink : s.color;
      ctx.globalAlpha = s.tool === 'highlighter' ? 0.32 : 1;
      ctx.lineCap = s.tool === 'highlighter' ? 'butt' : 'round';
      ctx.lineJoin = 'round';
      const pts = s.points;
      if (pts.length === 1) {
        ctx.beginPath(); ctx.arc(pts[0][0] * width, pts[0][1] * width, (s.size * width) / 900, 0, Math.PI * 2); ctx.fillStyle = ctx.strokeStyle; ctx.fill();
        continue;
      }
      for (let i = 1; i < pts.length; i++) {
        const [x0, y0] = pts[i - 1], [x1, y1, p] = pts[i];
        const base = s.tool === 'highlighter' ? s.size * 6 : s.size;
        ctx.lineWidth = Math.max(0.6, (base * width) / 450) * (s.tool === 'pen' ? 0.55 + p * 0.9 : 1);
        ctx.beginPath(); ctx.moveTo(x0 * width, y0 * width); ctx.lineTo(x1 * width, y1 * width); ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }, [width, height]);
  useEffect(() => { draw(); }, [draw, note.strokes]);

  const at = (e: React.PointerEvent): Point => {
    const r = canvas.current!.getBoundingClientRect();
    return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.width, e.pressure > 0 && e.pointerType === 'pen' ? e.pressure : 0.5];
  };
  const erase = (pt: Point) => {
    const rad = 0.018;
    const keep = strokes.current.filter((s) => !s.points.some(([x, y]) => (x - pt[0]) ** 2 + (y - pt[1]) ** 2 < rad * rad));
    if (keep.length !== strokes.current.length) { strokes.current = keep; draw(); onChange(keep); }
  };
  const down = (e: React.PointerEvent) => {
    if (e.pointerType === 'pen' && !penSeen) setPenSeen(true);
    if (e.pointerType === 'touch' && penSeen) return; // a stylus was used: fingers and palms scroll instead of drawing
    e.preventDefault();
    canvas.current!.setPointerCapture(e.pointerId);
    if (tool === 'eraser' || e.button === 5) { erase(at(e)); live.current = { tool: 'pen', color: 'erase', size: 0, points: [] }; return; }
    live.current = { tool, color: tool === 'highlighter' && color === 'ink' ? '#f0b90b' : color, size, points: [at(e)] };
    draw();
  };
  const move = (e: React.PointerEvent) => {
    if (!live.current) return;
    if (live.current.color === 'erase') { erase(at(e)); return; }
    const evs = (e.nativeEvent as PointerEvent).getCoalescedEvents?.() ?? [e.nativeEvent];
    for (const ev of evs) {
      const r = canvas.current!.getBoundingClientRect();
      live.current.points.push([(ev.clientX - r.left) / r.width, (ev.clientY - r.top) / r.width, ev.pressure > 0 && ev.pointerType === 'pen' ? ev.pressure : 0.5]);
    }
    draw();
  };
  const up = () => {
    const s = live.current;
    live.current = null;
    if (!s || s.color === 'erase' || !s.points.length) return;
    s.points = s.points.map(([x, y, p]) => [Math.round(x * 10000) / 10000, Math.round(y * 10000) / 10000, Math.round(p * 100) / 100] as Point);
    strokes.current = [...strokes.current, s];
    onChange(strokes.current);
  };

  return (
    <div className="np-pad">
      <div className="np-tools" role="toolbar" aria-label="Drawing tools">
        <button className={tool === 'pen' ? 'on' : ''} onClick={() => setTool('pen')} aria-label="Pen" title="Pen"><Pen size={16} /></button>
        <button className={tool === 'highlighter' ? 'on' : ''} onClick={() => setTool('highlighter')} aria-label="Highlighter" title="Highlighter"><Highlighter size={16} /></button>
        <button className={tool === 'eraser' ? 'on' : ''} onClick={() => setTool('eraser')} aria-label="Eraser" title="Eraser: touch a stroke to remove it"><Eraser size={16} /></button>
        <span className="np-sep" />
        {INKS.map((c) => (
          <button key={c} className={`np-ink ${color === c ? 'on' : ''}`} onClick={() => { setColor(c); if (tool === 'eraser') setTool('pen'); }} aria-label={c === 'ink' ? 'Default ink' : `Ink ${c}`} style={{ ['--ink' as string]: c === 'ink' ? 'currentColor' : c }} />
        ))}
        <span className="np-sep" />
        {[1, 2, 4].map((s) => <button key={s} className={`np-size ${size === s ? 'on' : ''}`} onClick={() => setSize(s)} aria-label={`Line ${s}`}><i style={{ width: 2 + s * 2, height: 2 + s * 2 }} /></button>)}
        <span className="np-sep" />
        <button onClick={() => { strokes.current = strokes.current.slice(0, -1); draw(); onChange(strokes.current); }} disabled={!note.strokes.length} aria-label="Undo" title="Undo"><Undo2 size={16} /></button>
        <button onClick={() => { if (window.confirm('Clear the whole drawing?')) { strokes.current = []; draw(); onChange([]); } }} disabled={!note.strokes.length} aria-label="Clear drawing" title="Clear drawing"><Trash2 size={16} /></button>
      </div>
      <div ref={wrap} className={`np-paper ${penSeen ? 'pen-mode' : ''}`}>
        <canvas ref={canvas} style={{ width, height }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={(e) => { if (e.buttons === 0) up(); }} aria-label="Drawing area" />
      </div>
      <div className="np-pad-foot">
        <span className="muted small">{penSeen ? 'Stylus detected: write with the pen, scroll with your finger.' : 'Draw with a finger, mouse or stylus.'}</span>
        <button className="link-btn" onClick={() => onChange(strokes.current, Math.min(note.height + 0.6, 12))}><Plus size={14} /> More space</button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------
function Editor({ note, onSave, onDelete, onBack }: { note: Note; onSave: (n: Note) => void; onDelete: () => void; onBack: () => void }) {
  const [n, setN] = useState(note);
  const [mode, setMode] = useState<'type' | 'draw'>(note.strokes.length && !note.text ? 'draw' : 'type');
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const latest = useRef(n);
  const change = (patch: Partial<Note>) => {
    const next = { ...latest.current, ...patch, updated: Date.now() };
    latest.current = next;
    setN(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => onSave(latest.current), 500);
  };
  useEffect(() => () => { clearTimeout(timer.current); if (latest.current !== note) onSave(latest.current); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="np-editor">
      <div className="np-editor-top">
        <button className="icon-btn" onClick={onBack} aria-label="Back to the folder"><ArrowLeft size={18} /></button>
        <input className="np-title" value={n.title} onChange={(e) => change({ title: e.target.value })} placeholder="Untitled note" aria-label="Note title" />
        <button className="icon-btn" onClick={() => { if (window.confirm('Delete this note?')) onDelete(); }} aria-label="Delete note" title="Delete note"><Trash2 size={18} /></button>
      </div>
      <div className="seg np-mode" role="tablist">
        <button role="tab" aria-selected={mode === 'type'} className={mode === 'type' ? 'on' : ''} onClick={() => setMode('type')}>Type</button>
        <button role="tab" aria-selected={mode === 'draw'} className={mode === 'draw' ? 'on' : ''} onClick={() => setMode('draw')}>Handwrite</button>
      </div>
      {mode === 'type'
        ? <textarea className="np-text" value={n.text} onChange={(e) => change({ text: e.target.value })} placeholder="Write your notes… (saved automatically)" autoFocus />
        : <DrawPad note={n} onChange={(strokes, height) => change(height ? { strokes, height } : { strokes })} />}
      <p className="muted small np-saved">Saved on this device · {new Date(n.updated).toLocaleString()}</p>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------
/** The notebook drawer. With `folder`, it opens that lesson's folder; otherwise it lists every folder (optionally one chapter's). */
export default function Notebook({ open, onClose, folder, folderLabel, chapterId, chapterTitle }: { open: boolean; onClose: () => void; folder?: string; folderLabel?: string; chapterId?: string; chapterTitle?: string }) {
  const [notes, setNotes] = useState<Note[] | null>(null);
  const [view, setView] = useState<{ folder: string; label: string } | null>(folder ? { folder, label: folderLabel ?? folder } : null);
  const [editing, setEditing] = useState<Note | null>(null);
  const [msg, setMsg] = useState('');
  const fileIn = useRef<HTMLInputElement>(null);
  const reload = useCallback(() => allNotes().then(setNotes).catch(() => setNotes([])), []);
  useEffect(() => { if (open) { reload(); setView(folder ? { folder, label: folderLabel ?? folder } : null); setEditing(null); setMsg(''); } }, [open, folder, folderLabel, reload]);
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape' && !editing) onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [open, editing, onClose]);

  const folders = useMemo(() => {
    const m = new Map<string, { label: string; count: number; updated: number }>();
    for (const n of notes ?? []) {
      if (chapterId && !n.folder.startsWith(chapterId)) continue;
      const f = m.get(n.folder) ?? { label: n.folderLabel, count: 0, updated: 0 };
      f.count++; f.updated = Math.max(f.updated, n.updated);
      m.set(n.folder, f);
    }
    if (chapterId && !m.has(chapterId)) m.set(chapterId, { label: `${chapterTitle ?? chapterId} › General notes`, count: 0, updated: 0 });
    return [...m.entries()].sort((a, b) => a[1].label.localeCompare(b[1].label));
  }, [notes, chapterId, chapterTitle]);

  const save = async (n: Note) => { await saveNote(n); reload(); };
  const create = async () => { if (!view) return; const n = newNote(view.folder, view.label); await saveNote(n); await reload(); setEditing(n); };
  const doExport = async () => {
    const url = URL.createObjectURL(await exportNotes());
    const a = document.createElement('a');
    a.href = url; a.download = `finance-notes-${new Date().toISOString().slice(0, 10)}.json`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const doImport = async (f: File | undefined) => {
    if (!f) return;
    try { const r = await importNotes(f); setMsg(`Imported: ${r.added} new, ${r.updated} updated${r.skipped ? `, ${r.skipped} unchanged` : ''}.`); reload(); }
    catch (e) { setMsg((e as Error).message || 'Could not read that file.'); }
  };

  if (!open || typeof document === 'undefined') return null;
  const inFolder = view ? (notes ?? []).filter((n) => n.folder === view.folder) : [];
  return createPortal(
    <div className="np-back" onClick={() => !editing && onClose()}>
      <aside className="np-drawer" role="dialog" aria-modal="true" aria-label="Notes" onClick={(e) => e.stopPropagation()}>
        <div className="np-head">
          <b>Notes</b>
          <span className="np-actions">
            <button className="link-btn" onClick={doExport} title="Download every note as a file, to move them to another device"><Download size={14} /> Export</button>
            <button className="link-btn" onClick={() => fileIn.current?.click()} title="Add notes from an exported file"><FileUp size={14} /> Import</button>
            <input ref={fileIn} type="file" accept="application/json,.json" hidden onChange={(e) => { doImport(e.target.files?.[0]); e.target.value = ''; }} />
            <button className="icon-btn" onClick={onClose} aria-label="Close notes"><X size={18} /></button>
          </span>
        </div>
        {msg && <p className="np-msg">{msg}</p>}
        <div className="np-body">
          {editing ? (
            <Editor key={editing.id} note={editing} onSave={save} onDelete={async () => { await deleteNote(editing.id); setEditing(null); reload(); }} onBack={() => { setEditing(null); reload(); }} />
          ) : view ? (
            <>
              <div className="np-crumb">
                {!folder && <button className="icon-btn" onClick={() => setView(null)} aria-label="All folders"><ArrowLeft size={16} /></button>}
                <Folder size={16} /> <span>{view.label}</span>
              </div>
              <button className="btn3d btn-primary block np-new" onClick={create}><Plus size={16} /> New note</button>
              {!inFolder.length && <p className="muted small">No notes here yet. Notes stay on this device; use Export to move them.</p>}
              <ul className="np-list">
                {inFolder.map((n) => (
                  <li key={n.id}><button onClick={() => setEditing(n)}>
                    <b>{n.title || 'Untitled note'}</b>
                    <span>{n.text ? n.text.slice(0, 90) : n.strokes.length ? 'Handwritten note' : 'Empty'}</span>
                    <small>{new Date(n.updated).toLocaleDateString()}</small>
                  </button></li>
                ))}
              </ul>
              {folder && <button className="link-btn np-all" onClick={() => setView(null)}>All folders <ChevronRight size={14} /></button>}
            </>
          ) : (
            <>
              <p className="muted small">One folder per lesson. Open a lesson and tap Notes to write in its folder.</p>
              {notes === null ? <p className="muted">Loading…</p> : !folders.length ? <p className="muted">No notes yet.</p> : (
                <ul className="np-folders">
                  {folders.map(([f, info]) => (
                    <li key={f}><button onClick={() => setView({ folder: f, label: info.label })}>
                      <Folder size={16} /><span>{info.label}</span><small>{info.count}</small><ChevronRight size={14} />
                    </button></li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
      </aside>
    </div>,
    document.body,
  );
}
