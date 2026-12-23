import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  HeartPulse,
  MessageSquarePlus,
  PhoneCall,
  RotateCcw,
  Search,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import {
  PERSONALITY_LABELS,
  type ChatMessage,
  type ChatSession,
  type FeedbackCategory,
  type FeedbackRating,
  type PersonalityMode,
} from '../types/robot';
import { FormattedMessage } from './FormattedMessage';

interface ChatPanelProps {
  sessions: ChatSession[];
  activeSessionId: string;
  messages: ChatMessage[];
  personalityMode: PersonalityMode;
  isThinking: boolean;
  isSearching?: boolean;
  onSelectSession: (sessionId: string) => void;
  onCreateSession: () => void;
  onDeleteSession: (sessionId: string) => void;
  onReplayVoice: (msg: ChatMessage) => void;
  onRegenerateMessage: (msg: ChatMessage) => void;
  onSubmitFeedback?: (
    msg: ChatMessage,
    rating: FeedbackRating,
    comment?: string,
    category?: FeedbackCategory,
  ) => { ok: boolean; error?: string };
  onClearHistory: () => void;
  onQuickPrompt: (prompt: string) => void;
  onOpenEmergencySos?: () => void;
}

const PERSONALITY_QUICK_PROMPTS: Record<
  PersonalityMode,
  Array<{ label: string; text: string }>
> = {
  friendly: [
    { label: 'English', text: 'Tell me a fun fact, MAX!' },
    { label: 'Tanglish', text: 'Vanakkam MAX! Epdi irukka?' },
    { label: 'தமிழ்', text: 'வணக்கம் மேக்ஸ்! நீ எப்படி இருக்கிறாய்?' },
  ],
  funny: [
    { label: 'Joke', text: 'Tell me a clever robot joke!' },
    { label: 'Tanglish', text: 'Oru comedy joke sollunga MAX!' },
    { label: 'தமிழ்', text: 'ஒரு ஜாலியான ரோபோ ஜோக் சொல்லு!' },
  ],
  teacher: [
    { label: 'ML', text: 'Explain Machine Learning step by step with an example.' },
    { label: 'Python', text: 'Teach me Python loops with a short code example.' },
    { label: 'Tanglish', text: 'AI na enna? Simple example-oda sollunga.' },
  ],
  professional: [
    { label: 'REST API', text: 'Summarize REST API best practices concisely.' },
    { label: 'Checklist', text: 'Provide a structured code review checklist.' },
    { label: 'தமிழ்', text: 'நேர மேலாண்மைக்கான முக்கிய வழிகளைச் சுருக்கமாகக் கூறுங்கள்.' },
  ],
};

function formatTime(ts: number): string {
  try {
    return new Date(ts).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

function downloadFile(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 500);
}

export function ChatPanel({
  sessions,
  activeSessionId,
  messages,
  personalityMode,
  isThinking,
  isSearching = false,
  onSelectSession,
  onCreateSession,
  onDeleteSession,
  onReplayVoice,
  onRegenerateMessage,
  onSubmitFeedback,
  onClearHistory,
  onQuickPrompt,
  onOpenEmergencySos,
}: ChatPanelProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [commentTargetId, setCommentTargetId] = useState<string | null>(null);
  const [commentText, setCommentText] = useState('');
  const [commentCategory, setCommentCategory] = useState<FeedbackCategory>('unhelpful');
  const [feedbackError, setFeedbackError] = useState<string | null>(null);

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const visibleMessages = useMemo(() => {
    if (!normalizedQuery) return messages;
    return messages.filter((m) => m.text.toLowerCase().includes(normalizedQuery));
  }, [messages, normalizedQuery]);

  useEffect(() => {
    if (normalizedQuery) return;
    const el = scrollRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages, isThinking, normalizedQuery]);

  const handleCopyMessage = async (msg: ChatMessage) => {
    try {
      await navigator.clipboard.writeText(msg.text);
      setCopiedId(msg.id);
      window.setTimeout(() => {
        setCopiedId((cur) => (cur === msg.id ? null : cur));
      }, 1800);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const activeSession = sessions.find((s) => s.id === activeSessionId);

  const handleExportMarkdown = () => {
    const title = activeSession?.title || 'MAX AI Conversation';
    const lines = [
      `# ${title}`,
      `Exported: ${new Date().toISOString()}`,
      '',
      ...messages.map((m) => {
        const speaker = m.role === 'assistant' ? 'MAX AI' : 'You';
        const time = formatTime(m.timestamp);
        const sourcesSection =
          m.sources && m.sources.length > 0
            ? `\n\nSources:\n${m.sources.map((s) => `- [${s.title}](${s.url})`).join('\n')}`
            : '';
        return `### ${speaker} (${time})\n\n${m.text}${sourcesSection}`;
      }),
    ];
    const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'max-chat';
    downloadFile(`${slug}.md`, lines.join('\n\n'), 'text/markdown;charset=utf-8');
    setExportMenuOpen(false);
  };

  const handleExportJson = () => {
    const title = activeSession?.title || 'MAX AI Conversation';
    const payload = JSON.stringify(
      {
        title,
        personalityMode,
        exportedAt: new Date().toISOString(),
        messages,
      },
      null,
      2,
    );
    const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'max-chat';
    downloadFile(`${slug}.json`, payload, 'application/json;charset=utf-8');
    setExportMenuOpen(false);
  };

  const quickPrompts = PERSONALITY_QUICK_PROMPTS[personalityMode];

  return (
    <div className="flex flex-col h-full min-h-0 bg-[#0B1026]">
      {/* Panel Subheader */}
      <div className="px-3.5 py-2.5 border-b border-violet-500/15 shrink-0 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <h2 className="font-display text-sm font-semibold text-slate-100 whitespace-nowrap">
              Chat with MAX
            </h2>
            <span className="text-xs font-medium text-violet-300 whitespace-nowrap">
              · {PERSONALITY_LABELS[personalityMode]}
            </span>
            <span className="text-xs text-slate-400 tabular-nums whitespace-nowrap">
              · {messages.length}
            </span>
          </div>

          <div className="flex items-center gap-1 shrink-0 relative">
            <button
              type="button"
              onClick={() => {
                setSearchOpen((prev) => !prev);
                if (searchOpen) setSearchQuery('');
              }}
              className={`inline-flex items-center justify-center min-h-[32px] min-w-[32px] px-2 rounded-lg text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 ${
                searchOpen
                  ? 'bg-violet-600/30 text-violet-200 border border-violet-400/40'
                  : 'text-slate-300 hover:text-white hover:bg-white/10'
              }`}
              aria-label="Search conversation"
              title="Search messages"
            >
              <Search className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => setExportMenuOpen((prev) => !prev)}
              className="inline-flex items-center justify-center min-h-[32px] min-w-[32px] px-2 rounded-lg text-xs font-medium text-slate-300 hover:text-white hover:bg-white/10 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400"
              aria-label="Export conversation"
              title="Export chat"
            >
              <Download className="w-3.5 h-3.5" />
            </button>

            {exportMenuOpen && (
              <div className="absolute right-0 top-9 z-30 w-40 rounded-xl border border-violet-400/25 bg-[#121836] shadow-xl p-1">
                <button
                  type="button"
                  onClick={handleExportMarkdown}
                  className="w-full text-left px-2.5 py-2 rounded-lg text-xs text-slate-100 hover:bg-violet-600/30 transition-colors"
                >
                  Export Markdown (.md)
                </button>
                <button
                  type="button"
                  onClick={handleExportJson}
                  className="w-full text-left px-2.5 py-2 rounded-lg text-xs text-slate-100 hover:bg-violet-600/30 transition-colors"
                >
                  Export JSON (.json)
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={onClearHistory}
              className="inline-flex items-center gap-1 min-h-[32px] px-2 py-1 rounded-lg text-xs font-medium text-slate-300 hover:text-white hover:bg-white/10 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400"
              aria-label="Clear current chat"
              title="Clear current chat"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Clear</span>
            </button>
          </div>
        </div>

        {/* Multi-Session Bar */}
        <div className="flex items-center gap-1.5">
          <select
            value={activeSessionId}
            onChange={(e) => onSelectSession(e.target.value)}
            aria-label="Select chat session"
            className="flex-1 min-w-0 min-h-[32px] px-2.5 py-1 rounded-lg bg-[#131938] border border-violet-400/20 text-xs text-slate-100 focus:outline-none focus:border-violet-400"
          >
            {sessions.map((session) => (
              <option key={session.id} value={session.id}>
                {session.title} ({session.messages.length})
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={onCreateSession}
            disabled={isThinking}
            className="inline-flex items-center gap-1 min-h-[32px] px-2.5 rounded-lg bg-[#141A3B] hover:bg-[#1E2654] disabled:opacity-50 border border-violet-400/25 text-xs font-medium text-violet-200 whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400"
            title="Start new chat session"
            aria-label="New chat session"
          >
            <MessageSquarePlus className="w-3.5 h-3.5" />
            <span>New</span>
          </button>

          {sessions.length > 1 && (
            <button
              type="button"
              onClick={() => onDeleteSession(activeSessionId)}
              disabled={isThinking}
              className="inline-flex items-center justify-center min-h-[32px] min-w-[32px] rounded-lg bg-[#141A3B] hover:bg-rose-950/70 disabled:opacity-50 border border-violet-400/20 text-slate-300 hover:text-rose-200 shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
              title="Delete current session"
              aria-label="Delete current chat session"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Conversation Search Input */}
        {searchOpen && (
          <div className="flex items-center gap-1.5">
            <div className="relative flex-1">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter messages in this session…"
                autoFocus
                className="w-full min-h-[32px] pl-2.5 pr-7 py-1 rounded-lg bg-[#131938] border border-violet-400/30 text-xs text-white placeholder:text-slate-400 focus:outline-none focus:border-violet-400"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-white"
                  aria-label="Clear search query"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
            {normalizedQuery && (
              <span className="text-[11px] text-violet-300 tabular-nums whitespace-nowrap">
                {visibleMessages.length} match{visibleMessages.length === 1 ? '' : 'es'}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Message List */}
      <div
        ref={scrollRef}
        className="flex-1 min-h-0 overflow-y-auto chat-scroll p-4 space-y-3"
      >
        {visibleMessages.length === 0 ? (
          <p className="text-xs text-slate-400 text-center py-8">
            No messages match "{searchQuery}".
          </p>
        ) : (
          visibleMessages.map((msg) => {
            const isMax = msg.role === 'assistant';
            const isEmergencyCard = Boolean(msg.isEmergencyEphemeral);
            const canRegenerate =
              isMax &&
              !isEmergencyCard &&
              !msg.isStreaming &&
              msg.source !== 'system' &&
              !isThinking;

            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isMax ? 'items-start' : 'items-end'}`}
              >
                <div
                  className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${
                    isEmergencyCard
                      ? 'bg-rose-950/75 text-rose-50 border border-rose-500/60 rounded-tl-sm'
                      : isMax
                        ? 'bg-[#141A3B] text-slate-100 border border-violet-400/20 rounded-tl-sm'
                        : 'bg-violet-600 text-white rounded-tr-sm'
                  }`}
                >
                  {isMax ? (
                    <FormattedMessage
                      text={msg.text}
                      sources={msg.sources}
                      isStreaming={msg.isStreaming}
                    />
                  ) : (
                    <p className="whitespace-pre-wrap break-words">{msg.text}</p>
                  )}

                  {isMax &&
                    msg.isProactive &&
                    !msg.isStreaming &&
                    msg.followUpTopics &&
                    msg.followUpTopics.length > 0 && (
                      <div className="mt-2.5 pt-2 border-t border-violet-400/20 flex flex-wrap gap-1.5">
                        {msg.followUpTopics.map((topicPrompt, idx) => (
                          <button
                            key={`${msg.id}-followup-${idx}`}
                            type="button"
                            disabled={isThinking}
                            onClick={() => onQuickPrompt(topicPrompt)}
                            className="px-2.5 py-1 rounded-lg bg-[#1C244E] hover:bg-violet-600/40 border border-violet-400/25 text-[11px] font-medium text-violet-100 disabled:opacity-50 transition-colors text-left"
                          >
                            {topicPrompt}
                          </button>
                        ))}
                      </div>
                    )}

                  {isEmergencyCard && (
                    <div className="mt-2.5 pt-2.5 border-t border-rose-400/30 flex flex-wrap items-center gap-2">
                      <a
                        href="tel:112"
                        className="min-h-[44px] px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                      >
                        <PhoneCall className="w-4 h-4 shrink-0" />
                        <span>Call 112 · India Emergency</span>
                      </a>
                      {onOpenEmergencySos && (
                        <button
                          type="button"
                          onClick={onOpenEmergencySos}
                          className="min-h-[44px] px-3 py-2 rounded-xl bg-black/35 hover:bg-black/55 border border-rose-300/40 text-rose-100 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                        >
                          <HeartPulse className="w-4 h-4 shrink-0" />
                          <span>Open Full SOS Guide</span>
                        </button>
                      )}
                    </div>
                  )}

                  {isMax && msg.sources && msg.sources.length > 0 && (
                    <div className="mt-2.5 pt-2 border-t border-white/10">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-violet-300/80 mb-1.5 flex items-center gap-1">
                        <Search className="w-3 h-3 shrink-0" />
                        <span>Sources</span>
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {msg.sources.map((src, idx) => (
                          <a
                            key={`${src.url}-${idx}`}
                            href={src.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#0B1026]/80 hover:bg-[#192149] border border-violet-400/25 text-[11px] text-violet-200 hover:text-white transition-colors max-w-full"
                          >
                            <span className="truncate max-w-[180px]">{src.title || src.url}</span>
                            <ExternalLink className="w-2.5 h-2.5 shrink-0 opacity-75" />
                          </a>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <div className="mt-1 flex flex-wrap items-center gap-2 px-1 text-[11px] text-slate-400">
                  <span>{isMax ? 'MAX' : 'You'}</span>
                  {isMax && msg.isProactive && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-violet-300 font-medium">
                        {msg.proactiveTopic || 'Proactive'}
                      </span>
                    </>
                  )}
                  {isMax && msg.personality && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{PERSONALITY_LABELS[msg.personality]}</span>
                    </>
                  )}
                  {isMax && msg.source === 'gemini' && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-violet-300 font-medium">Gemini</span>
                    </>
                  )}
                  {isMax && msg.source === 'backup' && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-medium text-violet-200">
                        {msg.brainLabel || 'Backup Brain'}
                      </span>
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{formatTime(msg.timestamp)}</span>
                  {isMax && msg.emotion && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="capitalize">{msg.emotion}</span>
                    </>
                  )}
                  {isMax && msg.recalledCount && msg.recalledCount > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-emerald-300 font-medium">
                        Memory ({msg.recalledCount})
                      </span>
                    </>
                  )}
                  {isMax && msg.appliedRulesCount && msg.appliedRulesCount > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-sky-300 font-medium">
                        Learned ({msg.appliedRulesCount})
                      </span>
                    </>
                  )}

                  {isMax && !msg.isStreaming && (
                    <div className="inline-flex items-center gap-2 ml-1">
                      <button
                        type="button"
                        onClick={() => onReplayVoice(msg)}
                        className="inline-flex items-center gap-1 text-violet-300 hover:text-violet-200 transition-colors focus-visible:outline-none focus-visible:underline"
                        aria-label="Play MAX voice for this message"
                      >
                        <Volume2 className="w-3 h-3" />
                        <span>Speak</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleCopyMessage(msg)}
                        className="inline-flex items-center gap-1 text-slate-300 hover:text-white transition-colors focus-visible:outline-none focus-visible:underline"
                        aria-label="Copy MAX response"
                      >
                        {copiedId === msg.id ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-400" />
                            <span className="text-emerald-300">Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>

                      {canRegenerate && (
                        <button
                          type="button"
                          onClick={() => onRegenerateMessage(msg)}
                          className="inline-flex items-center gap-1 text-slate-300 hover:text-violet-200 transition-colors focus-visible:outline-none focus-visible:underline"
                          aria-label="Regenerate this response"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Retry</span>
                        </button>
                      )}

                      {onSubmitFeedback && msg.source !== 'system' && !isEmergencyCard && (
                        <span className="inline-flex items-center gap-1 ml-0.5">
                          <button
                            type="button"
                            onClick={() => {
                              setCommentTargetId(null);
                              setFeedbackError(null);
                              onSubmitFeedback(msg, 'positive');
                            }}
                            className={`p-1 rounded transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-emerald-400 ${
                              msg.feedbackRating === 'positive'
                                ? 'text-emerald-300 bg-emerald-500/20'
                                : 'text-slate-400 hover:text-emerald-300 hover:bg-white/5'
                            }`}
                            aria-label="Helpful response"
                            title="Helpful response"
                          >
                            <ThumbsUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setFeedbackError(null);
                              if (commentTargetId === msg.id) {
                                setCommentTargetId(null);
                              } else {
                                setCommentTargetId(msg.id);
                                setCommentText('');
                                setCommentCategory('unhelpful');
                              }
                            }}
                            className={`p-1 rounded transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-rose-400 ${
                              msg.feedbackRating === 'negative' || commentTargetId === msg.id
                                ? 'text-rose-300 bg-rose-500/20'
                                : 'text-slate-400 hover:text-rose-300 hover:bg-white/5'
                            }`}
                            aria-label="Needs improvement"
                            title="Give improvement feedback"
                          >
                            <ThumbsDown className="w-3 h-3" />
                          </button>
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {isMax && commentTargetId === msg.id && onSubmitFeedback && (
                  <div className="mt-1.5 w-full max-w-[90%] rounded-xl border border-rose-400/30 bg-[#0F1532] p-2.5 space-y-2 text-xs">
                    <div className="flex flex-wrap gap-1">
                      {(
                        [
                          { id: 'incorrect', label: 'Incorrect' },
                          { id: 'incomplete', label: 'Too Brief / Missing Steps' },
                          { id: 'tone_or_language', label: 'Wrong Language / Tone' },
                          { id: 'unhelpful', label: 'Unhelpful' },
                        ] as const
                      ).map((cat) => (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => setCommentCategory(cat.id)}
                          className={`px-2 py-0.5 rounded-md border text-[11px] transition-colors ${
                            commentCategory === cat.id
                              ? 'bg-rose-500/25 border-rose-400/50 text-rose-100'
                              : 'bg-[#141A3B] border-violet-400/20 text-slate-300 hover:text-white'
                          }`}
                        >
                          {cat.label}
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={commentText}
                        onChange={(e) => setCommentText(e.target.value)}
                        placeholder="Optional: how should MAX improve?"
                        className="flex-1 min-w-0 min-h-[32px] px-2.5 py-1 rounded-lg bg-[#0A0F24] border border-violet-400/25 text-xs text-white placeholder:text-slate-400 focus:outline-none focus:border-violet-400"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const res = onSubmitFeedback(
                            msg,
                            'negative',
                            commentText,
                            commentCategory,
                          );
                          if (!res.ok) {
                            setFeedbackError(res.error || 'Could not save feedback.');
                            return;
                          }
                          setCommentTargetId(null);
                          setCommentText('');
                          setFeedbackError(null);
                        }}
                        className="min-h-[32px] px-2.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-semibold shrink-0"
                      >
                        Send
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCommentTargetId(null);
                          setFeedbackError(null);
                        }}
                        className="min-h-[32px] px-2 rounded-lg bg-[#141A3B] hover:bg-[#1E2654] text-slate-300 text-[11px] shrink-0"
                      >
                        Cancel
                      </button>
                    </div>

                    {feedbackError && (
                      <p className="text-[11px] text-rose-300">{feedbackError}</p>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}

        {isThinking && !messages.some((m) => m.isStreaming) && (
          <div className="flex items-start">
            <div className="rounded-2xl rounded-tl-sm bg-[#141A3B] border border-violet-400/20 px-3.5 py-2.5 text-sm text-violet-200">
              {isSearching ? 'Searching live web sources…' : 'MAX is thinking…'}
            </div>
          </div>
        )}
      </div>

      {/* Personality-Adaptive Quick Starters */}
      <div className="px-4 py-2 border-t border-violet-500/10 flex items-center gap-1.5 overflow-x-auto shrink-0">
        {quickPrompts.map((q) => (
          <button
            key={`${personalityMode}-${q.label}`}
            type="button"
            disabled={isThinking}
            onClick={() => onQuickPrompt(q.text)}
            className="min-h-[34px] px-3 py-1 rounded-lg bg-[#141A3B] hover:bg-[#1E2654] disabled:opacity-50 border border-violet-400/20 text-xs text-slate-200 whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400"
          >
            {q.label}: {q.text}
          </button>
        ))}
      </div>
    </div>
  );
}
