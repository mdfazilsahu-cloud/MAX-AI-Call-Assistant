import { useEffect, useState } from 'react';
import {
  CalendarCheck,
  Code2,
  FlaskConical,
  Globe2,
  Layers,
  Palette,
  Volume2,
  X,
} from 'lucide-react';
import { loadCreativeDrafts } from '../services/creativeStudioData';
import { loadManagerState } from '../services/personalManagerData';
import { SOLAR_BODIES, WORLD_PLACES } from '../services/worldExplorerData';
import type { LanguageMode, PersonalityMode } from '../types/robot';
import type { UltimateHubModuleId } from '../types/ultimateHub';
import { MaxCodingStudio } from './hub/MaxCodingStudio';
import { MaxCreativeStudio } from './hub/MaxCreativeStudio';
import { MaxPersonalManager } from './hub/MaxPersonalManager';
import { MaxScienceLab } from './hub/MaxScienceLab';
import { MaxWorldExplorer } from './hub/MaxWorldExplorer';

interface MaxUltimateHubProps {
  open: boolean;
  languageMode: LanguageMode;
  personalityMode: PersonalityMode;
  onClose: () => void;
  onSpeakText: (text: string) => void;
}

const MODULE_META: Array<{
  id: Exclude<UltimateHubModuleId, 'overview'>;
  title: string;
  shortLabel: string;
  description: string;
  voiceExplanation: string;
  accentClass: string;
  icon: typeof FlaskConical;
}> = [
  {
    id: 'science',
    title: 'MAX Science Lab',
    shortLabel: 'Science',
    description:
      'Interactive Physics, Chemistry, and AI/ML canvas simulations with Start, Pause, Reset, and live explanations.',
    voiceExplanation:
      'Welcome to MAX Science Lab! You can launch virtual experiments in Projectile Motion, Pendulum energy, Molecular Kinetics, and AI Linear Regression with real-time sliders and controls.',
    accentClass: 'border-violet-400/35 text-violet-300',
    icon: FlaskConical,
  },
  {
    id: 'manager',
    title: 'MAX Personal Manager',
    shortLabel: 'Manager',
    description:
      'Daily task planner, priority filters, completion tracking, calendar month view, reminders, and local save.',
    voiceExplanation:
      'MAX Personal Manager helps you plan your day with priorities, categories, a monthly calendar, reminders, and a live productivity tracker saved safely in your browser.',
    accentClass: 'border-emerald-400/35 text-emerald-300',
    icon: CalendarCheck,
  },
  {
    id: 'world',
    title: 'MAX World Explorer',
    shortLabel: 'World',
    description:
      'Interactive 3D Earth globe with clickable landmarks plus a 3D orbiting Solar System and search discovery.',
    voiceExplanation:
      'MAX World Explorer lets you spin an interactive 3D Earth globe, tap global cities and landmarks, or jump into space to explore all eight planets orbiting the Sun.',
    accentClass: 'border-sky-400/35 text-sky-300',
    icon: Globe2,
  },
  {
    id: 'coding',
    title: 'MAX Coding Studio',
    shortLabel: 'Coding',
    description:
      'Python, Java, JavaScript, HTML, and CSS editor with beginner lessons, safe browser sandbox, and AI help.',
    voiceExplanation:
      'In MAX Coding Studio you can write and run JavaScript, HTML, and CSS safely inside a browser sandbox, check Python and Java syntax locally, practice beginner lessons, or ask me to explain and debug code.',
    accentClass: 'border-amber-400/35 text-amber-300',
    icon: Code2,
  },
  {
    id: 'creative',
    title: 'MAX Creative Studio',
    shortLabel: 'Creative',
    description:
      'Live PNG poster designer, offline story and idea generator, presentation slide outlines, and saved drafts.',
    voiceExplanation:
      'MAX Creative Studio gives you a live Poster Designer with real PNG export, instant story and idea generators, presentation slide builders, and a writing studio with saved local drafts.',
    accentClass: 'border-pink-400/35 text-pink-300',
    icon: Palette,
  },
];

export function MaxUltimateHub({
  open,
  languageMode,
  personalityMode,
  onClose,
  onSpeakText,
}: MaxUltimateHubProps) {
  const [activeModule, setActiveModule] = useState<UltimateHubModuleId>('overview');

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, open]);

  if (!open) return null;

  const managerStats = loadManagerState();
  const pendingTasks = managerStats.tasks.filter((t) => !t.completed).length;
  const savedDraftsCount = loadCreativeDrafts().length;

  const handleExplainCurrent = () => {
    if (activeModule === 'overview') {
      onSpeakText(
        'Welcome to MAX Ultimate Hub! Choose from five integrated workspaces: Science Lab for simulations, Personal Manager for daily planning, World Explorer for a 3D globe and solar system, Coding Studio for safe learning and debugging, and Creative Studio for posters, stories, and presentations.',
      );
      return;
    }
    const found = MODULE_META.find((m) => m.id === activeModule);
    if (found) onSpeakText(found.voiceExplanation);
  };

  return (
    <div
      className="fixed inset-0 z-40 flex flex-col bg-[#070B1A] text-slate-100"
      role="dialog"
      aria-modal="true"
      aria-label="MAX Ultimate Hub"
      data-testid="max-ultimate-hub"
    >
      {/* Top Bar */}
      <header className="shrink-0 h-[56px] px-3 sm:px-5 border-b border-violet-500/25 bg-[#0A0F24] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Layers className="w-5 h-5 text-violet-300 shrink-0" />
          <h2 className="font-display text-sm sm:text-base font-bold text-white truncate">
            MAX Ultimate Hub
          </h2>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleExplainCurrent}
            className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg bg-violet-600/25 hover:bg-violet-600/40 border border-violet-400/40 text-xs font-semibold text-violet-100 whitespace-nowrap"
            title="Hear MAX explain this module"
          >
            <Volume2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Ask MAX</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close MAX Ultimate Hub"
            className="inline-flex items-center justify-center min-h-[36px] min-w-[36px] rounded-lg bg-[#141A3B] hover:bg-[#1E2654] border border-violet-400/20 text-slate-200"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Module Navigation Strip */}
      <nav
        aria-label="Ultimate Hub modules"
        className="shrink-0 flex items-center gap-1.5 px-3 sm:px-5 py-2 border-b border-violet-500/15 bg-[#0B1026] overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        <button
          type="button"
          onClick={() => setActiveModule('overview')}
          className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
            activeModule === 'overview'
              ? 'bg-violet-600 text-white'
              : 'text-slate-300 hover:text-white hover:bg-white/10'
          }`}
        >
          Overview
        </button>
        {MODULE_META.map((mod) => {
          const Icon = mod.icon;
          const active = activeModule === mod.id;
          return (
            <button
              key={mod.id}
              type="button"
              onClick={() => setActiveModule(mod.id)}
              data-testid={`hub-tab-${mod.id}`}
              className={`inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                active
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-300 hover:text-white hover:bg-white/10'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{mod.shortLabel}</span>
            </button>
          );
        })}
      </nav>

      {/* Scrollable Module Content */}
      <div className="flex-1 min-h-0 overflow-y-auto chat-scroll p-4 sm:p-6">
        <div className="max-w-6xl mx-auto">
          {activeModule === 'overview' && (
            <div className="space-y-6">
              <div className="space-y-1.5">
                <h3 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
                  One hub for science, planning, discovery, code, and creativity
                </h3>
                <p className="text-sm text-slate-300 max-w-2xl leading-relaxed">
                  Everything runs smoothly right inside MAX AI with offline-first local tools and optional AI explanations when you need them.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {MODULE_META.map((mod) => {
                  const Icon = mod.icon;
                  const metaLine =
                    mod.id === 'science'
                      ? '4 live visual experiments'
                      : mod.id === 'manager'
                        ? `${pendingTasks} active tasks · Local save`
                        : mod.id === 'world'
                          ? `${WORLD_PLACES.length} places · ${SOLAR_BODIES.length} space bodies`
                          : mod.id === 'coding'
                            ? '5 languages · Safe browser sandbox'
                            : `${savedDraftsCount} saved drafts · PNG export`;
                  return (
                    <button
                      key={mod.id}
                      type="button"
                      onClick={() => setActiveModule(mod.id)}
                      data-testid={`hub-card-${mod.id}`}
                      className={`group flex flex-col items-start gap-3 rounded-2xl border bg-gradient-to-br from-[#12193B] to-[#0D132E] hover:bg-[#17204D] p-5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${mod.accentClass}`}
                    >
                      <div className="w-11 h-11 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center">
                        <Icon className="w-5 h-5" />
                      </div>
                      <div className="space-y-1">
                        <h4 className="font-display text-base font-bold text-white">{mod.title}</h4>
                        <p className="text-xs text-slate-300 leading-relaxed">{mod.description}</p>
                      </div>
                      <div className="mt-auto pt-2 flex items-center justify-between w-full text-[11px]">
                        <span className="font-semibold text-white group-hover:text-sky-300 transition-colors">
                          Open module →
                        </span>
                        <span className="text-slate-400 tabular-nums">{metaLine}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {activeModule === 'science' && <MaxScienceLab />}
          {activeModule === 'manager' && <MaxPersonalManager />}
          {activeModule === 'world' && <MaxWorldExplorer onSpeakText={onSpeakText} />}
          {activeModule === 'coding' && (
            <MaxCodingStudio languageMode={languageMode} personalityMode={personalityMode} />
          )}
          {activeModule === 'creative' && (
            <MaxCreativeStudio languageMode={languageMode} personalityMode={personalityMode} />
          )}
        </div>
      </div>
    </div>
  );
}
