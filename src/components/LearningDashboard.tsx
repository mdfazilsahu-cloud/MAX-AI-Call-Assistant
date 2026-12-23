import { useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Check,
  History,
  Pencil,
  Plus,
  ShieldCheck,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react';
import { FEEDBACK_CATEGORY_LABELS } from '../services/selfImproving';
import type {
  DetectedMistakePattern,
  FeedbackCategory,
  FeedbackEntry,
  ImprovementHistoryEntry,
  ImprovementSuggestion,
  LearningRule,
  LearningStorageStatus,
} from '../types/robot';

interface LearningDashboardProps {
  open: boolean;
  status: LearningStorageStatus;
  feedbacks: FeedbackEntry[];
  patterns: DetectedMistakePattern[];
  suggestions: ImprovementSuggestion[];
  rules: LearningRule[];
  history: ImprovementHistoryEntry[];
  onClose: () => void;
  onToggleEnabled: (enabled: boolean) => void;
  onApproveSuggestion: (
    suggestion: ImprovementSuggestion,
    editedRule?: string,
  ) => { ok: boolean; error?: string };
  onDismissSuggestion: (patternKey: string) => void;
  onAddRule: (
    ruleText: string,
    category: FeedbackCategory,
  ) => { ok: boolean; error?: string };
  onEditRule: (
    id: string,
    ruleText: string,
    category: FeedbackCategory,
  ) => { ok: boolean; error?: string };
  onDeleteRule: (id: string) => void;
  onClearAllRules: () => void;
  onDeleteFeedback: (id: string) => void;
  onClearAllFeedbackAndHistory: () => void;
}

const RULE_CATEGORIES: FeedbackCategory[] = [
  'incomplete',
  'incorrect',
  'tone_or_language',
  'unhelpful',
  'other',
];

function formatShortDate(ts: number): string {
  try {
    return new Date(ts).toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export function LearningDashboard({
  open,
  status,
  feedbacks,
  patterns,
  suggestions,
  rules,
  history,
  onClose,
  onToggleEnabled,
  onApproveSuggestion,
  onDismissSuggestion,
  onAddRule,
  onEditRule,
  onDeleteRule,
  onClearAllRules,
  onDeleteFeedback,
  onClearAllFeedbackAndHistory,
}: LearningDashboardProps) {
  const [activeTab, setActiveTab] = useState<'overview' | 'rules' | 'history'>('overview');
  const [newRuleText, setNewRuleText] = useState('');
  const [newRuleCat, setNewRuleCat] = useState<FeedbackCategory>('incomplete');
  const [ruleError, setRuleError] = useState<string | null>(null);

  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
  const [editRuleText, setEditRuleText] = useState('');
  const [editRuleCat, setEditRuleCat] = useState<FeedbackCategory>('other');
  const [editRuleError, setEditRuleError] = useState<string | null>(null);

  const [editingSuggestionId, setEditingSuggestionId] = useState<string | null>(null);
  const [suggestionDraft, setSuggestionDraft] = useState('');
  const [suggestionError, setSuggestionError] = useState<string | null>(null);

  if (!open) return null;

  const positiveCount = feedbacks.filter((f) => f.rating === 'positive').length;
  const negativeCount = feedbacks.filter((f) => f.rating === 'negative').length;
  const approvedRules = rules.filter((r) => r.approved);

  const handleAddRuleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const res = onAddRule(newRuleText, newRuleCat);
    if (!res.ok) {
      setRuleError(res.error || 'Could not save learning rule.');
      return;
    }
    setNewRuleText('');
    setRuleError(null);
  };

  const handleSaveEditRule = (id: string) => {
    const res = onEditRule(id, editRuleText, editRuleCat);
    if (!res.ok) {
      setEditRuleError(res.error || 'Could not update rule.');
      return;
    }
    setEditingRuleId(null);
    setEditRuleText('');
    setEditRuleError(null);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="MAX Self-Improving AI Learning Dashboard"
    >
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />

      <div className="relative z-10 w-full sm:max-w-2xl h-[92dvh] sm:max-h-[90dvh] rounded-t-3xl sm:rounded-2xl border border-violet-400/25 bg-[#0B1026] shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3.5 border-b border-violet-500/20 bg-[#0F1532] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-600/20 border border-emerald-400/35 flex items-center justify-center shrink-0">
              <TrendingUp className="w-4 h-4 text-emerald-300" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base font-bold text-white truncate">
                Self-Improving AI 1.0 · Learning Dashboard
              </h2>
              <p className="text-[11px] text-slate-400 truncate">
                User-approved learning rules · Core instructions stay protected
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
            aria-label="Close Learning Dashboard"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Status & Controls Bar */}
        <div className="px-4 py-2.5 border-b border-violet-500/15 bg-[#0D132B] flex flex-wrap items-center justify-between gap-2 shrink-0">
          <label className="inline-flex items-center gap-2 cursor-pointer text-xs">
            <input
              type="checkbox"
              checked={status.enabled}
              onChange={(e) => onToggleEnabled(e.target.checked)}
              className="h-4 w-4 accent-emerald-500 rounded"
            />
            <span className="font-medium text-slate-100">
              Apply Approved Rules in Responses
            </span>
          </label>

          <span
            className={`inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-lg border ${
              status.storageHealthy
                ? 'bg-emerald-500/10 border-emerald-400/30 text-emerald-300'
                : 'bg-rose-500/15 border-rose-400/35 text-rose-200'
            }`}
          >
            <ShieldCheck className="w-3 h-3" />
            <span>{status.storageHealthy ? 'Local Storage Healthy' : 'Storage Error'}</span>
          </span>
        </div>

        {status.errorMessage && (
          <div className="mx-4 mt-3 px-3 py-2 rounded-xl bg-rose-950/80 border border-rose-500/40 text-xs text-rose-100">
            {status.errorMessage}
          </div>
        )}

        {/* Stats Cards */}
        <div className="px-4 pt-3 pb-2 grid grid-cols-2 sm:grid-cols-4 gap-2 shrink-0">
          <div className="rounded-xl bg-[#0F1532] border border-violet-400/20 p-2.5">
            <div className="text-[11px] text-slate-400">Total Feedback</div>
            <div className="text-lg font-bold text-white tabular-nums mt-0.5">
              {feedbacks.length}
            </div>
          </div>
          <div className="rounded-xl bg-[#0F1532] border border-emerald-400/20 p-2.5">
            <div className="flex items-center gap-1 text-[11px] text-emerald-300">
              <ThumbsUp className="w-3 h-3" />
              <span>Positive</span>
            </div>
            <div className="text-lg font-bold text-emerald-200 tabular-nums mt-0.5">
              {positiveCount}
            </div>
          </div>
          <div className="rounded-xl bg-[#0F1532] border border-rose-400/20 p-2.5">
            <div className="flex items-center gap-1 text-[11px] text-rose-300">
              <ThumbsDown className="w-3 h-3" />
              <span>Negative</span>
            </div>
            <div className="text-lg font-bold text-rose-200 tabular-nums mt-0.5">
              {negativeCount}
            </div>
          </div>
          <div className="rounded-xl bg-[#0F1532] border border-sky-400/20 p-2.5">
            <div className="flex items-center gap-1 text-[11px] text-sky-300">
              <Sparkles className="w-3 h-3" />
              <span>Approved Rules</span>
            </div>
            <div className="text-lg font-bold text-sky-200 tabular-nums mt-0.5">
              {approvedRules.length}
            </div>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="px-4 pb-2 flex items-center gap-1.5 border-b border-violet-500/15 shrink-0">
          {(
            [
              { id: 'overview', label: `Mistakes & Suggestions (${suggestions.length})` },
              { id: 'rules', label: `Learning Rules (${rules.length})` },
              { id: 'history', label: `Feedback & History (${feedbacks.length})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                activeTab === tab.id
                  ? 'bg-violet-600 text-white'
                  : 'bg-[#141A3B] text-slate-300 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
          {activeTab === 'overview' && (
            <>
              {/* Improvement Suggestions (Controlled Learning) */}
              <section className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-violet-300">
                  Suggested Improvements (Approval Required)
                </h3>
                {suggestions.length === 0 ? (
                  <p className="text-xs text-slate-400 bg-[#0F1532] border border-violet-400/15 rounded-xl p-3">
                    No pending improvement suggestions right now. When users report issues or repeated corrections, MAX proposes safe learning rules here for your approval.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {suggestions.map((sug) => {
                      const isEditing = editingSuggestionId === sug.id;
                      return (
                        <div
                          key={sug.id}
                          className="rounded-xl border border-amber-400/35 bg-[#12183A] p-3 space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="text-xs font-semibold text-amber-200">
                                {sug.title}
                              </div>
                              <div className="text-[11px] text-slate-400">{sug.reason}</div>
                            </div>
                            <span className="text-[10px] px-2 py-0.5 rounded bg-amber-500/15 border border-amber-400/30 text-amber-200 shrink-0">
                              {sug.confidenceCount} report{sug.confidenceCount === 1 ? '' : 's'}
                            </span>
                          </div>

                          {isEditing ? (
                            <div className="space-y-2">
                              <input
                                type="text"
                                value={suggestionDraft}
                                onChange={(e) => setSuggestionDraft(e.target.value)}
                                className="w-full min-h-[34px] px-2.5 py-1 rounded-lg bg-[#0A0F24] border border-violet-400/30 text-xs text-white"
                              />
                              {suggestionError && (
                                <p className="text-[11px] text-rose-300">{suggestionError}</p>
                              )}
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    const res = onApproveSuggestion(sug, suggestionDraft);
                                    if (!res.ok) {
                                      setSuggestionError(res.error || 'Could not approve rule.');
                                      return;
                                    }
                                    setEditingSuggestionId(null);
                                    setSuggestionError(null);
                                  }}
                                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white"
                                >
                                  Save & Approve
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingSuggestionId(null);
                                    setSuggestionError(null);
                                  }}
                                  className="px-2.5 py-1.5 rounded-lg bg-[#141A3B] text-xs text-slate-300"
                                >
                                  Cancel
                                </button>
                              </div>
                            </div>
                          ) : (
                            <>
                              <p className="text-xs text-slate-100 bg-[#0A0F24] border border-violet-400/20 rounded-lg px-2.5 py-2">
                                "{sug.suggestedRule}"
                              </p>
                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => onApproveSuggestion(sug)}
                                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                  <span>Approve Rule</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingSuggestionId(sug.id);
                                    setSuggestionDraft(sug.suggestedRule);
                                    setSuggestionError(null);
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#141A3B] hover:bg-[#1E2654] border border-violet-400/25 text-xs text-slate-200"
                                >
                                  <Pencil className="w-3 h-3" />
                                  <span>Edit</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onDismissSuggestion(sug.patternKey)}
                                  className="px-2.5 py-1.5 rounded-lg bg-transparent hover:bg-white/10 text-xs text-slate-400 hover:text-white"
                                >
                                  Dismiss
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Common Mistakes Detected */}
              <section className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-violet-300">
                  Common Mistakes Detected
                </h3>
                {patterns.length === 0 ? (
                  <p className="text-xs text-slate-400 bg-[#0F1532] border border-violet-400/15 rounded-xl p-3">
                    No recurring mistakes detected yet.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {patterns.map((pat) => (
                      <div
                        key={pat.id}
                        className="rounded-xl bg-[#0F1532] border border-rose-400/20 p-3 space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 text-xs font-semibold text-rose-200">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            <span>{pat.title}</span>
                          </div>
                          <span className="text-[11px] font-semibold text-rose-300 tabular-nums">
                            {pat.occurrences}x
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-300">{pat.description}</p>
                        {pat.sampleComments.length > 0 && (
                          <div className="text-[11px] text-slate-400 italic">
                            Latest note: "{pat.sampleComments[0]}"
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </>
          )}

          {activeTab === 'rules' && (
            <>
              {/* Add Custom Learning Rule */}
              <form
                onSubmit={handleAddRuleSubmit}
                className="rounded-xl border border-violet-400/20 bg-[#0F1532] p-3 space-y-2"
              >
                <div className="text-xs font-semibold text-slate-200">
                  Add Custom Learning Rule
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={newRuleText}
                    onChange={(e) => setNewRuleText(e.target.value)}
                    placeholder="e.g., Always include a short Python code example when teaching..."
                    className="flex-1 min-w-0 min-h-[36px] px-3 py-1.5 rounded-lg bg-[#0A0F24] border border-violet-400/25 text-xs text-white placeholder:text-slate-400 focus:outline-none focus:border-violet-400"
                  />
                  <select
                    value={newRuleCat}
                    onChange={(e) => setNewRuleCat(e.target.value as FeedbackCategory)}
                    className="min-h-[36px] px-2.5 rounded-lg bg-[#0A0F24] border border-violet-400/25 text-xs text-slate-100"
                  >
                    {RULE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {FEEDBACK_CATEGORY_LABELS[c]}
                      </option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    className="inline-flex items-center justify-center gap-1 min-h-[36px] px-3 rounded-lg bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Rule</span>
                  </button>
                </div>
                {ruleError && <p className="text-[11px] text-rose-300">{ruleError}</p>}
              </form>

              {/* Saved Rules List */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-violet-300">
                    Saved Learning Rules ({rules.length})
                  </h3>
                  {rules.length > 0 && (
                    <button
                      type="button"
                      onClick={onClearAllRules}
                      className="text-[11px] text-rose-300 hover:text-rose-200"
                    >
                      Clear All Rules
                    </button>
                  )}
                </div>

                {rules.length === 0 ? (
                  <p className="text-xs text-slate-400 bg-[#0F1532] border border-violet-400/15 rounded-xl p-3">
                    No approved learning rules saved yet.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {rules.map((r) => {
                      const isEditing = editingRuleId === r.id;
                      return (
                        <div
                          key={r.id}
                          className="rounded-xl bg-[#0F1532] border border-violet-400/20 p-3 space-y-2"
                        >
                          {isEditing ? (
                            <div className="space-y-2">
                              <input
                                type="text"
                                value={editRuleText}
                                onChange={(e) => setEditRuleText(e.target.value)}
                                className="w-full min-h-[34px] px-2.5 py-1 rounded-lg bg-[#0A0F24] border border-violet-400/30 text-xs text-white"
                              />
                              <div className="flex flex-wrap items-center gap-2">
                                <select
                                  value={editRuleCat}
                                  onChange={(e) => setEditRuleCat(e.target.value as FeedbackCategory)}
                                  className="min-h-[32px] px-2 rounded-lg bg-[#0A0F24] border border-violet-400/25 text-xs text-slate-100"
                                >
                                  {RULE_CATEGORIES.map((c) => (
                                    <option key={c} value={c}>
                                      {FEEDBACK_CATEGORY_LABELS[c]}
                                    </option>
                                  ))}
                                </select>
                                <button
                                  type="button"
                                  onClick={() => handleSaveEditRule(r.id)}
                                  className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white"
                                >
                                  Save
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingRuleId(null);
                                    setEditRuleError(null);
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-[#141A3B] text-xs text-slate-300"
                                >
                                  Cancel
                                </button>
                              </div>
                              {editRuleError && (
                                <p className="text-[11px] text-rose-300">{editRuleError}</p>
                              )}
                            </div>
                          ) : (
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0 space-y-1">
                                <div className="text-xs text-slate-100 break-words">
                                  {r.rule}
                                </div>
                                <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                                  <span className="text-sky-300">
                                    {FEEDBACK_CATEGORY_LABELS[r.category]}
                                  </span>
                                  <span>·</span>
                                  <span>Applied {r.appliedCount}x</span>
                                  <span>·</span>
                                  <span>{formatShortDate(r.updatedAt)}</span>
                                </div>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingRuleId(r.id);
                                    setEditRuleText(r.rule);
                                    setEditRuleCat(r.category);
                                    setEditRuleError(null);
                                  }}
                                  className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10"
                                  aria-label="Edit learning rule"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onDeleteRule(r.id)}
                                  className="p-1.5 rounded-lg text-rose-300 hover:text-rose-200 hover:bg-rose-500/10"
                                  aria-label="Delete learning rule"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}

          {activeTab === 'history' && (
            <>
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-violet-300">
                  Feedback Log ({feedbacks.length})
                </h3>
                {(feedbacks.length > 0 || history.length > 0) && (
                  <button
                    type="button"
                    onClick={onClearAllFeedbackAndHistory}
                    className="text-[11px] text-rose-300 hover:text-rose-200"
                  >
                    Clear All Feedback & History
                  </button>
                )}
              </div>

              {feedbacks.length === 0 ? (
                <p className="text-xs text-slate-400 bg-[#0F1532] border border-violet-400/15 rounded-xl p-3">
                  No response feedback recorded yet. Use the Thumbs Up / Thumbs Down buttons beneath MAX AI messages.
                </p>
              ) : (
                <div className="space-y-2">
                  {feedbacks.map((fb) => (
                    <div
                      key={fb.id}
                      className="rounded-xl bg-[#0F1532] border border-violet-400/20 p-3 flex items-start justify-between gap-2"
                    >
                      <div className="min-w-0 space-y-1 text-xs">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`inline-flex items-center gap-1 font-semibold ${
                              fb.rating === 'positive' ? 'text-emerald-300' : 'text-rose-300'
                            }`}
                          >
                            {fb.rating === 'positive' ? (
                              <ThumbsUp className="w-3 h-3" />
                            ) : (
                              <ThumbsDown className="w-3 h-3" />
                            )}
                            <span>{FEEDBACK_CATEGORY_LABELS[fb.category]}</span>
                          </span>
                          <span className="text-[11px] text-slate-400">
                            {formatShortDate(fb.timestamp)}
                          </span>
                        </div>
                        {fb.comment && (
                          <p className="text-slate-100">Note: "{fb.comment}"</p>
                        )}
                        <p className="text-[11px] text-slate-400 truncate">
                          Prompt: {fb.userPrompt}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onDeleteFeedback(fb.id)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-300 hover:bg-white/10 shrink-0"
                        aria-label="Delete feedback entry"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {/* Improvement History Log */}
              <div className="pt-2 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-violet-300">
                  <History className="w-3.5 h-3.5" />
                  <span>Improvement History ({history.length})</span>
                </div>
                {history.length === 0 ? (
                  <p className="text-xs text-slate-400 bg-[#0F1532] border border-violet-400/15 rounded-xl p-3">
                    No learning history entries yet.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {history.slice(0, 25).map((item) => (
                      <div
                        key={item.id}
                        className="rounded-lg bg-[#0F1532] border border-violet-400/15 px-3 py-2 flex items-center justify-between gap-2 text-[11px]"
                      >
                        <span className="text-slate-200">{item.summary}</span>
                        <span className="text-slate-400 shrink-0">
                          {formatShortDate(item.timestamp)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
