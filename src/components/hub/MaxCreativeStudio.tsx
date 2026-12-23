import { useEffect, useRef, useState } from 'react';
import { Download, Loader2, Palette, Presentation, Sparkles, Trash2 } from 'lucide-react';
import { sendChatMessage } from '../../services/api';
import {
  generateLocalIdeas,
  generateLocalPresentation,
  generateLocalStory,
  loadCreativeDrafts,
  POSTER_THEMES,
  saveCreativeDrafts,
} from '../../services/creativeStudioData';
import type { CreativeDraft } from '../../types/ultimateHub';
import type { LanguageMode, PersonalityMode } from '../../types/robot';

type CreativeTab = 'story' | 'poster' | 'slides' | 'writing';

interface MaxCreativeStudioProps {
  languageMode: LanguageMode;
  personalityMode: PersonalityMode;
}

export function MaxCreativeStudio({ languageMode, personalityMode }: MaxCreativeStudioProps) {
  const [tab, setTab] = useState<CreativeTab>('poster');
  const [drafts, setDrafts] = useState<CreativeDraft[]>(() => loadCreativeDrafts());

  // Poster Studio
  const [posterTitle, setPosterTitle] = useState('MAX AI SUMMIT 2026');
  const [posterSubtitle, setPosterSubtitle] = useState('Exploring Robotics, Space & Creative Code');
  const [posterFooter, setPosterFooter] = useState('Created in MAX Creative Studio');
  const [themeId, setThemeId] = useState(POSTER_THEMES[0].id);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Story / Ideas / Slides / Writing
  const [topic, setTopic] = useState('');
  const [genre, setGenre] = useState('Sci-Fi');
  const [outputTitle, setOutputTitle] = useState('');
  const [outputText, setOutputText] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  useEffect(() => {
    saveCreativeDrafts(drafts);
  }, [drafts]);

  // Draw live Poster PNG canvas
  useEffect(() => {
    if (tab !== 'poster') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const theme = POSTER_THEMES.find((t) => t.id === themeId) || POSTER_THEMES[0];
    const W = canvas.width;
    const H = canvas.height;

    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, theme.bgStart);
    grad.addColorStop(1, theme.bgEnd);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Subtle geometric accent rings
    ctx.strokeStyle = `${theme.accent}40`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(W * 0.85, H * 0.18, 120, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(W * 0.12, H * 0.86, 150, 0, Math.PI * 2);
    ctx.stroke();

    // Accent bar
    ctx.fillStyle = theme.accent;
    ctx.fillRect(48, 130, 88, 6);

    // Wrap title text nicely
    ctx.fillStyle = theme.text;
    ctx.font = 'bold 46px system-ui, sans-serif';
    const words = (posterTitle || 'Untitled Poster').split(/\s+/);
    let line = '';
    let y = 205;
    for (const word of words) {
      const test = line ? `${line} ${word}` : word;
      if (ctx.measureText(test).width > W - 96) {
        ctx.fillText(line, 48, y);
        line = word;
        y += 56;
      } else {
        line = test;
      }
    }
    if (line) ctx.fillText(line, 48, y);

    ctx.fillStyle = theme.subtext;
    ctx.font = '22px system-ui, sans-serif';
    ctx.fillText(posterSubtitle.slice(0, 68), 48, y + 52);

    ctx.fillStyle = `${theme.text}b0`;
    ctx.font = '16px system-ui, sans-serif';
    ctx.fillText(posterFooter.slice(0, 56), 48, H - 48);
  }, [posterFooter, posterSubtitle, posterTitle, tab, themeId]);

  const handleDownloadPoster = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(posterTitle || 'max-poster').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`;
    a.click();
  };

  const handleGenerateLocal = (mode: 'story' | 'ideas' | 'slides') => {
    setAiError(null);
    const res =
      mode === 'story'
        ? generateLocalStory(topic, genre)
        : mode === 'ideas'
          ? generateLocalIdeas(topic)
          : generateLocalPresentation(topic, 5);
    setOutputTitle(res.title);
    setOutputText(res.content);
  };

  const handleEnhanceWithAI = async () => {
    setAiError(null);
    setAiBusy(true);
    try {
      const prompt =
        tab === 'story'
          ? `Write a vivid, engaging short ${genre} story about: ${topic || 'a friendly robot exploring Earth'}. Keep it under 220 words with a clear title.`
          : tab === 'slides'
            ? `Create a clean 5-slide presentation outline with bullet points and speaker tips on: ${topic || 'Artificial Intelligence in Daily Life'}.`
            : `Act as a creative writing assistant. Improve and polish this idea or paragraph:\n${outputText || topic || 'A bright morning discovering a new invention.'}`;
      const res = await sendChatMessage(prompt, [], languageMode, { personalityMode });
      setOutputTitle(topic.trim() || 'MAX AI Draft');
      setOutputText(res.reply);
    } catch (err) {
      setAiError(
        err instanceof Error
          ? err.message
          : 'Could not reach MAX AI. Use Generate Local for instant offline drafts.',
      );
    } finally {
      setAiBusy(false);
    }
  };

  const handleSaveDraft = () => {
    if (!outputText.trim()) return;
    const next: CreativeDraft = {
      id: `draft-${Date.now()}`,
      kind: tab === 'slides' ? 'slides' : tab === 'story' ? 'story' : 'writing',
      title: outputTitle || 'Saved Creation',
      content: outputText,
      createdAt: Date.now(),
    };
    setDrafts((prev) => [next, ...prev]);
  };

  return (
    <div className="flex flex-col gap-4" data-testid="hub-creative-studio">
      {/* Sub Tabs */}
      <div className="flex flex-wrap gap-1.5 p-1 rounded-xl bg-[#0A0F24] border border-violet-400/20 self-start">
        {([
          { id: 'poster', label: 'Poster Designer', icon: Palette },
          { id: 'story', label: 'Story & Ideas', icon: Sparkles },
          { id: 'slides', label: 'Presentation', icon: Presentation },
          { id: 'writing', label: 'Writing Studio', icon: Sparkles },
        ] as const).map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTab(t.id);
                setAiError(null);
              }}
              className={`inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg text-xs font-semibold transition-colors ${
                tab === t.id ? 'bg-violet-600 text-white' : 'text-slate-300 hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Poster Designer */}
      {tab === 'poster' && (
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_310px] gap-4">
          <div className="rounded-2xl overflow-hidden border border-violet-400/30 bg-[#070b1a]">
            <canvas
              ref={canvasRef}
              width={640}
              height={420}
              className="w-full h-auto block"
              aria-label="Live poster canvas preview"
            />
          </div>

          <div className="rounded-2xl border border-violet-400/25 bg-[#0F1532] p-4 space-y-3 text-xs">
            <label className="block space-y-1">
              <span className="text-slate-300 font-medium">Headline</span>
              <input
                type="text"
                value={posterTitle}
                onChange={(e) => setPosterTitle(e.target.value)}
                className="w-full min-h-[38px] rounded-lg bg-[#080C1E] border border-violet-400/25 px-3 text-white"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-slate-300 font-medium">Subtitle</span>
              <input
                type="text"
                value={posterSubtitle}
                onChange={(e) => setPosterSubtitle(e.target.value)}
                className="w-full min-h-[38px] rounded-lg bg-[#080C1E] border border-violet-400/25 px-3 text-white"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-slate-300 font-medium">Footer</span>
              <input
                type="text"
                value={posterFooter}
                onChange={(e) => setPosterFooter(e.target.value)}
                className="w-full min-h-[38px] rounded-lg bg-[#080C1E] border border-violet-400/25 px-3 text-white"
              />
            </label>
            <div className="space-y-1">
              <span className="text-slate-300 font-medium">Color Theme</span>
              <div className="grid grid-cols-2 gap-1.5">
                {POSTER_THEMES.map((theme) => (
                  <button
                    key={theme.id}
                    type="button"
                    onClick={() => setThemeId(theme.id)}
                    className={`min-h-[34px] rounded-lg border text-[11px] font-medium ${
                      themeId === theme.id
                        ? 'border-sky-400 bg-sky-500/20 text-white'
                        : 'border-violet-400/20 bg-[#141A3B] text-slate-300'
                    }`}
                  >
                    {theme.label}
                  </button>
                ))}
              </div>
            </div>
            <button
              type="button"
              onClick={handleDownloadPoster}
              className="w-full inline-flex items-center justify-center gap-2 min-h-[42px] rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold"
            >
              <Download className="w-4 h-4" />
              <span>Export PNG Poster</span>
            </button>
            <p className="text-[10px] text-slate-400 leading-snug">
              Rendered locally on HTML5 Canvas for instant export (no external image generation API is configured on this server).
            </p>
          </div>
        </div>
      )}

      {/* Story / Ideas / Slides / Writing */}
      {tab !== 'poster' && (
        <div className="space-y-3">
          <div className="rounded-2xl border border-violet-400/25 bg-[#0F1532] p-3.5 space-y-2.5">
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder={
                  tab === 'story'
                    ? 'Story topic (e.g., lost satellite above Mars)…'
                    : tab === 'slides'
                      ? 'Presentation topic (e.g., Solar Energy in India)…'
                      : 'Writing prompt or goal…'
                }
                className="flex-1 min-h-[42px] rounded-xl bg-[#080C1E] border border-violet-400/25 px-3 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-sky-400"
              />
              {tab === 'story' && (
                <select
                  value={genre}
                  onChange={(e) => setGenre(e.target.value)}
                  className="min-h-[42px] rounded-xl bg-[#080C1E] border border-violet-400/25 px-3 text-xs text-slate-200"
                >
                  <option>Sci-Fi</option>
                  <option>Adventure</option>
                  <option>Comedy</option>
                  <option>Inspirational</option>
                </select>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              {tab === 'story' && (
                <>
                  <button
                    type="button"
                    onClick={() => handleGenerateLocal('story')}
                    className="min-h-[38px] px-3.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold"
                  >
                    Generate Story (Local)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleGenerateLocal('ideas')}
                    className="min-h-[38px] px-3.5 rounded-xl bg-[#141A3B] hover:bg-[#1E2654] border border-violet-400/30 text-slate-100 text-xs font-semibold"
                  >
                    5 Ideas (Local)
                  </button>
                </>
              )}
              {tab === 'slides' && (
                <button
                  type="button"
                  onClick={() => handleGenerateLocal('slides')}
                  className="min-h-[38px] px-3.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold"
                >
                  Build 5-Slide Deck (Local)
                </button>
              )}
              <button
                type="button"
                disabled={aiBusy}
                onClick={() => void handleEnhanceWithAI()}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-xl bg-sky-600/30 hover:bg-sky-600/45 border border-sky-400/45 text-white text-xs font-semibold disabled:opacity-50"
              >
                {aiBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                <span>Enhance with MAX AI</span>
              </button>
            </div>
          </div>

          {aiError && (
            <div className="rounded-xl border border-rose-400/40 bg-rose-950/50 p-3 text-xs text-rose-200">
              {aiError}
            </div>
          )}

          <div className="space-y-2">
            <input
              type="text"
              value={outputTitle}
              onChange={(e) => setOutputTitle(e.target.value)}
              placeholder="Title"
              className="w-full min-h-[38px] rounded-xl bg-[#0A0F24] border border-violet-400/20 px-3 text-sm font-semibold text-white"
            />
            <textarea
              value={outputText}
              onChange={(e) => setOutputText(e.target.value)}
              placeholder="Your generated story, ideas, slide outline, or draft appears here — edit freely!"
              className="w-full min-h-[190px] rounded-2xl bg-[#0A0F24] border border-violet-400/25 p-3.5 text-sm text-slate-100 leading-relaxed focus:outline-none focus:border-sky-400"
            />
            <button
              type="button"
              onClick={handleSaveDraft}
              disabled={!outputText.trim()}
              className="min-h-[38px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold disabled:opacity-40"
            >
              Save Draft Locally
            </button>
          </div>
        </div>
      )}

      {/* Saved Drafts */}
      {drafts.length > 0 && (
        <div className="pt-2 border-t border-violet-400/20 space-y-2">
          <p className="text-xs font-semibold text-violet-200">Saved Drafts ({drafts.length})</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {drafts.slice(0, 4).map((d) => (
              <div
                key={d.id}
                className="flex items-start justify-between gap-2 rounded-xl border border-violet-400/20 bg-[#101634] p-3"
              >
                <button
                  type="button"
                  onClick={() => {
                    setTab(d.kind === 'slides' ? 'slides' : d.kind === 'story' ? 'story' : 'writing');
                    setOutputTitle(d.title);
                    setOutputText(d.content);
                  }}
                  className="text-left min-w-0 flex-1"
                >
                  <p className="text-xs font-semibold text-white truncate">{d.title}</p>
                  <p className="text-[11px] text-slate-400 truncate mt-0.5">{d.content}</p>
                </button>
                <button
                  type="button"
                  onClick={() => setDrafts((prev) => prev.filter((item) => item.id !== d.id))}
                  aria-label="Delete draft"
                  className="p-1 text-slate-500 hover:text-rose-300"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
