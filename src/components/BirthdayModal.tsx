import { useEffect, useState, type FormEvent } from 'react';
import {
  Cake,
  Calendar,
  PartyPopper,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  getBirthdayCountdown,
  MAX_FRIEND_NAME_LENGTH,
  type BirthdayEntry,
} from '../services/birthdaySurprise';

interface BirthdayModalProps {
  open: boolean;
  birthdays: BirthdayEntry[];
  storageError?: string | null;
  onClose: () => void;
  onAddBirthday: (friendName: string, birthdayDate: string) => { error?: string };
  onUpdateBirthday: (
    id: string,
    friendName: string,
    birthdayDate: string,
  ) => { error?: string };
  onDeleteBirthday: (id: string) => void;
  onCelebrateNow: (entry: BirthdayEntry) => void;
}

export function BirthdayModal({
  open,
  birthdays,
  storageError,
  onClose,
  onAddBirthday,
  onUpdateBirthday,
  onDeleteBirthday,
  onCelebrateNow,
}: BirthdayModalProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [friendName, setFriendName] = useState('');
  const [birthdayDate, setBirthdayDate] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setEditingId(null);
      setFriendName('');
      setBirthdayDate('');
      setFormError(null);
      setConfirmDeleteId(null);
    }
  }, [open]);

  if (!open) return null;

  const sortedBirthdays = [...birthdays].sort((a, b) => {
    const ca = getBirthdayCountdown(a.birthdayDate);
    const cb = getBirthdayCountdown(b.birthdayDate);
    if (ca.isToday !== cb.isToday) return ca.isToday ? -1 : 1;
    return ca.daysUntil - cb.daysUntil;
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const result = editingId
      ? onUpdateBirthday(editingId, friendName, birthdayDate)
      : onAddBirthday(friendName, birthdayDate);

    if (result.error) {
      setFormError(result.error);
      return;
    }

    setEditingId(null);
    setFriendName('');
    setBirthdayDate('');
  };

  const handleStartEdit = (entry: BirthdayEntry) => {
    setEditingId(entry.id);
    setFriendName(entry.friendName);
    setBirthdayDate(entry.birthdayDate);
    setFormError(null);
    setConfirmDeleteId(null);
  };

  const handleCancelEdit = () => {
    setEditingId(null);
    setFriendName('');
    setBirthdayDate('');
    setFormError(null);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/75 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Birthday Surprise Manager"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg max-h-[88dvh] rounded-3xl border border-pink-400/30 bg-[#0F1532] shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 border-b border-violet-400/20 bg-[#0A0F24]/90 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-pink-500/30 to-amber-400/25 border border-pink-400/40 flex items-center justify-center shrink-0">
              <Cake className="w-5 h-5 text-pink-300" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base font-bold text-white truncate">
                Birthday Surprise Mode
              </h2>
              <p className="text-[11px] text-slate-300 truncate">
                Saved locally · MAX auto-celebrates when the day arrives
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] min-w-[38px] rounded-xl flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/10 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pink-400"
            aria-label="Close Birthday Surprise Manager"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto chat-scroll p-4 sm:p-5 space-y-5">
          {storageError && (
            <div className="rounded-xl border border-amber-400/35 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
              {storageError}
            </div>
          )}

          {/* Add / Edit Form */}
          <form
            onSubmit={handleSubmit}
            className="rounded-2xl border border-violet-400/20 bg-[#141A3B]/80 p-4 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-white">
                {editingId ? 'Edit Birthday' : 'Add a Friend’s Birthday'}
              </h3>
              {editingId && (
                <button
                  type="button"
                  onClick={handleCancelEdit}
                  className="text-xs text-slate-300 hover:text-white underline underline-offset-2"
                >
                  Cancel edit
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-200">Friend&apos;s Name</span>
                <input
                  type="text"
                  value={friendName}
                  onChange={(e) => setFriendName(e.target.value)}
                  maxLength={MAX_FRIEND_NAME_LENGTH}
                  placeholder="e.g., Arjun"
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#0A0F24] border border-violet-400/25 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-pink-400 focus:ring-2 focus:ring-pink-500/25"
                  required
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-200">Birthday Date</span>
                <input
                  type="date"
                  value={birthdayDate}
                  onChange={(e) => setBirthdayDate(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#0A0F24] border border-violet-400/25 text-sm text-white [color-scheme:dark] focus:outline-none focus:border-pink-400 focus:ring-2 focus:ring-pink-500/25"
                  required
                />
              </label>
            </div>

            {formError && (
              <p className="text-xs text-rose-300 font-medium" role="alert">
                {formError}
              </p>
            )}

            <button
              type="submit"
              className="w-full min-h-[42px] rounded-xl bg-gradient-to-r from-pink-600 to-violet-600 hover:from-pink-500 hover:to-violet-500 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pink-300"
            >
              {editingId ? (
                <>
                  <Pencil className="w-4 h-4" />
                  <span>Save Changes</span>
                </>
              ) : (
                <>
                  <Plus className="w-4 h-4" />
                  <span>Save Birthday</span>
                </>
              )}
            </button>
          </form>

          {/* Saved Birthdays List */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                Saved Birthdays ({sortedBirthdays.length})
              </h3>
            </div>

            {sortedBirthdays.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-violet-400/25 bg-[#0A0F24]/50 p-6 text-center space-y-1.5">
                <Calendar className="w-7 h-7 text-pink-300/70 mx-auto" />
                <p className="text-sm font-medium text-slate-200">No birthdays saved yet</p>
                <p className="text-xs text-slate-400">
                  Add a friend&apos;s name and birthday above. When that day arrives, MAX will
                  automatically celebrate with confetti and a spoken wish!
                </p>
              </div>
            ) : (
              <ul className="space-y-2.5">
                {sortedBirthdays.map((entry) => {
                  const info = getBirthdayCountdown(entry.birthdayDate);
                  const isConfirmingDelete = confirmDeleteId === entry.id;
                  return (
                    <li
                      key={entry.id}
                      className={`rounded-2xl border p-3.5 transition-colors ${
                        info.isToday
                          ? 'border-pink-400/55 bg-gradient-to-r from-pink-500/15 via-[#141A3B] to-amber-500/10'
                          : 'border-violet-400/20 bg-[#141A3B]/75'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-display font-semibold text-white text-sm sm:text-[15px] truncate">
                              {entry.friendName}
                            </span>
                            <span
                              className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                                info.isToday
                                  ? 'bg-pink-500/30 text-pink-100 border border-pink-400/50'
                                  : 'bg-violet-500/15 text-violet-200 border border-violet-400/25'
                              }`}
                            >
                              {info.label}
                            </span>
                          </div>
                          <p className="text-xs text-slate-300 mt-0.5">
                            {info.formattedDate} · {entry.birthdayDate}
                          </p>
                        </div>
                      </div>

                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onCelebrateNow(entry)}
                          className="flex-1 min-w-[135px] min-h-[36px] px-3 rounded-xl bg-pink-600/25 hover:bg-pink-600/40 border border-pink-400/40 text-pink-100 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pink-400"
                        >
                          <PartyPopper className="w-3.5 h-3.5 text-amber-300" />
                          <span>Celebrate Now</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleStartEdit(entry)}
                          className="min-h-[36px] px-2.5 rounded-xl bg-[#0A0F24] hover:bg-[#1E2654] border border-violet-400/25 text-slate-200 text-xs font-medium flex items-center justify-center gap-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400"
                          aria-label={`Edit ${entry.friendName}'s birthday`}
                        >
                          <Pencil className="w-3.5 h-3.5 text-violet-300" />
                          <span>Edit</span>
                        </button>

                        {isConfirmingDelete ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteBirthday(entry.id);
                                if (editingId === entry.id) handleCancelEdit();
                                setConfirmDeleteId(null);
                              }}
                              className="min-h-[36px] px-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold transition-colors"
                            >
                              Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="min-h-[36px] px-2 rounded-xl bg-[#0A0F24] border border-violet-400/20 text-slate-300 text-xs"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(entry.id)}
                            className="min-h-[36px] px-2.5 rounded-xl bg-[#0A0F24] hover:bg-rose-950/70 border border-violet-400/25 hover:border-rose-500/45 text-rose-300 text-xs font-medium flex items-center justify-center gap-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
                            aria-label={`Delete ${entry.friendName}'s birthday`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Delete</span>
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
