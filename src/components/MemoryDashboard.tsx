import { useState, type FormEvent } from 'react';
import {
  Brain,
  Check,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import {
  MEMORY_CATEGORY_LABELS,
} from '../services/memoryBrain';
import type {
  MemoryCategory,
  MemoryItem,
  MemoryStatusState,
} from '../types/robot';

interface MemoryDashboardProps {
  open: boolean;
  memories: MemoryItem[];
  status: MemoryStatusState;
  onClose: () => void;
  onToggleEnabled: (enabled: boolean) => void;
  onSaveMemory: (content: string, category: MemoryCategory) => { ok: boolean; error?: string };
  onEditMemory: (id: string, content: string, category: MemoryCategory) => { ok: boolean; error?: string };
  onDeleteMemory: (id: string) => void;
  onClearAllMemories: () => void;
}

const CATEGORIES: MemoryCategory[] = ['preference', 'learning', 'profile', 'goal', 'note'];

function formatMemoryDate(ts: number): string {
  try {
    return new Date(ts).toLocaleDateString([], {
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return '';
  }
}

export function MemoryDashboard({
  open,
  memories,
  status,
  onClose,
  onToggleEnabled,
  onSaveMemory,
  onEditMemory,
  onDeleteMemory,
  onClearAllMemories,
}: MemoryDashboardProps) {
  const [newContent, setNewContent] = useState('');
  const [newCategory, setNewCategory] = useState<MemoryCategory>('preference');
  const [formError, setFormError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editContent, setEditContent] = useState('');
  const [editCategory, setEditCategory] = useState<MemoryCategory>('note');
  const [editError, setEditError] = useState<string | null>(null);

  const [confirmClear, setConfirmClear] = useState(false);

  if (!open) return null;

  const filteredMemories = searchQuery.trim()
    ? memories.filter(
        (m) =>
          m.content.toLowerCase().includes(searchQuery.trim().toLowerCase()) ||
          MEMORY_CATEGORY_LABELS[m.category]
            .toLowerCase()
            .includes(searchQuery.trim().toLowerCase()),
      )
    : memories;

  const handleAddSubmit = (e: FormEvent) => {
    e.preventDefault();
    const res = onSaveMemory(newContent, newCategory);
    if (!res.ok) {
      setFormError(res.error || 'Could not save memory.');
      return;
    }
    setNewContent('');
    setFormError(null);
  };

  const handleStartEdit = (mem: MemoryItem) => {
    setEditingId(mem.id);
    setEditContent(mem.content);
    setEditCategory(mem.category);
    setEditError(null);
  };

  const handleSaveEdit = (id: string) => {
    const res = onEditMemory(id, editContent, editCategory);
    if (!res.ok) {
      setEditError(res.error || 'Could not update memory.');
      return;
    }
    setEditingId(null);
    setEditContent('');
    setEditError(null);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="MAX Smart Memory Brain Dashboard"
    >
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />

      <div className="relative z-10 w-full sm:max-w-lg max-h-[90dvh] rounded-t-3xl sm:rounded-2xl border border-violet-400/25 bg-[#0B1026] shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3.5 border-b border-violet-500/20 bg-[#0F1532] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-violet-600/25 border border-violet-400/35 flex items-center justify-center shrink-0">
              <Brain className="w-4 h-4 text-violet-300" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base font-bold text-white truncate">
                Smart Memory Brain
              </h2>
              <p className="text-[11px] text-slate-400 truncate">
                Consent-based memories · Separate from chat history
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
            aria-label="Close Memory Dashboard"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Memory Status & Controls */}
        <div className="px-4 py-3 border-b border-violet-500/15 bg-[#0D132C] space-y-2.5 shrink-0">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-100">
                <span>Memory Status:</span>
                <span
                  className={
                    status.enabled ? 'text-emerald-300' : 'text-amber-300'
                  }
                >
                  {status.enabled ? 'Active' : 'Paused'}
                </span>
                <span className="text-slate-500">·</span>
                <span className="text-violet-300 tabular-nums">
                  {memories.length} saved
                </span>
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                Storage: Local Persistent Storage (
                {status.storageHealthy ? 'Healthy' : 'Session fallback'})
              </div>
            </div>

            <label className="inline-flex items-center gap-2 cursor-pointer shrink-0">
              <span className="text-xs text-slate-300">
                {status.enabled ? 'On' : 'Off'}
              </span>
              <input
                type="checkbox"
                checked={status.enabled}
                onChange={(e) => onToggleEnabled(e.target.checked)}
                aria-label="Enable Smart Memory Brain"
                className="h-4 w-4 accent-violet-500 rounded"
              />
            </label>
          </div>

          {status.errorMessage && (
            <p className="text-[11px] text-amber-300 bg-amber-950/60 border border-amber-500/30 rounded-lg px-2.5 py-1.5">
              {status.errorMessage}
            </p>
          )}

          {/* Save New Memory Form */}
          <form onSubmit={handleAddSubmit} className="space-y-2">
            <div className="flex flex-col sm:flex-row gap-1.5">
              <input
                type="text"
                value={newContent}
                onChange={(e) => {
                  setNewContent(e.target.value);
                  if (formError) setFormError(null);
                }}
                placeholder="Save a preference or learning goal (e.g., Prefers Python examples)…"
                maxLength={200}
                className="flex-1 min-w-0 min-h-[38px] px-3 py-1.5 rounded-xl bg-[#131938] border border-violet-400/25 text-xs text-white placeholder:text-slate-400 focus:outline-none focus:border-violet-400"
              />
              <div className="flex items-center gap-1.5 shrink-0">
                <select
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value as MemoryCategory)}
                  aria-label="Memory category"
                  className="min-h-[38px] px-2.5 py-1.5 rounded-xl bg-[#131938] border border-violet-400/25 text-xs text-slate-100 focus:outline-none focus:border-violet-400"
                >
                  {CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {MEMORY_CATEGORY_LABELS[cat]}
                    </option>
                  ))}
                </select>
                <button
                  type="submit"
                  className="inline-flex items-center justify-center gap-1 min-h-[38px] px-3 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold whitespace-nowrap transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Save</span>
                </button>
              </div>
            </div>
            {formError && (
              <p className="text-[11px] text-rose-300" role="alert">
                {formError}
              </p>
            )}
          </form>
        </div>

        {/* Search & Saved Memory List */}
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          {memories.length > 0 && (
            <div className="px-4 pt-3 pb-2 shrink-0 flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search saved memories…"
                  className="w-full min-h-[34px] pl-8 pr-7 py-1 rounded-xl bg-[#131938] border border-violet-400/20 text-xs text-white placeholder:text-slate-400 focus:outline-none focus:border-violet-400"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                    aria-label="Clear memory search"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {confirmClear ? (
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      onClearAllMemories();
                      setConfirmClear(false);
                    }}
                    className="min-h-[34px] px-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold whitespace-nowrap"
                  >
                    Confirm Clear
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="min-h-[34px] px-2 rounded-xl bg-[#141A3B] text-slate-300 text-xs hover:text-white"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="inline-flex items-center gap-1 min-h-[34px] px-2.5 rounded-xl bg-[#141A3B] hover:bg-rose-950/70 border border-violet-400/20 text-xs text-slate-300 hover:text-rose-200 whitespace-nowrap shrink-0 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Clear All</span>
                </button>
              )}
            </div>
          )}

          <div className="flex-1 min-h-0 overflow-y-auto chat-scroll px-4 py-2 space-y-2">
            {filteredMemories.length === 0 ? (
              <div className="py-8 text-center space-y-1.5">
                <p className="text-sm font-medium text-slate-300">
                  {memories.length === 0
                    ? 'No memories saved yet'
                    : `No memories match "${searchQuery}"`}
                </p>
                <p className="text-xs text-slate-400 max-w-xs mx-auto">
                  {memories.length === 0
                    ? 'When you share preferences or learning interests, MAX will ask your permission before remembering them—or you can add one above.'
                    : 'Try another keyword or clear your search filter.'}
                </p>
              </div>
            ) : (
              filteredMemories.map((mem) => {
                const isEditing = editingId === mem.id;
                return (
                  <div
                    key={mem.id}
                    className="rounded-xl border border-violet-400/20 bg-[#121836] p-3 space-y-2"
                  >
                    {isEditing ? (
                      <div className="space-y-2">
                        <input
                          type="text"
                          value={editContent}
                          onChange={(e) => {
                            setEditContent(e.target.value);
                            if (editError) setEditError(null);
                          }}
                          maxLength={200}
                          className="w-full min-h-[36px] px-2.5 py-1.5 rounded-lg bg-[#0B1026] border border-violet-400/35 text-xs text-white focus:outline-none focus:border-violet-400"
                          aria-label="Edit memory text"
                        />
                        {editError && (
                          <p className="text-[11px] text-rose-300" role="alert">
                            {editError}
                          </p>
                        )}
                        <div className="flex items-center justify-between gap-2">
                          <select
                            value={editCategory}
                            onChange={(e) => setEditCategory(e.target.value as MemoryCategory)}
                            aria-label="Edit memory category"
                            className="min-h-[32px] px-2 rounded-lg bg-[#0B1026] border border-violet-400/25 text-xs text-slate-100"
                          >
                            {CATEGORIES.map((cat) => (
                              <option key={cat} value={cat}>
                                {MEMORY_CATEGORY_LABELS[cat]}
                              </option>
                            ))}
                          </select>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleSaveEdit(mem.id)}
                              className="inline-flex items-center gap-1 min-h-[32px] px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>Save</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingId(null);
                                setEditError(null);
                              }}
                              className="min-h-[32px] px-2.5 rounded-lg bg-[#1A214A] text-slate-300 hover:text-white text-xs"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-xs sm:text-sm text-slate-100 leading-relaxed break-words">
                            {mem.content}
                          </p>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleStartEdit(mem)}
                              className="min-h-[30px] min-w-[30px] flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
                              aria-label="Edit memory"
                              title="Edit memory"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteMemory(mem.id)}
                              className="min-h-[30px] min-w-[30px] flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-300 hover:bg-rose-950/60 transition-colors"
                              aria-label="Delete memory"
                              title="Delete memory"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                          <span className="px-2 py-0.5 rounded-md bg-violet-500/15 border border-violet-400/25 text-violet-200 font-medium">
                            {MEMORY_CATEGORY_LABELS[mem.category]}
                          </span>
                          <span>Saved {formatMemoryDate(mem.updatedAt)}</span>
                          {mem.lastRecalledAt && (
                            <>
                              <span>·</span>
                              <span className="text-emerald-300">
                                Recalled {formatMemoryDate(mem.lastRecalledAt)}
                              </span>
                            </>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Privacy Safeguard Footer */}
        <div className="px-4 py-2.5 border-t border-violet-500/15 bg-[#0A0F24] flex items-center gap-2 text-[11px] text-slate-400 shrink-0 pb-[max(0.625rem,env(safe-area-inset-bottom))]">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span>
            Privacy active: Passwords, financial details, IDs, and private contacts are never stored.
          </span>
        </div>
      </div>
    </div>
  );
}
