// Lesson notes, kept in this browser (IndexedDB). Never sent to the server, never wiped by a season reset.
// A note lives in a folder: "<chapterId>/<lessonSlug>" for a lesson, "<chapterId>" for a chapter's general notes.
// Export/Import moves a whole notebook between devices as a .json file.

export type Point = [number, number, number]; // x, y (0–1 of the canvas width) and pen pressure 0–1
export type Stroke = { tool: 'pen' | 'highlighter'; color: string; size: number; points: Point[] };
export type Note = {
  id: string;
  folder: string;
  folderLabel: string; // e.g. "Capital Budgeting › Net present value (NPV)"
  title: string;
  text: string;
  strokes: Stroke[];
  height: number; // drawing area height as a multiple of its width
  created: number;
  updated: number;
};

const DB = 'quest-notes', STORE = 'notes', VERSION = 1;

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' }).createIndex('folder', 'folder');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const r = fn(t.objectStore(STORE));
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

export const allNotes = () => tx<Note[]>('readonly', (s) => s.getAll()).then((ns) => ns.sort((a, b) => b.updated - a.updated));
export const saveNote = (n: Note) => tx('readwrite', (s) => s.put(n));
export const deleteNote = (id: string) => tx('readwrite', (s) => s.delete(id));

export function newNote(folder: string, folderLabel: string): Note {
  const now = Date.now();
  return { id: `${now.toString(36)}-${Math.random().toString(36).slice(2, 8)}`, folder, folderLabel, title: '', text: '', strokes: [], height: 1.2, created: now, updated: now };
}

/** The whole notebook as a downloadable file. */
export async function exportNotes(): Promise<Blob> {
  const notes = await allNotes();
  return new Blob([JSON.stringify({ kind: 'quest-notes', version: 1, exported: new Date().toISOString(), notes }, null, 1)], { type: 'application/json' });
}

const isNote = (v: unknown): v is Note => {
  const n = v as Note;
  return !!n && typeof n.id === 'string' && typeof n.folder === 'string' && typeof n.text === 'string' && Array.isArray(n.strokes) && typeof n.updated === 'number';
};

/** Adds notes from an exported file; when the same note exists on both sides, the newer copy wins. */
export async function importNotes(file: File): Promise<{ added: number; updated: number; skipped: number }> {
  const data = JSON.parse(await file.text()) as { kind?: string; notes?: unknown[] };
  if (data?.kind !== 'quest-notes' || !Array.isArray(data.notes)) throw new Error('This is not a notes file exported from this site.');
  const mine = new Map((await allNotes()).map((n) => [n.id, n]));
  let added = 0, updated = 0, skipped = 0;
  for (const raw of data.notes) {
    if (!isNote(raw)) { skipped++; continue; }
    const n: Note = { ...raw, title: String(raw.title ?? ''), folderLabel: String(raw.folderLabel ?? raw.folder), height: Number(raw.height) || 1.2, created: Number(raw.created) || raw.updated };
    const old = mine.get(n.id);
    if (!old) { await saveNote(n); added++; } else if (n.updated > old.updated) { await saveNote(n); updated++; } else skipped++;
  }
  return { added, updated, skipped };
}
