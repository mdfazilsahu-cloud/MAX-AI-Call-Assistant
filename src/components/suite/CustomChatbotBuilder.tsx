import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Download,
  Edit3,
  Loader2,
  Plus,
  RefreshCw,
  Send,
  Trash2,
} from 'lucide-react';
import { sendCustomChatbotMessage } from '../../services/appCreatorApi';
import {
  createSuiteId,
  downloadSuiteFile,
  getTodayDateString,
} from '../../services/productivityStorage';
import type {
  BotLanguage,
  ChatbotBuilderState,
  CustomBotMessage,
  CustomChatbotConfig,
} from '../../types/productivitySuite';

interface CustomChatbotBuilderProps {
  state: ChatbotBuilderState;
  onChange: (next: ChatbotBuilderState) => void;
}

const ACCENT_COLORS = ['#38bdf8', '#a78bfa', '#34d399', '#f59e0b', '#fb7185', '#22d3ee'];

export function CustomChatbotBuilder({ state, onChange }: CustomChatbotBuilderProps) {
  const [editingBotId, setEditingBotId] = useState<string | null>(null);
  const [showConfigForm, setShowConfigForm] = useState(false);

  const [bName, setBName] = useState('');
  const [bPurpose, setBPurpose] = useState('');
  const [bPersonality, setBPersonality] = useState('');
  const [bLanguage, setBLanguage] = useState<BotLanguage>('english');
  const [bSystem, setBSystem] = useState('');
  const [bWelcome, setBWelcome] = useState('');

  const [messageInput, setMessageInput] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [chatError, setChatError] = useState<{
    message: string;
    status?: number;
    retryText?: string;
  } | null>(null);

  const bottomRef = useRef<HTMLDivElement | null>(null);

  const activeBot = useMemo(
    () => state.bots.find((b) => b.id === state.activeBotId) || state.bots[0] || null,
    [state.bots, state.activeBotId],
  );

  const activeMessages = useMemo(
    () => (activeBot ? state.conversations[activeBot.id] || [] : []),
    [activeBot, state.conversations],
  );

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeMessages.length, isSending]);

  const openBotEditor = (bot?: CustomChatbotConfig) => {
    if (bot) {
      setEditingBotId(bot.id);
      setBName(bot.name);
      setBPurpose(bot.purpose);
      setBPersonality(bot.personality);
      setBLanguage(bot.language);
      setBSystem(bot.systemInstruction);
      setBWelcome(bot.welcomeMessage);
    } else {
      setEditingBotId(null);
      setBName('');
      setBPurpose('');
      setBPersonality('Helpful, friendly specialist');
      setBLanguage('english');
      setBSystem('');
      setBWelcome('Hello! How can I help you today?');
    }
    setShowConfigForm(true);
    setChatError(null);
  };

  const handleSaveBot = () => {
    const name = bName.trim();
    if (!name) return;
    const now = Date.now();
    const welcome = bWelcome.trim() || `Hi! I'm ${name}. How can I assist you?`;
    const bot: CustomChatbotConfig = {
      id: editingBotId || createSuiteId('bot'),
      name,
      purpose: bPurpose.trim(),
      personality: bPersonality.trim(),
      language: bLanguage,
      systemInstruction: bSystem.trim(),
      welcomeMessage: welcome,
      accentColor: editingBotId
        ? state.bots.find((b) => b.id === editingBotId)?.accentColor || ACCENT_COLORS[0]
        : ACCENT_COLORS[state.bots.length % ACCENT_COLORS.length],
      createdAt: editingBotId
        ? state.bots.find((b) => b.id === editingBotId)?.createdAt || now
        : now,
      updatedAt: now,
    };

    const nextBots = editingBotId
      ? state.bots.map((b) => (b.id === editingBotId ? bot : b))
      : [bot, ...state.bots];
    const nextConversations = { ...state.conversations };
    if (!nextConversations[bot.id] || nextConversations[bot.id].length === 0) {
      nextConversations[bot.id] = [
        { id: createSuiteId('msg'), role: 'assistant', content: welcome, timestamp: now },
      ];
    }

    onChange({
      bots: nextBots,
      activeBotId: bot.id,
      conversations: nextConversations,
    });
    setShowConfigForm(false);
  };

  const handleDeleteBot = (id: string) => {
    const nextBots = state.bots.filter((b) => b.id !== id);
    const nextConv = { ...state.conversations };
    delete nextConv[id];
    onChange({
      bots: nextBots,
      activeBotId: state.activeBotId === id ? nextBots[0]?.id || null : state.activeBotId,
      conversations: nextConv,
    });
  };

  const handleSend = async (overrideText?: string, forceRetry = false) => {
    if (!activeBot) return;
    const text = (overrideText !== undefined ? overrideText : messageInput).trim();
    if (!text || isSending) return;

    const priorMsgs = activeMessages;
    const userMsg: CustomBotMessage = {
      id: createSuiteId('msg'),
      role: 'user',
      content: text,
      timestamp: Date.now(),
    };

    const withUser = overrideText
      ? priorMsgs
      : [...priorMsgs, userMsg];

    if (!overrideText) {
      onChange({
        ...state,
        activeBotId: activeBot.id,
        conversations: { ...state.conversations, [activeBot.id]: withUser },
      });
      setMessageInput('');
    }

    setIsSending(true);
    setChatError(null);

    try {
      const historyForApi = priorMsgs
        .slice(-14)
        .map((m) => ({ role: m.role, content: m.content }));
      const res = await sendCustomChatbotMessage({
        message: text,
        history: historyForApi,
        bot: {
          name: activeBot.name,
          purpose: activeBot.purpose,
          personality: activeBot.personality,
          language: activeBot.language,
          systemInstruction: activeBot.systemInstruction,
        },
        forceRetry,
      });

      const assistantMsg: CustomBotMessage = {
        id: createSuiteId('msg'),
        role: 'assistant',
        content: res.reply,
        timestamp: Date.now(),
        model: res.model,
      };
      onChange({
        ...state,
        activeBotId: activeBot.id,
        conversations: {
          ...state.conversations,
          [activeBot.id]: [...withUser, assistantMsg],
        },
      });
    } catch (err) {
      const apiErr = err as { message?: string; status?: number };
      setChatError({
        message:
          apiErr?.message ||
          'Could not reach Gemini AI right now. No fake reply was generated.',
        status: apiErr?.status,
        retryText: text,
      });
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="h-full flex flex-col lg:grid lg:grid-cols-12 overflow-hidden">
      {/* LEFT: Bot List */}
      <aside className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-slate-800 bg-[#090E23] p-3 flex flex-col max-h-[38%] lg:max-h-none overflow-y-auto space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-white">AI Chatbot Builder</h2>
            <p className="text-[11px] text-slate-400">Powered by server-side Gemini API</p>
          </div>
          <button
            type="button"
            onClick={() => openBotEditor()}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-gradient-to-r from-cyan-500 to-violet-600 text-xs font-bold text-white shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Bot</span>
          </button>
        </div>

        <div className="space-y-2">
          {state.bots.map((bot) => (
            <div
              key={bot.id}
              onClick={() => {
                onChange({ ...state, activeBotId: bot.id });
                setShowConfigForm(false);
                setChatError(null);
              }}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  onChange({ ...state, activeBotId: bot.id });
                  setShowConfigForm(false);
                }
              }}
              className={`rounded-xl border p-3 cursor-pointer transition-colors ${
                activeBot?.id === bot.id
                  ? 'border-cyan-400/60 bg-cyan-950/30'
                  : 'border-slate-800 bg-[#0D1330] hover:border-slate-700'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
                    style={{ backgroundColor: `${bot.accentColor}25`, border: `1px solid ${bot.accentColor}66` }}
                  >
                    <Bot className="w-4 h-4" style={{ color: bot.accentColor }} />
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white truncate">{bot.name}</div>
                    <div className="text-[10px] text-slate-400 capitalize">{bot.language}</div>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      openBotEditor(bot);
                    }}
                    className="p-1 text-slate-400 hover:text-cyan-300"
                    aria-label={`Edit ${bot.name}`}
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeleteBot(bot.id);
                    }}
                    className="p-1 text-slate-400 hover:text-rose-300"
                    aria-label={`Delete ${bot.name}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              {bot.purpose && (
                <p className="text-[11px] text-slate-400 mt-1.5 line-clamp-2">{bot.purpose}</p>
              )}
            </div>
          ))}
        </div>
      </aside>

      {/* RIGHT: Config Form or Live Chat */}
      <section className="lg:col-span-8 flex-1 min-h-0 flex flex-col bg-[#070B1A] overflow-hidden">
        {showConfigForm ? (
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-3 max-w-2xl">
            <h3 className="text-base font-bold text-white">
              {editingBotId ? 'Edit Specialized Chatbot' : 'Create Specialized Chatbot'}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="text-xs space-y-1">
                <span className="text-slate-400">Chatbot Name *</span>
                <input
                  type="text"
                  value={bName}
                  onChange={(e) => setBName(e.target.value)}
                  placeholder="e.g. Python Mentor"
                  className="w-full rounded-lg border border-slate-700 bg-[#0D1330] px-3 py-2 text-white"
                />
              </label>
              <label className="text-xs space-y-1">
                <span className="text-slate-400">Response Language</span>
                <select
                  value={bLanguage}
                  onChange={(e) => setBLanguage(e.target.value as BotLanguage)}
                  className="w-full rounded-lg border border-slate-700 bg-[#0D1330] px-3 py-2 text-white"
                >
                  <option value="english">English</option>
                  <option value="tamil">Tamil (தமிழ்)</option>
                  <option value="tanglish">Tanglish</option>
                  <option value="auto">Auto Detect</option>
                </select>
              </label>
            </div>
            <label className="block text-xs space-y-1">
              <span className="text-slate-400">Purpose</span>
              <input
                type="text"
                value={bPurpose}
                onChange={(e) => setBPurpose(e.target.value)}
                placeholder="What should this bot help users accomplish?"
                className="w-full rounded-lg border border-slate-700 bg-[#0D1330] px-3 py-2 text-white"
              />
            </label>
            <label className="block text-xs space-y-1">
              <span className="text-slate-400">Personality & Tone</span>
              <input
                type="text"
                value={bPersonality}
                onChange={(e) => setBPersonality(e.target.value)}
                placeholder="e.g. Calm, concise, encouraging coach"
                className="w-full rounded-lg border border-slate-700 bg-[#0D1330] px-3 py-2 text-white"
              />
            </label>
            <label className="block text-xs space-y-1">
              <span className="text-slate-400">System Instructions</span>
              <textarea
                rows={4}
                value={bSystem}
                onChange={(e) => setBSystem(e.target.value)}
                placeholder="Specific rules for how this assistant should respond..."
                className="w-full rounded-lg border border-slate-700 bg-[#0D1330] px-3 py-2 text-white"
              />
            </label>
            <label className="block text-xs space-y-1">
              <span className="text-slate-400">Welcome Message</span>
              <input
                type="text"
                value={bWelcome}
                onChange={(e) => setBWelcome(e.target.value)}
                placeholder="First greeting shown in chat..."
                className="w-full rounded-lg border border-slate-700 bg-[#0D1330] px-3 py-2 text-white"
              />
            </label>
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={handleSaveBot}
                className="px-4 py-2 rounded-lg bg-gradient-to-r from-cyan-500 to-violet-600 text-xs font-bold text-white"
              >
                Save Chatbot
              </button>
              <button
                type="button"
                onClick={() => setShowConfigForm(false)}
                className="px-4 py-2 rounded-lg border border-slate-700 text-xs text-slate-300"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : !activeBot ? (
          <div className="flex-1 flex items-center justify-center p-6 text-xs text-slate-500">
            Create your first custom AI chatbot on the left.
          </div>
        ) : (
          <>
            <div className="shrink-0 px-4 py-2.5 border-b border-slate-800 bg-[#0B112B] flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-sm font-bold text-white truncate">{activeBot.name}</div>
                <div className="text-[11px] text-slate-400 truncate">
                  {activeBot.personality || 'Custom AI'} · Language: {activeBot.language}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    downloadSuiteFile(
                      `${activeBot.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${getTodayDateString()}.json`,
                      JSON.stringify({ bot: activeBot, messages: activeMessages }, null, 2),
                      'application/json;charset=utf-8',
                    )
                  }
                  className="p-1.5 rounded-lg border border-slate-700 text-slate-300 hover:text-white"
                  title="Export bot & chat JSON"
                >
                  <Download className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onChange({
                      ...state,
                      conversations: {
                        ...state.conversations,
                        [activeBot.id]: [
                          {
                            id: createSuiteId('msg'),
                            role: 'assistant',
                            content: activeBot.welcomeMessage,
                            timestamp: Date.now(),
                          },
                        ],
                      },
                    })
                  }
                  className="px-2 py-1 rounded-lg border border-slate-700 text-[11px] text-slate-300 hover:text-white"
                >
                  Clear Chat
                </button>
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3">
              {activeMessages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                      msg.role === 'user'
                        ? 'bg-gradient-to-r from-cyan-600/80 to-violet-600/80 text-white'
                        : 'bg-[#0D1330] border border-slate-800 text-slate-100'
                    }`}
                  >
                    <div>{msg.content}</div>
                    {msg.model && (
                      <div className="text-[9px] text-cyan-300/70 mt-1 font-mono">{msg.model}</div>
                    )}
                  </div>
                </div>
              ))}
              {isSending && (
                <div className="flex justify-start">
                  <div className="inline-flex items-center gap-2 rounded-2xl px-3.5 py-2 bg-[#0D1330] border border-slate-800 text-xs text-cyan-200">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Thinking with Gemini…</span>
                  </div>
                </div>
              )}
              {chatError && (
                <div
                  className="rounded-xl border border-rose-500/40 bg-rose-950/50 p-3 text-xs text-rose-100"
                  role="alert"
                >
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-rose-200">
                        {chatError.status === 429
                          ? 'Gemini Quota Limit Reached'
                          : 'Gemini AI Unavailable'}
                      </div>
                      <p className="mt-0.5 opacity-90">{chatError.message}</p>
                      {chatError.retryText && (
                        <button
                          type="button"
                          onClick={() => void handleSend(chatError.retryText, true)}
                          className="mt-2 inline-flex items-center gap-1 px-2.5 py-1 rounded border border-rose-400/40 bg-rose-900/50 text-[11px] font-semibold text-white"
                        >
                          <RefreshCw className="w-3 h-3" />
                          <span>Retry</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}
              <div ref={bottomRef} />
            </div>

            <div className="shrink-0 p-3 border-t border-slate-800 bg-[#090E23] flex gap-2">
              <input
                type="text"
                value={messageInput}
                onChange={(e) => setMessageInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && !isSending && void handleSend()}
                placeholder={`Message ${activeBot.name}...`}
                className="flex-1 min-w-0 rounded-xl border border-slate-700 bg-[#0D1330] px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-400"
              />
              <button
                type="button"
                disabled={isSending || !messageInput.trim()}
                onClick={() => void handleSend()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-violet-600 disabled:opacity-50 text-xs font-bold text-white"
              >
                <Send className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Send</span>
              </button>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
