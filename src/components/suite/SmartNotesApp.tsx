import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  Bold,
  ChevronLeft,
  Download,
  FileJson,
  FileText,
  FolderPlus,
  Heading2,
  Italic,
  List,
  Pin,
  Plus,
  Quote,
  Search,
  Star,
  Trash2,
  Underline,
} from 'lucide-react';
import {
  buildNoteExportHtml,
  createSuiteId,
  downloadSuiteFile,
  filterAndSortNotes,
  getTodayDateString,
  noteHtmlToPlainText,
  sanitizeNoteHtml,
} from '../../services/productivityStorage';
import type {
  NoteColor,
  SmartNote,
  SmartNotesState,
} from '../../types/productivitySuite';

interface SmartNotesAppProps {
  state: SmartNotesState;
  onChange: (next: SmartNotesState) => void;
}

const COLOR_STYLES: Record<NoteColor, string> = {
  slate: 'border-slate-700 bg-[#0D1330]',
  violet: 'border-violet-500/45 bg-violet-950/30',
  cyan: 'border-cyan-500/45 bg-cyan-950/30',
  emerald: 'border-emerald-500/45 bg-emerald-950/30',
  amber: 'border-amber-500/45 bg-amber-950/30',
  rose: 'border-rose-500/45 bg-rose-950/30',
};

const COLOR_SWATCH: Record<NoteColor, string> = {
  slate: 'bg-slate-500',
  violet: 'bg-violet-400',
  cyan: 'bg-cyan-400',
  emerald: 'bg-emerald-400',
  amber: 'bg-amber-400',
  rose: 'bg-rose-400',
};

export function SmartNotesApp({ state, onChange }: SmartNotesAppProps) {
  const [selectedId, setSelectedId] = useState<string | null>(state.notes[0]?.id || null);
  const [mobileEditing, setMobileEditing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [folderFilter, setFolderFilter] = useState('All');
  const [showArchived, setShowArchived] = useState(false);
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [tagsDraft, setTagsDraft] = useState('');
  const [savedNotice, setSavedNotice] = useState<string>('Autosaved');

  const editorRef = useRef<HTMLDivElement | null>(null);

  const visibleNotes = useMemo(
    () =>
      filterAndSortNotes(state.notes, {
        query: searchQuery,
        folder: folderFilter,
        showArchived,
        onlyFavorites,
      }),
    [state.notes, searchQuery, folderFilter, showArchived, onlyFavorites],
  );

  const activeNote = useMemo(
    () => state.notes.find((n) => n.id === selectedId) || null,
    [state.notes, selectedId],
  );

  // Sync editor DOM strictly when switching notes (never clobber active typing cursor)
  useEffect(() => {
    if (!activeNote) return;
    setTagsDraft(activeNote.tags.join(', '));
    if (editorRef.current) {
      const clean = sanitizeNoteHtml(activeNote.contentHtml);
      if (editorRef.current.innerHTML !== clean) {
        editorRef.current.innerHTML = clean;
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeNote?.id]);

  const updateNote = (id: string, patch: Partial<SmartNote>) => {
    setSavedNotice('Autosaving…');
    onChange({
      ...state,
      notes: state.notes.map((n) =>
        n.id === id ? { ...n, ...patch, updatedAt: Date.now() } : n,
      ),
    });
    window.setTimeout(() => setSavedNotice('Autosaved'), 250);
  };

  const handleCreateNote = () => {
    const now = Date.now();
    const note: SmartNote = {
      id: createSuiteId('note'),
      title: 'Untitled Note',
      contentHtml: '<p></p>',
      folder: folderFilter !== 'All' ? folderFilter : state.folders[0] || 'General',
      tags: [],
      color: 'slate',
      pinned: false,
      favorite: false,
      archived: false,
      createdAt: now,
      updatedAt: now,
    };
    onChange({ ...state, notes: [note, ...state.notes] });
    setSelectedId(note.id);
    setShowArchived(false);
    setMobileEditing(true);
  };

  const handleDeleteNote = (id: string) => {
    const remaining = state.notes.filter((n) => n.id !== id);
    onChange({ ...state, notes: remaining });
    if (selectedId === id) {
      setSelectedId(remaining[0]?.id || null);
      setMobileEditing(false);
    }
  };

  const handleAddFolder = () => {
    const name = newFolderName.trim();
    if (!name || state.folders.includes(name)) return;
    onChange({ ...state, folders: [...state.folders, name] });
    setNewFolderName('');
  };

  const applyFormat = (cmd: string, value?: string) => {
    if (!editorRef.current || !activeNote) return;
    editorRef.current.focus();
    try {
      document.execCommand(cmd, false, value);
      const sanitized = sanitizeNoteHtml(editorRef.current.innerHTML);
      updateNote(activeNote.id, { contentHtml: sanitized });
    } catch {
      // ignore unsupported command
    }
  };

  return (
    <div className="h-full flex flex-col lg:grid lg:grid-cols-12 overflow-hidden">
      {/* LEFT: Notes List & Filters */}
      <aside
        className={`lg:col-span-4 border-r border-slate-800 bg-[#090E23] flex flex-col min-h-0 overflow-hidden ${
          mobileEditing ? 'hidden lg:flex' : 'flex'
        }`}
      >
        <div className="shrink-0 p-3 space-y-2.5 border-b border-slate-800">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-white">Smart Notes</h2>
            <button
              type="button"
              onClick={handleCreateNote}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-gradient-to-r from-cyan-500 to-violet-600 text-xs font-bold text-white"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New</span>
            </button>
          </div>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-2.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search title, text, tags..."
              className="w-full rounded-lg border border-slate-700 bg-[#0D1330] pl-8 pr-3 py-1.5 text-xs text-white focus:outline-none focus:border-cyan-400"
            />
          </div>
          <div className="flex gap-1.5 flex-wrap text-[11px]">
            <select
              value={folderFilter}
              onChange={(e) => setFolderFilter(e.target.value)}
              aria-label="Filter by folder"
              className="rounded-md border border-slate-700 bg-[#0D1330] px-2 py-1 text-white"
            >
              <option value="All">All folders</option>
              {state.folders.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setOnlyFavorites((v) => !v)}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border ${
                onlyFavorites
                  ? 'bg-amber-500/20 border-amber-400/40 text-amber-200'
                  : 'bg-[#0D1330] border-slate-700 text-slate-400'
              }`}
            >
              <Star className="w-3 h-3" />
              <span>Fav</span>
            </button>
            <button
              type="button"
              onClick={() => setShowArchived((v) => !v)}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border ${
                showArchived
                  ? 'bg-violet-500/20 border-violet-400/40 text-violet-200'
                  : 'bg-[#0D1330] border-slate-700 text-slate-400'
              }`}
            >
              <Archive className="w-3 h-3" />
              <span>{showArchived ? 'Archived' : 'Archive'}</span>
            </button>
          </div>
          <div className="flex gap-1.5">
            <input
              type="text"
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleAddFolder()}
              placeholder="New folder name..."
              className="flex-1 min-w-0 rounded-md border border-slate-800 bg-[#0D1330] px-2 py-1 text-[11px] text-white"
            />
            <button
              type="button"
              onClick={handleAddFolder}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-700 text-[11px] text-slate-300 hover:text-white"
              title="Add folder"
            >
              <FolderPlus className="w-3 h-3" />
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto p-2.5 space-y-2">
          {visibleNotes.length === 0 ? (
            <div className="text-center text-xs text-slate-500 py-8">No notes match your filters.</div>
          ) : (
            visibleNotes.map((note) => (
              <button
                key={note.id}
                type="button"
                onClick={() => {
                  setSelectedId(note.id);
                  setMobileEditing(true);
                }}
                className={`w-full text-left rounded-xl border p-3 transition-all ${COLOR_STYLES[note.color]} ${
                  selectedId === note.id ? 'ring-1 ring-cyan-400' : 'opacity-90 hover:opacity-100'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="font-bold text-xs text-white truncate">
                    {note.title || 'Untitled Note'}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {note.pinned && <Pin className="w-3 h-3 text-cyan-300" />}
                    {note.favorite && <Star className="w-3 h-3 text-amber-300 fill-amber-300" />}
                  </div>
                </div>
                <p className="text-[11px] text-slate-400 mt-1 line-clamp-2">
                  {noteHtmlToPlainText(note.contentHtml) || 'Empty note'}
                </p>
                <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-500">
                  <span>{note.folder}</span>
                  <span>{new Date(note.updatedAt).toLocaleDateString()}</span>
                </div>
              </button>
            ))
          )}
        </div>
      </aside>

      {/* RIGHT: Rich Text Editor */}
      <section
        className={`lg:col-span-8 flex flex-col min-h-0 bg-[#070B1A] overflow-hidden ${
          !mobileEditing ? 'hidden lg:flex' : 'flex'
        }`}
      >
        {!activeNote ? (
          <div className="flex-1 flex items-center justify-center p-6 text-center text-xs text-slate-500">
            Select a note or click New to start writing.
          </div>
        ) : (
          <>
            <div className="shrink-0 px-3 py-2 border-b border-slate-800 bg-[#0B112B] flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setMobileEditing(false)}
                  className="lg:hidden inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-700 text-xs text-slate-200"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Notes</span>
                </button>
                <span className="text-[11px] text-emerald-300 font-medium">{savedNotice}</span>
              </div>

              <div className="flex items-center gap-1 flex-wrap">
                <button
                  type="button"
                  onClick={() => updateNote(activeNote.id, { pinned: !activeNote.pinned })}
                  className={`p-1.5 rounded border ${
                    activeNote.pinned
                      ? 'border-cyan-400/50 bg-cyan-500/20 text-cyan-200'
                      : 'border-slate-700 text-slate-400'
                  }`}
                  title="Pin note"
                >
                  <Pin className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => updateNote(activeNote.id, { favorite: !activeNote.favorite })}
                  className={`p-1.5 rounded border ${
                    activeNote.favorite
                      ? 'border-amber-400/50 bg-amber-500/20 text-amber-200'
                      : 'border-slate-700 text-slate-400'
                  }`}
                  title="Favorite note"
                >
                  <Star className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => updateNote(activeNote.id, { archived: !activeNote.archived })}
                  className={`p-1.5 rounded border ${
                    activeNote.archived
                      ? 'border-violet-400/50 bg-violet-500/20 text-violet-200'
                      : 'border-slate-700 text-slate-400'
                  }`}
                  title={activeNote.archived ? 'Restore from archive' : 'Archive note'}
                >
                  <Archive className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    downloadSuiteFile(
                      `${(activeNote.title || 'note').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.txt`,
                      `${activeNote.title}\n\n${noteHtmlToPlainText(activeNote.contentHtml)}`,
                      'text/plain;charset=utf-8',
                    )
                  }
                  className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-700 text-[11px] text-slate-200"
                  title="Export TXT"
                >
                  <FileText className="w-3 h-3" />
                  <span>TXT</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    downloadSuiteFile(
                      `${(activeNote.title || 'note').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.html`,
                      buildNoteExportHtml(activeNote),
                      'text/html;charset=utf-8',
                    )
                  }
                  className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-700 text-[11px] text-slate-200"
                  title="Export HTML"
                >
                  <Download className="w-3 h-3" />
                  <span>HTML</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    downloadSuiteFile(
                      `max-notes-${getTodayDateString()}.json`,
                      JSON.stringify(state, null, 2),
                      'application/json;charset=utf-8',
                    )
                  }
                  className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-700 text-[11px] text-slate-200"
                  title="Export all notes JSON"
                >
                  <FileJson className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteNote(activeNote.id)}
                  className="p-1.5 rounded border border-slate-700 text-slate-400 hover:text-rose-300"
                  title="Delete note"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="shrink-0 p-3 sm:px-5 space-y-2 border-b border-slate-800/80">
              <input
                type="text"
                value={activeNote.title}
                onChange={(e) => updateNote(activeNote.id, { title: e.target.value })}
                placeholder="Note title..."
                className="w-full bg-transparent text-lg font-bold text-white placeholder-slate-600 focus:outline-none"
              />
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <select
                  value={activeNote.folder}
                  onChange={(e) => updateNote(activeNote.id, { folder: e.target.value })}
                  className="rounded border border-slate-700 bg-[#0D1330] px-2 py-1 text-white"
                >
                  {state.folders.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={tagsDraft}
                  onChange={(e) => {
                    const val = e.target.value;
                    setTagsDraft(val);
                    const tags = val
                      .split(',')
                      .map((t) => t.trim())
                      .filter(Boolean);
                    updateNote(activeNote.id, { tags });
                  }}
                  placeholder="Tags (comma separated)"
                  className="flex-1 min-w-[140px] rounded border border-slate-700 bg-[#0D1330] px-2 py-1 text-white"
                />
                <div className="flex items-center gap-1">
                  {(['slate', 'violet', 'cyan', 'emerald', 'amber', 'rose'] as NoteColor[]).map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => updateNote(activeNote.id, { color: c })}
                      className={`w-4 h-4 rounded-full ${COLOR_SWATCH[c]} ${
                        activeNote.color === c ? 'ring-2 ring-white ring-offset-1 ring-offset-[#070B1A]' : ''
                      }`}
                      aria-label={`Color ${c}`}
                    />
                  ))}
                </div>
              </div>
              <div className="flex items-center gap-1 flex-wrap pt-1">
                {([
                  { icon: Bold, label: 'Bold', cmd: 'bold' },
                  { icon: Italic, label: 'Italic', cmd: 'italic' },
                  { icon: Underline, label: 'Underline', cmd: 'underline' },
                  { icon: Heading2, label: 'Heading', cmd: 'formatBlock', val: 'H2' },
                  { icon: List, label: 'Bullet List', cmd: 'insertUnorderedList' },
                  { icon: Quote, label: 'Quote', cmd: 'formatBlock', val: 'BLOCKQUOTE' },
                ] as const).map(({ icon: Icon, label, cmd, ...rest }) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => applyFormat(cmd, 'val' in rest ? rest.val : undefined)}
                    className="p-1.5 rounded border border-slate-700 bg-[#0D1330] hover:border-cyan-400/50 text-slate-200"
                    title={label}
                  >
                    <Icon className="w-3.5 h-3.5" />
                  </button>
                ))}
                <span className="ml-auto text-[10px] text-slate-500">
                  Created {new Date(activeNote.createdAt).toLocaleDateString()} · Updated{' '}
                  {new Date(activeNote.updatedAt).toLocaleTimeString()}
                </span>
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5">
              <div
                ref={editorRef}
                contentEditable
                suppressContentEditableWarning
                onInput={(e) => {
                  const sanitized = sanitizeNoteHtml((e.currentTarget as HTMLDivElement).innerHTML);
                  updateNote(activeNote.id, { contentHtml: sanitized });
                }}
                className="min-h-[260px] prose prose-invert prose-sm max-w-none focus:outline-none text-slate-100 leading-relaxed [&_blockquote]:border-l-2 [&_blockquote]:border-violet-400 [&_blockquote]:pl-3 [&_blockquote]:text-slate-300 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5"
                data-testid="smart-notes-editor"
              />
            </div>
          </>
        )}
      </section>
    </div>
  );
}
