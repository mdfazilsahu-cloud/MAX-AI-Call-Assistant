import { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, Bug, Loader2, Play, Sparkles } from 'lucide-react';
import { sendChatMessage } from '../../services/api';
import {
  analyzeCodeLocally,
  CODING_LANGUAGES,
  CODING_LESSONS,
  DEFAULT_CODE_TEMPLATES,
} from '../../services/codingStudioData';
import type { CodingLanguage, LocalCodeAnalysis } from '../../types/ultimateHub';
import type { LanguageMode, PersonalityMode } from '../../types/robot';
import { FormattedMessage } from '../FormattedMessage';

interface MaxCodingStudioProps {
  languageMode: LanguageMode;
  personalityMode: PersonalityMode;
}

export function MaxCodingStudio({ languageMode, personalityMode }: MaxCodingStudioProps) {
  const [language, setLanguage] = useState<CodingLanguage>('javascript');
  const [codeByLang, setCodeByLang] = useState<Record<CodingLanguage, string>>(() => ({
    ...DEFAULT_CODE_TEMPLATES,
  }));
  const [consoleLogs, setConsoleLogs] = useState<string[]>([]);
  const [previewSrcDoc, setPreviewSrcDoc] = useState('');
  const [analysis, setAnalysis] = useState<LocalCodeAnalysis | null>(null);
  const [aiReply, setAiReply] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiBusy, setAiBusy] = useState(false);

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const currentCode = codeByLang[language];
  const langMeta = useMemo(
    () => CODING_LANGUAGES.find((l) => l.id === language)!,
    [language],
  );
  const lessonsForLang = useMemo(
    () => CODING_LESSONS.filter((l) => l.language === language),
    [language],
  );

  // Listen safely for postMessage logs from the isolated sandbox iframe
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source !== iframeRef.current?.contentWindow) return;
      const payload = event.data as { __maxSandbox?: boolean; type?: string; text?: string };
      if (!payload || !payload.__maxSandbox) return;
      const prefix = payload.type === 'error' ? 'ERROR: ' : payload.type === 'warn' ? 'WARN: ' : '';
      setConsoleLogs((prev) => [...prev.slice(-49), `${prefix}${String(payload.text ?? '')}`]);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  const handleRun = () => {
    setConsoleLogs([]);
    setAnalysis(analyzeCodeLocally(language, currentCode));

    if (language === 'javascript') {
      const wrapped = `<!DOCTYPE html><html><body style="background:#070b1a;color:#e2e8f0;font-family:monospace;padding:10px;font-size:12px;">
        <div id="out"></div>
        <script>
          (function(){
            const send = (type, args) => {
              const text = args.map(a => {
                try { return typeof a === 'object' ? JSON.stringify(a) : String(a); }
                catch { return String(a); }
              }).join(' ');
              window.parent.postMessage({ __maxSandbox: true, type, text }, '*');
              const div = document.createElement('div');
              div.textContent = (type === 'error' ? 'ERROR: ' : '') + text;
              div.style.color = type === 'error' ? '#fda4af' : '#7dd3fc';
              document.getElementById('out').appendChild(div);
            };
            console.log = (...a) => send('log', a);
            console.warn = (...a) => send('warn', a);
            console.error = (...a) => send('error', a);
            window.onerror = (m) => send('error', [m]);
            try {
              ${currentCode.replace(/<\/script>/gi, '<\\/script>')}
            } catch (err) {
              send('error', [err && err.message ? err.message : String(err)]);
            }
          })();
        </script></body></html>`;
      setPreviewSrcDoc(wrapped);
    } else if (language === 'html') {
      setPreviewSrcDoc(currentCode);
    } else if (language === 'css') {
      setPreviewSrcDoc(
        `<!DOCTYPE html><html><head><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#070b1a;font-family:system-ui,sans-serif;padding:16px;}${currentCode}</style></head><body><div class="demo-card"><h3>Live CSS Preview</h3><p>Edit styles on the left and press Run to refresh this card.</p></div></body></html>`,
      );
    } else {
      setPreviewSrcDoc('');
    }
  };

  const handleAskMax = async (task: 'explain' | 'debug') => {
    setAiError(null);
    setAiReply(null);
    setAiBusy(true);
    setAnalysis(analyzeCodeLocally(language, currentCode));
    try {
      const prompt =
        task === 'explain'
          ? `Explain this ${language.toUpperCase()} code clearly for a beginner in concise steps:\n\`\`\`${language}\n${currentCode}\n\`\`\``
          : `Check this ${language.toUpperCase()} code for bugs, edge cases, and improvements. Give a clear corrected snippet if needed:\n\`\`\`${language}\n${currentCode}\n\`\`\``;
      const res = await sendChatMessage(prompt, [], languageMode, { personalityMode });
      setAiReply(res.reply);
    } catch (err) {
      setAiError(
        err instanceof Error
          ? err.message
          : 'Could not reach MAX AI right now. Local static check is still shown below.',
      );
    } finally {
      setAiBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-4" data-testid="hub-coding-studio">
      {/* Language Selector */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {CODING_LANGUAGES.map((l) => (
            <button
              key={l.id}
              type="button"
              onClick={() => {
                setLanguage(l.id);
                setAnalysis(null);
                setConsoleLogs([]);
              }}
              className={`min-h-[36px] px-3 rounded-lg border text-xs font-semibold transition-colors ${
                language === l.id
                  ? 'bg-sky-600/30 border-sky-400 text-white'
                  : 'bg-[#121836] hover:bg-[#19214A] border-violet-400/20 text-slate-300'
              }`}
            >
              {l.label}
            </button>
          ))}
        </div>
        <span className="text-[11px] text-slate-400">{langMeta.runHint}</span>
      </div>

      {/* Editor & Output Split */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <div className="flex flex-col gap-2">
          <textarea
            value={currentCode}
            onChange={(e) =>
              setCodeByLang((prev) => ({ ...prev, [language]: e.target.value }))
            }
            spellCheck={false}
            aria-label={`${langMeta.label} code editor`}
            className="min-h-[250px] w-full rounded-2xl border border-violet-400/30 bg-[#070b1a] p-3.5 font-mono text-xs sm:text-sm text-sky-100 leading-relaxed focus:outline-none focus:border-sky-400 resize-y"
          />

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleRun}
              data-testid="coding-run-button"
              className="inline-flex items-center gap-1.5 min-h-[40px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>{langMeta.runMode === 'analyze' ? 'Check Syntax' : 'Run Safely'}</span>
            </button>
            <button
              type="button"
              disabled={aiBusy}
              onClick={() => void handleAskMax('explain')}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-xl bg-violet-600/35 hover:bg-violet-600/50 border border-violet-400/45 text-white text-xs font-semibold disabled:opacity-50"
            >
              {aiBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              <span>AI Explain</span>
            </button>
            <button
              type="button"
              disabled={aiBusy}
              onClick={() => void handleAskMax('debug')}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-xl bg-[#141A3B] hover:bg-[#1E2654] border border-amber-400/35 text-amber-200 text-xs font-semibold disabled:opacity-50"
            >
              <Bug className="w-3.5 h-3.5" />
              <span>Debug Help</span>
            </button>
          </div>
        </div>

        {/* Output / Sandboxed Preview */}
        <div className="flex flex-col gap-2">
          <div className="rounded-2xl border border-violet-400/25 bg-[#0A0F24] overflow-hidden min-h-[250px] flex flex-col">
            <div className="px-3 py-2 border-b border-violet-400/15 text-[11px] font-semibold text-slate-300 flex justify-between">
              <span>
                {langMeta.runMode === 'analyze'
                  ? 'Local Syntax Inspector (Safe — No Server Execution)'
                  : langMeta.runMode === 'sandbox'
                    ? 'Isolated Browser Sandbox'
                    : 'Isolated HTML/CSS Preview'}
              </span>
            </div>

            {previewSrcDoc ? (
              <iframe
                ref={iframeRef}
                title="Sandboxed code preview"
                sandbox="allow-scripts"
                srcDoc={previewSrcDoc}
                className="flex-1 min-h-[210px] w-full border-0 bg-[#070b1a]"
              />
            ) : (
              <div className="flex-1 p-3.5 text-xs space-y-2.5 overflow-y-auto">
                {consoleLogs.length > 0 && (
                  <div className="font-mono text-sky-300 space-y-1">
                    {consoleLogs.map((l, i) => (
                      <div key={i}>{l}</div>
                    ))}
                  </div>
                )}
                {analysis ? (
                  <>
                    <p className="text-slate-100 font-medium">{analysis.summary}</p>
                    {analysis.issues.length > 0 && (
                      <ul className="list-disc pl-4 text-rose-300 space-y-1">
                        {analysis.issues.map((issue, i) => (
                          <li key={i}>{issue}</li>
                        ))}
                      </ul>
                    )}
                    <ul className="list-disc pl-4 text-emerald-200/90 space-y-1">
                      {analysis.suggestions.map((s, i) => (
                        <li key={i}>{s}</li>
                      ))}
                    </ul>
                  </>
                ) : (
                  <p className="text-slate-400">
                    Press <strong>{langMeta.runMode === 'analyze' ? 'Check Syntax' : 'Run Safely'}</strong> to test your code without touching the server.
                  </p>
                )}
              </div>
            )}
          </div>

          {analysis && previewSrcDoc && (
            <div className="rounded-xl border border-violet-400/20 bg-[#0F1532] p-2.5 text-[11px] text-slate-200">
              <strong>Local check:</strong> {analysis.summary}
              {analysis.issues.length > 0 ? ` Issues: ${analysis.issues.join(' ')}` : ''}
            </div>
          )}
        </div>
      </div>

      {/* AI Explanation / Error */}
      {aiError && (
        <div className="rounded-xl border border-rose-400/40 bg-rose-950/50 p-3 text-xs text-rose-200">
          {aiError}
        </div>
      )}
      {aiReply && (
        <div className="rounded-2xl border border-violet-400/30 bg-[#0F1532] p-4 text-xs sm:text-sm text-slate-100 max-h-[260px] overflow-y-auto chat-scroll">
          <FormattedMessage text={aiReply} />
        </div>
      )}

      {/* Beginner Lessons */}
      <div className="pt-2 border-t border-violet-400/20 space-y-2">
        <p className="text-xs font-semibold text-violet-200 flex items-center gap-1.5">
          <BookOpen className="w-3.5 h-3.5" />
          Beginner Lesson · {langMeta.label}
        </p>
        {lessonsForLang.map((lesson) => (
          <div
            key={lesson.id}
            className="rounded-xl border border-violet-400/20 bg-[#101634] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="space-y-0.5 text-xs">
              <p className="font-semibold text-white">{lesson.title}</p>
              <p className="text-slate-300">{lesson.summary}</p>
              <p className="text-sky-300 text-[11px]">Challenge: {lesson.challenge}</p>
            </div>
            <button
              type="button"
              onClick={() => {
                setCodeByLang((prev) => ({ ...prev, [language]: lesson.starterCode }));
                setAnalysis(null);
              }}
              className="min-h-[36px] px-3 rounded-lg bg-violet-600/30 hover:bg-violet-600/50 border border-violet-400/40 text-xs font-semibold text-white shrink-0"
            >
              Load Lesson
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
