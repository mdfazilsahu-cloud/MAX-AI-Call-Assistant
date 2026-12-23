import { validateGeneratedAppFiles } from './appCreatorUtils.ts';
import type {
  AgentContribution,
  CreationAgentId,
  CreationAgentMeta,
  CreationFiles,
  CreationPlan,
  CreationSlide,
  CreationTestCheck,
  CreationType,
  CreationTypeMeta,
  CreationVersion,
  SavedCreationProject,
  StoryboardScene,
} from '../types/thoughtsToCreation.ts';

export const CREATION_PROJECTS_STORAGE_KEY = 'max_thoughts_to_creation_projects_v1';
const MAX_SAVED_PROJECTS = 20;
const MAX_VERSIONS_PER_PROJECT = 12;

export const CREATION_TYPE_IDS: CreationType[] = [
  'website',
  'mobile_app',
  'game',
  'poster',
  'presentation',
  'storyboard',
  'story',
  'business_plan',
  'software',
];

export const CREATION_TYPES_META: CreationTypeMeta[] = [
  {
    id: 'website',
    label: 'Complete Website',
    shortLabel: 'Website',
    description: 'Responsive multi-section websites with navigation, forms, and interactive UI.',
    outputBadge: 'HTML / CSS / JS',
    exampleIdea: 'Build a modern landing page for an eco-friendly solar backpack startup with pricing, specs, and FAQ.',
    usesCodePreview: true,
  },
  {
    id: 'mobile_app',
    label: 'Mobile App Prototype',
    shortLabel: 'Mobile App',
    description: 'Phone-first interactive app prototypes with tabs, cards, gestures, and stateful flows.',
    outputBadge: 'Interactive Prototype',
    exampleIdea: 'Design a mobile habit tracker prototype with daily streaks, mood check-in, and weekly stats.',
    usesCodePreview: true,
  },
  {
    id: 'game',
    label: 'Game & Experience',
    shortLabel: 'Game',
    description: 'Playable browser games with scoring, controls, animations, and restart flows.',
    outputBadge: 'Playable HTML5',
    exampleIdea: 'Create a neon space asteroid dodger game with keyboard and touch controls, levels, and high score.',
    usesCodePreview: true,
  },
  {
    id: 'poster',
    label: 'Poster & Visual Design',
    shortLabel: 'Poster',
    description: 'Bold scalable vector (SVG) & HTML/CSS graphic posters ready to customize or print.',
    outputBadge: 'HTML / SVG Design',
    exampleIdea: 'Design a futuristic robotics hackathon poster for November 2026 with schedule highlights and bold typography.',
    usesCodePreview: true,
    honestNote:
      'Outputs editable HTML/CSS/SVG vector artwork. Photorealistic raster AI image generation requires a paid Gemini image model.',
  },
  {
    id: 'presentation',
    label: 'PowerPoint Deck',
    shortLabel: 'PPTX Slides',
    description: 'Structured slide decks with speaker notes, interactive preview, and real .pptx export.',
    outputBadge: 'Real .pptx File',
    exampleIdea: 'Create an 8-slide pitch deck for a smart rooftop hydroponics startup targeting urban restaurants.',
    usesCodePreview: false,
  },
  {
    id: 'storyboard',
    label: 'Video & Storyboard',
    shortLabel: 'Storyboard',
    description: 'Scene-by-scene scripts, camera angles, timings, voiceover cues, and animated preview.',
    outputBadge: 'Interactive Script',
    exampleIdea: 'Write a 60-second launch video storyboard introducing a pocket language translator.',
    usesCodePreview: false,
    honestNote:
      'Generates an interactive storyboard, script, shot list, and visual prompts. Rendered MP4 video requires a paid AI video model or video editor.',
  },
  {
    id: 'story',
    label: 'Story & Creative Writing',
    shortLabel: 'Story',
    description: 'Rich narratives, screenplays, essays, and creative content formatted for reading.',
    outputBadge: 'Markdown / HTML',
    exampleIdea: 'Write an inspiring sci-fi short story about a student and a tiny helper robot repairing an orbital greenhouse.',
    usesCodePreview: false,
  },
  {
    id: 'business_plan',
    label: 'Business Plan',
    shortLabel: 'Business Plan',
    description: 'Executive summary, market analysis, revenue model, roadmap, risks, and milestones.',
    outputBadge: 'Strategy Doc',
    exampleIdea: 'Build a lean business plan for a neighborhood bicycle repair subscription service.',
    usesCodePreview: false,
  },
  {
    id: 'software',
    label: 'Software & Code Project',
    shortLabel: 'Software',
    description: 'Interactive web tools, utilities, calculators, dashboards, and algorithmic demos.',
    outputBadge: 'HTML / CSS / JS',
    exampleIdea: 'Build a JSON formatter, validator, and diff viewer tool with copy, minify, and tree stats.',
    usesCodePreview: true,
  },
];

export const CREATION_TYPE_BY_ID: Record<CreationType, CreationTypeMeta> = CREATION_TYPES_META.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<CreationType, CreationTypeMeta>,
);

export const CREATION_AGENTS_META: CreationAgentMeta[] = [
  {
    id: 'research',
    name: 'Research Agent',
    role: 'Context & Requirements',
    focus: 'Clarifies user intent, audience needs, facts, and project constraints.',
    accentClass: 'text-sky-300 border-sky-400/30 bg-sky-500/10',
  },
  {
    id: 'designer',
    name: 'Designer Agent',
    role: 'UX, Layout & Visuals',
    focus: 'Shapes layout hierarchy, typography, responsive spacing, and visual identity.',
    accentClass: 'text-fuchsia-300 border-fuchsia-400/30 bg-fuchsia-500/10',
  },
  {
    id: 'writer',
    name: 'Content Writer Agent',
    role: 'Copy, Narrative & Scripts',
    focus: 'Crafts compelling headings, microcopy, stories, scripts, and business prose.',
    accentClass: 'text-amber-300 border-amber-400/30 bg-amber-500/10',
  },
  {
    id: 'presentation',
    name: 'Presentation Agent',
    role: 'Slides & Storytelling Flow',
    focus: 'Structures slide decks, executive takeaways, speaker notes, and pacing.',
    accentClass: 'text-violet-300 border-violet-400/30 bg-violet-500/10',
  },
  {
    id: 'developer',
    name: 'Developer Agent',
    role: 'Architecture & Code',
    focus: 'Implements clean, interactive HTML/CSS/JS logic, state, and accessibility.',
    accentClass: 'text-cyan-300 border-cyan-400/30 bg-cyan-500/10',
  },
  {
    id: 'qa',
    name: 'Quality Testing Agent',
    role: 'Verification & Self-Testing',
    focus: 'Runs static/security/structure checks and recommends concrete fixes.',
    accentClass: 'text-emerald-300 border-emerald-400/30 bg-emerald-500/10',
  },
];

export const CREATION_AGENT_BY_ID: Record<CreationAgentId, CreationAgentMeta> =
  CREATION_AGENTS_META.reduce(
    (acc, item) => {
      acc[item.id] = item;
      return acc;
    },
    {} as Record<CreationAgentId, CreationAgentMeta>,
  );

export function isValidCreationType(value: unknown): value is CreationType {
  return typeof value === 'string' && CREATION_TYPE_IDS.includes(value as CreationType);
}

export function isValidCreationAgentId(value: unknown): value is CreationAgentId {
  return typeof value === 'string' && value in CREATION_AGENT_BY_ID;
}

export function usesCodeFilesForType(type: CreationType): boolean {
  return CREATION_TYPE_BY_ID[type].usesCodePreview;
}

export function escapeHtml(input: string): string {
  return String(input ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function escapeXml(input: string): string {
  return String(input ?? '')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function sanitizeFileSlug(raw: string): string {
  const cleaned = String(raw || 'max-creation')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return cleaned || 'max-creation';
}

export function buildCreationDownloadName(title: string, ext: string): string {
  const cleanExt = ext.replace(/^\./, '').toLowerCase();
  return `${sanitizeFileSlug(title)}.${cleanExt}`;
}

export function normalizeCreationPlan(
  raw: Record<string, unknown>,
  fallbackType: CreationType = 'website',
): CreationPlan {
  const rawType = raw.creationType;
  const creationType: CreationType = isValidCreationType(rawType) ? rawType : fallbackType;

  const toStringList = (value: unknown, max = 10): string[] =>
    Array.isArray(value)
      ? value
          .map((item) => (typeof item === 'string' ? item.trim() : ''))
          .filter(Boolean)
          .slice(0, max)
      : [];

  const rawTasks = Array.isArray(raw.tasks) ? raw.tasks : [];
  const tasks = rawTasks
    .map((entry, idx) => {
      if (!entry || typeof entry !== 'object') return null;
      const item = entry as Record<string, unknown>;
      const title = typeof item.title === 'string' ? item.title.trim() : '';
      if (!title) return null;
      const agent: CreationAgentId = isValidCreationAgentId(item.agent)
        ? item.agent
        : idx % 2 === 0
          ? 'developer'
          : 'designer';
      return {
        id:
          typeof item.id === 'string' && item.id.trim()
            ? item.id.trim().slice(0, 32)
            : `task-${idx + 1}`,
        title: title.slice(0, 180),
        agent,
        status: 'pending' as const,
      };
    })
    .filter((t): t is NonNullable<typeof t> => Boolean(t))
    .slice(0, 12);

  if (tasks.length === 0) {
    tasks.push(
      { id: 'task-1', title: 'Research audience needs and core requirements', agent: 'research', status: 'pending' },
      { id: 'task-2', title: 'Design responsive layout and visual direction', agent: 'designer', status: 'pending' },
      { id: 'task-3', title: 'Write clear copy and structured content', agent: 'writer', status: 'pending' },
      { id: 'task-4', title: 'Build core interactive experience or deliverable', agent: 'developer', status: 'pending' },
      { id: 'task-5', title: 'Structure presentation flow and takeaways', agent: 'presentation', status: 'pending' },
      { id: 'task-6', title: 'Run self-tests and verify quality checks', agent: 'qa', status: 'pending' },
    );
  }

  const complexity =
    raw.estimatedComplexity === 'simple' ||
    raw.estimatedComplexity === 'moderate' ||
    raw.estimatedComplexity === 'advanced'
      ? raw.estimatedComplexity
      : 'moderate';

  const title =
    typeof raw.title === 'string' && raw.title.trim()
      ? raw.title.trim().slice(0, 90)
      : `MAX ${CREATION_TYPE_BY_ID[creationType].shortLabel} Project`;

  const summary =
    typeof raw.summary === 'string' && raw.summary.trim()
      ? raw.summary.trim().slice(0, 400)
      : 'Structured project plan prepared by MAX AI.';

  const goal =
    typeof raw.goal === 'string' && raw.goal.trim()
      ? raw.goal.trim().slice(0, 300)
      : summary;

  const targetAudience =
    typeof raw.targetAudience === 'string' && raw.targetAudience.trim()
      ? raw.targetAudience.trim().slice(0, 200)
      : 'General users';

  const keyFeatures = toStringList(raw.keyFeatures, 10);
  const technologies = toStringList(raw.technologies, 10);
  const roadmapSteps = toStringList(raw.roadmapSteps, 8);
  const clarifyingQuestions = toStringList(raw.clarifyingQuestions, 5);
  const assumptions = toStringList(raw.assumptions, 6);

  return {
    title,
    summary,
    creationType,
    goal,
    targetAudience,
    keyFeatures: keyFeatures.length > 0 ? keyFeatures : ['Clear user workflow', 'Responsive design', 'Export-ready output'],
    technologies: technologies.length > 0 ? technologies : usesCodeFilesForType(creationType) ? ['HTML5', 'CSS3', 'JavaScript'] : ['Structured Markdown', 'OpenXML / Export'],
    roadmapSteps:
      roadmapSteps.length > 0
        ? roadmapSteps
        : ['Analyze idea & requirements', 'Design structure & visual style', 'Build & assemble content', 'Test, review & export'],
    tasks,
    clarifyingQuestions,
    assumptions,
    estimatedComplexity: complexity,
  };
}

export function normalizeAgentContributions(
  raw: unknown,
  testChecks: CreationTestCheck[],
): AgentContribution[] {
  const incoming = Array.isArray(raw) ? raw : [];
  const byId = new Map<CreationAgentId, Partial<AgentContribution>>();

  for (const item of incoming) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    if (!isValidCreationAgentId(rec.agent)) continue;
    const deliverables = Array.isArray(rec.deliverables)
      ? rec.deliverables
          .map((d) => (typeof d === 'string' ? d.trim() : ''))
          .filter(Boolean)
          .slice(0, 6)
      : [];
    byId.set(rec.agent, {
      status: rec.status === 'error' ? 'error' : 'done',
      summary: typeof rec.summary === 'string' ? rec.summary.trim().slice(0, 320) : undefined,
      deliverables,
      durationMs: typeof rec.durationMs === 'number' && rec.durationMs >= 0 ? Math.round(rec.durationMs) : 0,
    });
  }

  const errorCount = testChecks.filter((c) => !c.passed && c.severity === 'error').length;
  const warningCount = testChecks.filter((c) => !c.passed && c.severity === 'warning').length;

  return CREATION_AGENTS_META.map((meta) => {
    const found = byId.get(meta.id);
    if (meta.id === 'qa') {
      const qaStatus: 'done' | 'error' = errorCount > 0 ? 'error' : 'done';
      return {
        agent: meta.id,
        name: meta.name,
        role: meta.role,
        status: qaStatus,
        summary:
          found?.summary ||
          `Completed ${testChecks.length} automated checks (${errorCount} error${errorCount === 1 ? '' : 's'}, ${warningCount} warning${warningCount === 1 ? '' : 's'}).`,
        deliverables:
          found?.deliverables && found.deliverables.length > 0
            ? found.deliverables
            : [`${testChecks.filter((c) => c.passed).length}/${testChecks.length} checks passed`],
        durationMs: found?.durationMs ?? 0,
      };
    }

    return {
      agent: meta.id,
      name: meta.name,
      role: meta.role,
      status: found?.status === 'error' ? 'error' : 'done',
      summary: found?.summary || `Contributed ${meta.role.toLowerCase()} guidance for this version.`,
      deliverables: found?.deliverables && found.deliverables.length > 0 ? found.deliverables : [meta.role],
      durationMs: found?.durationMs ?? 0,
    };
  });
}

export function normalizeSlides(raw: unknown): CreationSlide[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((entry) => {
      if (!entry || typeof entry !== 'object') return null;
      const item = entry as Record<string, unknown>;
      const title = typeof item.title === 'string' ? item.title.trim() : '';
      if (!title) return null;
      const bullets = Array.isArray(item.bullets)
        ? item.bullets
            .map((b) => (typeof b === 'string' ? b.trim() : ''))
            .filter(Boolean)
            .slice(0, 8)
        : [];
      const layout: CreationSlide['layout'] =
        item.layout === 'title' ||
        item.layout === 'bullets' ||
        item.layout === 'two_column' ||
        item.layout === 'closing'
          ? item.layout
          : 'bullets';
      return {
        title: title.slice(0, 120),
        subtitle: typeof item.subtitle === 'string' ? item.subtitle.trim().slice(0, 180) : undefined,
        bullets,
        speakerNotes:
          typeof item.speakerNotes === 'string' ? item.speakerNotes.trim().slice(0, 600) : undefined,
        layout,
      };
    })
    .filter((s): s is NonNullable<typeof s> => Boolean(s))
    .slice(0, 20);
}

export function normalizeStoryboardScenes(raw: unknown): StoryboardScene[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((entry, idx) => {
      if (!entry || typeof entry !== 'object') return null;
      const item = entry as Record<string, unknown>;
      const title = typeof item.title === 'string' ? item.title.trim() : '';
      const visual = typeof item.visual === 'string' ? item.visual.trim() : '';
      if (!title && !visual) return null;
      const rawDuration = Number(item.durationSec);
      const durationSec = Number.isFinite(rawDuration) && rawDuration > 0 ? Math.min(300, Math.round(rawDuration)) : 8;
      return {
        sceneNumber:
          typeof item.sceneNumber === 'number' && Number.isFinite(item.sceneNumber)
            ? Math.max(1, Math.round(item.sceneNumber))
            : idx + 1,
        title: (title || `Scene ${idx + 1}`).slice(0, 120),
        durationSec,
        visual: (visual || 'Wide establishing shot matching the narration.').slice(0, 500),
        narration: typeof item.narration === 'string' ? item.narration.trim().slice(0, 500) : '',
        cameraShot: typeof item.cameraShot === 'string' ? item.cameraShot.trim().slice(0, 120) : 'Medium shot',
        aiPrompt: typeof item.aiPrompt === 'string' ? item.aiPrompt.trim().slice(0, 400) : '',
      };
    })
    .filter((s): s is NonNullable<typeof s> => Boolean(s))
    .slice(0, 20);
}

export function runCreationSelfTests(
  version: Pick<CreationVersion, 'files' | 'slides' | 'storyboardScenes' | 'documentMarkdown'>,
  creationType: CreationType,
): CreationTestCheck[] {
  const checks: CreationTestCheck[] = [];

  if (usesCodeFilesForType(creationType)) {
    const files: CreationFiles = version.files ?? { html: '', css: '', js: '' };
    const validation = validateGeneratedAppFiles(files);

    checks.push({
      id: 'html-structure',
      name: 'HTML Markup & Structure',
      passed: Boolean(files.html.trim()) && /<[a-z][\s\S]*>/i.test(files.html),
      severity: 'error',
      message:
        Boolean(files.html.trim()) && /<[a-z][\s\S]*>/i.test(files.html)
          ? `HTML present (${files.html.length.toLocaleString()} chars) with valid elements.`
          : 'HTML markup is empty or missing valid elements.',
      suggestion: 'Regenerate or add semantic HTML elements inside the editor.',
    });

    const securityErrors = validation.errors.filter((e) => /API key|environment variable|Node\.js/i.test(e));
    checks.push({
      id: 'security-hygiene',
      name: 'Security & Sandbox Safety',
      passed: securityErrors.length === 0,
      severity: 'error',
      message:
        securityErrors.length === 0
          ? 'No leaked API keys, env vars, or Node.js server modules detected.'
          : securityErrors.join(' '),
      suggestion: 'Remove any API keys, process.env references, or Node require() calls.',
    });

    const jsBalanceErrors = validation.errors.filter((e) => !securityErrors.includes(e) && !/HTML/i.test(e));
    checks.push({
      id: 'js-integrity',
      name: 'JavaScript Syntax & Balance',
      passed: jsBalanceErrors.length === 0,
      severity: 'error',
      message:
        jsBalanceErrors.length === 0
          ? files.js.trim()
            ? 'JavaScript braces, parentheses, and brackets are balanced.'
            : 'No custom JavaScript attached (static design).'
          : jsBalanceErrors.join(' '),
      suggestion: 'Check for unclosed braces, quotes, or brackets, or click Auto-Fix with AI.',
    });

    const hasResponsiveCss = /@media|flex|grid|clamp\(|max-width|width:\s*100%/i.test(`${files.css} ${files.html}`);
    checks.push({
      id: 'responsive-layout',
      name: 'Responsive Layout Readiness',
      passed: hasResponsiveCss,
      severity: 'warning',
      message: hasResponsiveCss
        ? 'Uses responsive CSS rules (flex, grid, media queries, or fluid widths).'
        : 'Few responsive layout rules detected; layout may overflow on small phones.',
      suggestion: 'Add flex/grid wrapping and a mobile @media (max-width: 640px) rule.',
    });

    const hasAccessibility =
      /aria-label|alt=|<label|<main|<header|<button|<h1/i.test(files.html);
    checks.push({
      id: 'accessibility-basics',
      name: 'Accessibility Essentials',
      passed: hasAccessibility,
      severity: 'warning',
      message: hasAccessibility
        ? 'Includes semantic landmarks, headings, labels, or accessible button markup.'
        : 'Missing semantic tags (<main>, <h1>, <label>, aria-label, or alt attributes).',
      suggestion: 'Add descriptive <h1>, <button>, aria-label, and image alt attributes.',
    });

    const hasDirectStorageRisk =
      /(?:localStorage|sessionStorage)\./i.test(files.js) && !/try\s*\{[\s\S]*?(?:localStorage|sessionStorage)/i.test(files.js);
    if (hasDirectStorageRisk) {
      checks.push({
        id: 'storage-resilience',
        name: 'Sandboxed Storage Handling',
        passed: false,
        severity: 'info',
        message: 'Directly accesses localStorage/sessionStorage without try/catch (protected by MAX sandbox shim, but wrap for standalone exports).',
        suggestion: 'Wrap storage reads/writes in try/catch blocks.',
      });
    } else {
      checks.push({
        id: 'storage-resilience',
        name: 'Sandboxed Storage Handling',
        passed: true,
        severity: 'info',
        message: 'Storage calls are safe inside the isolated sandbox.',
      });
    }

    if (validation.warnings.length > 0) {
      checks.push({
        id: 'runtime-warnings',
        name: 'Dynamic Code Safety Review',
        passed: false,
        severity: 'warning',
        message: validation.warnings.join(' '),
        suggestion: 'Replace eval() or new Function() with explicit safe logic.',
      });
    }

    if (validation.backendNotes.length > 0) {
      checks.push({
        id: 'backend-requirements',
        name: 'External Dependencies Check',
        passed: true,
        severity: 'info',
        message: validation.backendNotes.join(' '),
      });
    }
  } else if (creationType === 'presentation') {
    const slides = version.slides ?? [];
    checks.push({
      id: 'slide-count',
      name: 'Slide Deck Completeness',
      passed: slides.length >= 3,
      severity: slides.length === 0 ? 'error' : 'warning',
      message:
        slides.length >= 3
          ? `Deck contains ${slides.length} structured slides ready for .pptx export.`
          : `Deck only has ${slides.length} slide(s). Recommended minimum is 3+ slides.`,
      suggestion: 'Ask MAX to expand the deck with problem, solution, roadmap, and next-step slides.',
    });

    const missingContent = slides.filter((s) => !s.title.trim() || (s.bullets.length === 0 && !s.subtitle));
    checks.push({
      id: 'slide-content',
      name: 'Slide Copy & Bullets',
      passed: missingContent.length === 0 && slides.length > 0,
      severity: 'warning',
      message:
        missingContent.length === 0 && slides.length > 0
          ? 'Every slide has a headline and supporting content.'
          : `${missingContent.length} slide(s) are missing body bullets or subtitles.`,
      suggestion: 'Fill in key bullet points for each empty slide.',
    });

    const withNotes = slides.filter((s) => s.speakerNotes && s.speakerNotes.trim().length > 0).length;
    checks.push({
      id: 'speaker-notes',
      name: 'Speaker Notes Coverage',
      passed: slides.length > 0 && withNotes >= Math.ceil(slides.length / 2),
      severity: 'info',
      message: `${withNotes} of ${slides.length} slide(s) include presenter speaker notes.`,
      suggestion: 'Add speaker notes to help deliver each slide naturally.',
    });
  } else if (creationType === 'storyboard') {
    const scenes = version.storyboardScenes ?? [];
    const totalSec = scenes.reduce((sum, s) => sum + (s.durationSec || 0), 0);
    checks.push({
      id: 'scene-count',
      name: 'Storyboard Scene Count',
      passed: scenes.length >= 3,
      severity: scenes.length === 0 ? 'error' : 'warning',
      message:
        scenes.length >= 3
          ? `${scenes.length} scenes planned (total runtime ~${totalSec}s).`
          : `Only ${scenes.length} scene(s) defined.`,
      suggestion: 'Include opening hook, core scenes, and closing call to action.',
    });

    const withPrompts = scenes.filter((s) => s.aiPrompt.trim().length > 0).length;
    checks.push({
      id: 'visual-prompts',
      name: 'Shot Visual & Prompt Coverage',
      passed: scenes.length > 0 && withPrompts === scenes.length,
      severity: 'info',
      message: `${withPrompts} of ${scenes.length} scene(s) include shot/visual generation prompts.`,
      suggestion: 'Add visual prompt cues for any missing scene.',
    });
  } else {
    const markdown = (version.documentMarkdown ?? '').trim();
    const wordCount = markdown ? markdown.split(/\s+/).length : 0;
    const headingCount = (markdown.match(/^#{1,3}\s+/gm) || []).length;

    checks.push({
      id: 'doc-length',
      name: 'Content Completeness',
      passed: wordCount >= 120,
      severity: wordCount === 0 ? 'error' : 'warning',
      message:
        wordCount >= 120
          ? `Document contains ${wordCount.toLocaleString()} words.`
          : `Document is short (${wordCount} words).`,
      suggestion: 'Use Edit & Regenerate to ask for deeper sections and examples.',
    });

    checks.push({
      id: 'doc-structure',
      name: 'Section Heading Structure',
      passed: headingCount >= 2,
      severity: 'warning',
      message:
        headingCount >= 2
          ? `Organized with ${headingCount} clear Markdown section headings.`
          : 'Fewer than 2 section headings detected.',
      suggestion: 'Break content into clear ## sections for readability.',
    });

    const hasSecretLeak = /AIza[0-9A-Za-z_-]{20,}|GEMINI_API_KEY|process\.env/i.test(markdown);
    checks.push({
      id: 'doc-security',
      name: 'Secret Exposure Check',
      passed: !hasSecretLeak,
      severity: 'error',
      message: hasSecretLeak
        ? 'Potential API key or environment variable text detected.'
        : 'No secret credentials detected in document text.',
    });
  }

  return checks;
}

export function buildSlidesPreviewHtml(title: string, slides: CreationSlide[]): string {
  const safeTitle = escapeHtml(title || 'Presentation');
  const slidesJson = JSON.stringify(
    slides.map((s) => ({
      title: s.title || '',
      subtitle: s.subtitle || '',
      bullets: Array.isArray(s.bullets) ? s.bullets : [],
      speakerNotes: s.speakerNotes || '',
      layout: s.layout || 'bullets',
    })),
  ).replace(/</g, '\\u003c');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width,initial-scale=1.0" />
<title>${safeTitle}</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
    background: #060916;
    color: #eef2ff;
    min-height: 100vh;
    display: flex;
    flex-direction: column;
  }
  .toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 12px 18px;
    background: rgba(12, 18, 40, 0.96);
    border-bottom: 1px solid rgba(129, 140, 248, 0.25);
  }
  .brand { font-size: 13px; font-weight: 700; color: #a5b4fc; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .controls { display: flex; align-items: center; gap: 8px; flex-shrink: 0; }
  button {
    border: 1px solid rgba(148, 163, 184, 0.35);
    background: rgba(30, 41, 79, 0.9);
    color: #f8fafc;
    border-radius: 8px;
    padding: 6px 12px;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
  }
  button:disabled { opacity: 0.4; cursor: not-allowed; }
  button:hover:not(:disabled) { border-color: #38bdf8; color: #e0f2fe; }
  .stage {
    flex: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 18px;
  }
  .slide {
    width: 100%;
    max-width: 900px;
    aspect-ratio: 16 / 9;
    min-height: 280px;
    border-radius: 18px;
    padding: clamp(20px, 4vw, 48px);
    background: radial-gradient(circle at top right, rgba(139,92,246,0.32), transparent 46%),
                radial-gradient(circle at bottom left, rgba(34,211,238,0.20), transparent 45%),
                linear-gradient(135deg, #0d1533 0%, #0b1026 100%);
    border: 1px solid rgba(129, 140, 248, 0.35);
    box-shadow: 0 24px 60px rgba(0,0,0,0.55);
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 16px;
    overflow-y: auto;
  }
  .slide.center { text-align: center; align-items: center; }
  .badge {
    font-size: 11px;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: #67e8f9;
    font-weight: 700;
  }
  h1 { font-size: clamp(22px, 3.6vw, 38px); line-height: 1.15; color: #fff; font-weight: 800; }
  .subtitle { font-size: clamp(14px, 1.8vw, 19px); color: #cbd5e1; max-width: 680px; }
  ul { list-style: none; display: grid; gap: 10px; margin-top: 4px; text-align: left; }
  ul.two-col { grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); }
  li {
    background: rgba(15, 23, 42, 0.65);
    border: 1px solid rgba(148, 163, 184, 0.2);
    border-left: 3px solid #38bdf8;
    border-radius: 10px;
    padding: 10px 14px;
    font-size: clamp(13px, 1.5vw, 16px);
    line-height: 1.45;
    color: #e2e8f0;
  }
  .notes {
    border-top: 1px solid rgba(148, 163, 184, 0.2);
    background: rgba(8, 12, 28, 0.96);
    padding: 12px 18px;
    font-size: 12px;
    color: #94a3b8;
    line-height: 1.45;
  }
  .notes strong { color: #c4b5fd; }
</style>
</head>
<body>
  <div class="toolbar">
    <div class="brand">${safeTitle}</div>
    <div class="controls">
      <button id="prevBtn" type="button">Prev</button>
      <span id="counter" style="font-size:12px;color:#cbd5e1;min-width:56px;text-align:center;">1 / 1</span>
      <button id="nextBtn" type="button">Next</button>
    </div>
  </div>
  <div class="stage">
    <section id="slideCard" class="slide"></section>
  </div>
  <div id="notesBox" class="notes"></div>
<script>
  var slides = ${slidesJson};
  var index = 0;
  var card = document.getElementById('slideCard');
  var counter = document.getElementById('counter');
  var notesBox = document.getElementById('notesBox');
  var prevBtn = document.getElementById('prevBtn');
  var nextBtn = document.getElementById('nextBtn');

  function esc(str) {
    return String(str || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  }

  function render() {
    if (!slides.length) {
      card.innerHTML = '<h1>No slides generated</h1>';
      counter.textContent = '0 / 0';
      notesBox.textContent = '';
      prevBtn.disabled = true;
      nextBtn.disabled = true;
      return;
    }
    var s = slides[index];
    var isCenter = s.layout === 'title' || s.layout === 'closing';
    card.className = isCenter ? 'slide center' : 'slide';
    var bulletsHtml = '';
    if (s.bullets && s.bullets.length) {
      bulletsHtml = '<ul class="' + (s.layout === 'two_column' ? 'two-col' : '') + '">' +
        s.bullets.map(function(b) { return '<li>' + esc(b) + '</li>'; }).join('') +
        '</ul>';
    }
    card.innerHTML =
      '<div class="badge">Slide ' + (index + 1) + ' of ' + slides.length + '</div>' +
      '<h1>' + esc(s.title) + '</h1>' +
      (s.subtitle ? '<p class="subtitle">' + esc(s.subtitle) + '</p>' : '') +
      bulletsHtml;
    counter.textContent = (index + 1) + ' / ' + slides.length;
    notesBox.innerHTML = s.speakerNotes
      ? '<strong>Speaker Notes:</strong> ' + esc(s.speakerNotes)
      : '<strong>Speaker Notes:</strong> No notes for this slide.';
    prevBtn.disabled = index <= 0;
    nextBtn.disabled = index >= slides.length - 1;
  }

  prevBtn.addEventListener('click', function() { if (index > 0) { index--; render(); } });
  nextBtn.addEventListener('click', function() { if (index < slides.length - 1) { index++; render(); } });
  window.addEventListener('keydown', function(e) {
    if (e.key === 'ArrowRight' && index < slides.length - 1) { index++; render(); }
    if (e.key === 'ArrowLeft' && index > 0) { index--; render(); }
  });
  render();
</script>
</body>
</html>`;
}

export function buildStoryboardPreviewHtml(title: string, scenes: StoryboardScene[]): string {
  const safeTitle = escapeHtml(title || 'Storyboard');
  const scenesJson = JSON.stringify(scenes).replace(/</g, '\\u003c');
  const totalSec = scenes.reduce((sum, s) => sum + (s.durationSec || 0), 0);

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width,initial-scale=1.0" />
<title>${safeTitle}</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; background: #070b1b; color: #f1f5f9; padding: 18px; }
  .head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 16px; border-bottom: 1px solid rgba(148,163,184,0.2); padding-bottom: 12px; }
  h1 { font-size: 20px; color: #fff; }
  .meta { font-size: 12px; color: #67e8f9; margin-top: 4px; }
  .btn { border: 1px solid #38bdf8; background: rgba(14,165,233,0.16); color: #e0f2fe; border-radius: 999px; padding: 7px 14px; font-size: 12px; font-weight: 700; cursor: pointer; }
  .player { background: linear-gradient(135deg, #10193a, #0a1026); border: 1px solid rgba(129,140,248,0.35); border-radius: 16px; padding: 18px; margin-bottom: 16px; }
  .player-top { display: flex; justify-content: space-between; font-size: 11px; color: #a5b4fc; text-transform: uppercase; letter-spacing: 0.1em; margin-bottom: 8px; }
  .player h2 { font-size: 18px; margin-bottom: 6px; color: #fff; }
  .player p { font-size: 13px; color: #cbd5e1; line-height: 1.5; margin-bottom: 8px; }
  .vo { font-style: italic; color: #fde68a; background: rgba(245,158,11,0.1); border-left: 3px solid #f59e0b; padding: 8px 10px; border-radius: 6px; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); gap: 12px; }
  .card { background: rgba(15,23,42,0.75); border: 1px solid rgba(148,163,184,0.22); border-radius: 12px; padding: 12px; cursor: pointer; transition: border-color .15s; }
  .card.active, .card:hover { border-color: #38bdf8; }
  .card-meta { display: flex; justify-content: space-between; font-size: 11px; color: #7dd3fc; margin-bottom: 6px; font-weight: 700; }
  .card h3 { font-size: 14px; color: #fff; margin-bottom: 6px; }
  .card p { font-size: 12px; color: #94a3b8; line-height: 1.4; }
  .prompt { margin-top: 8px; font-size: 11px; color: #c4b5fd; background: rgba(139,92,246,0.1); border-radius: 6px; padding: 6px 8px; }
</style>
</head>
<body>
  <div class="head">
    <div>
      <h1>${safeTitle}</h1>
      <div class="meta">${scenes.length} Scenes · ~${totalSec}s total runtime · Interactive Storyboard Preview</div>
    </div>
    <button id="playBtn" class="btn" type="button">Play Preview</button>
  </div>
  <div id="player" class="player"></div>
  <div id="grid" class="grid"></div>
<script>
  var scenes = ${scenesJson};
  var active = 0;
  var timer = null;
  var playBtn = document.getElementById('playBtn');
  var player = document.getElementById('player');
  var grid = document.getElementById('grid');

  function esc(str) {
    return String(str || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  }

  function render() {
    if (!scenes.length) { player.textContent = 'No scenes available.'; return; }
    var s = scenes[active];
    player.innerHTML =
      '<div class="player-top"><span>Scene ' + esc(s.sceneNumber) + ' · ' + esc(s.cameraShot) + '</span><span>' + esc(s.durationSec) + 's</span></div>' +
      '<h2>' + esc(s.title) + '</h2>' +
      '<p><strong>Visual:</strong> ' + esc(s.visual) + '</p>' +
      (s.narration ? '<p class="vo">“' + esc(s.narration) + '”</p>' : '') +
      (s.aiPrompt ? '<div class="prompt"><strong>Visual Prompt:</strong> ' + esc(s.aiPrompt) + '</div>' : '');

    grid.innerHTML = scenes.map(function(item, i) {
      return '<div class="card ' + (i === active ? 'active' : '') + '" data-idx="' + i + '">' +
        '<div class="card-meta"><span>Scene ' + esc(item.sceneNumber) + '</span><span>' + esc(item.durationSec) + 's</span></div>' +
        '<h3>' + esc(item.title) + '</h3>' +
        '<p>' + esc(item.visual) + '</p>' +
        '</div>';
    }).join('');
    Array.prototype.forEach.call(grid.querySelectorAll('.card'), function(el) {
      el.addEventListener('click', function() {
        active = Number(el.getAttribute('data-idx')) || 0;
        render();
      });
    });
  }

  function stop() {
    if (timer) { clearInterval(timer); timer = null; }
    playBtn.textContent = 'Play Preview';
  }

  playBtn.addEventListener('click', function() {
    if (timer) { stop(); return; }
    if (!scenes.length) return;
    playBtn.textContent = 'Pause Preview';
    timer = setInterval(function() {
      active = (active + 1) % scenes.length;
      render();
    }, 3200);
  });

  render();
</script>
</body>
</html>`;
}

export function buildDocumentPreviewHtml(title: string, markdown: string): string {
  const safeTitle = escapeHtml(title || 'Document');
  const safeLines = String(markdown || '').split(/\r?\n/);
  const renderedBlocks: string[] = [];
  let inList = false;

  const closeList = () => {
    if (inList) {
      renderedBlocks.push('</ul>');
      inList = false;
    }
  };

  const formatInline = (line: string): string => {
    let out = escapeHtml(line);
    out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    out = out.replace(/\*([^*]+)\*/g, '<em>$1</em>');
    out = out.replace(/`([^`]+)`/g, '<code>$1</code>');
    return out;
  };

  for (const rawLine of safeLines) {
    const line = rawLine.trim();
    if (!line) {
      closeList();
      continue;
    }
    if (line.startsWith('### ')) {
      closeList();
      renderedBlocks.push(`<h3>${formatInline(line.slice(4))}</h3>`);
    } else if (line.startsWith('## ')) {
      closeList();
      renderedBlocks.push(`<h2>${formatInline(line.slice(3))}</h2>`);
    } else if (line.startsWith('# ')) {
      closeList();
      renderedBlocks.push(`<h1>${formatInline(line.slice(2))}</h1>`);
    } else if (/^[-*•]\s+/.test(line)) {
      if (!inList) {
        renderedBlocks.push('<ul>');
        inList = true;
      }
      renderedBlocks.push(`<li>${formatInline(line.replace(/^[-*•]\s+/, ''))}</li>`);
    } else if (/^\d+\.\s+/.test(line)) {
      if (!inList) {
        renderedBlocks.push('<ul>');
        inList = true;
      }
      renderedBlocks.push(`<li>${formatInline(line.replace(/^\d+\.\s+/, ''))}</li>`);
    } else {
      closeList();
      renderedBlocks.push(`<p>${formatInline(line)}</p>`);
    }
  }
  closeList();

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width,initial-scale=1.0" />
<title>${safeTitle}</title>
<style>
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: clamp(18px, 4vw, 40px);
    background: #080d1e;
    color: #e2e8f0;
    font-family: Georgia, 'Times New Roman', serif;
    line-height: 1.75;
  }
  article {
    max-width: 780px;
    margin: 0 auto;
    background: rgba(13, 20, 44, 0.9);
    border: 1px solid rgba(129, 140, 248, 0.25);
    border-radius: 18px;
    padding: clamp(22px, 4vw, 44px);
  }
  .eyebrow {
    font-family: Inter, system-ui, sans-serif;
    font-size: 11px;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: #67e8f9;
    margin-bottom: 10px;
    font-weight: 700;
  }
  h1, h2, h3 { font-family: Inter, system-ui, sans-serif; color: #ffffff; line-height: 1.25; }
  h1 { font-size: clamp(24px, 3vw, 34px); margin: 0 0 18px; }
  h2 { font-size: 20px; margin: 26px 0 10px; color: #c4b5fd; border-bottom: 1px solid rgba(148,163,184,0.18); padding-bottom: 6px; }
  h3 { font-size: 16px; margin: 18px 0 8px; color: #7dd3fc; }
  p { margin: 0 0 14px; font-size: 16px; color: #cbd5e1; }
  ul { margin: 0 0 16px; padding-left: 22px; }
  li { margin-bottom: 8px; font-size: 15px; color: #cbd5e1; }
  code { font-family: ui-monospace, monospace; background: rgba(56,189,248,0.14); color: #7dd3fc; padding: 2px 6px; border-radius: 4px; font-size: 0.9em; }
  strong { color: #f8fafc; }
</style>
</head>
<body>
  <article>
    <div class="eyebrow">${safeTitle}</div>
    ${renderedBlocks.join('\n    ')}
  </article>
</body>
</html>`;
}

export function buildStoryboardMarkdown(title: string, scenes: StoryboardScene[]): string {
  const totalSec = scenes.reduce((sum, s) => sum + (s.durationSec || 0), 0);
  const lines = [
    `# ${title}`,
    '',
    `Total Scenes: ${scenes.length} | Estimated Runtime: ${totalSec}s`,
    '',
    ...scenes.flatMap((s) => [
      `## Scene ${s.sceneNumber}: ${s.title} (${s.durationSec}s)`,
      `- **Camera Shot:** ${s.cameraShot}`,
      `- **Visual:** ${s.visual}`,
      ...(s.narration ? [`- **Narration / Dialogue:** ${s.narration}`] : []),
      ...(s.aiPrompt ? [`- **Visual Prompt:** ${s.aiPrompt}`] : []),
      '',
    ]),
  ];
  return lines.join('\n');
}

export function buildSlidesMarkdown(title: string, slides: CreationSlide[]): string {
  const lines = [
    `# ${title}`,
    '',
    ...slides.flatMap((s, idx) => [
      `## Slide ${idx + 1}: ${s.title}`,
      ...(s.subtitle ? [`*${s.subtitle}*`, ''] : []),
      ...s.bullets.map((b) => `- ${b}`),
      ...(s.speakerNotes ? ['', `> **Speaker Notes:** ${s.speakerNotes}`] : []),
      '',
    ]),
  ];
  return lines.join('\n');
}

function buildSlideXml(slide: CreationSlide, slideIndex: number, totalSlides: number): string {
  const isTitle = slide.layout === 'title' || slide.layout === 'closing';
  const titleText = escapeXml(slide.title || `Slide ${slideIndex + 1}`);
  const subtitleText = escapeXml(slide.subtitle || '');

  const bulletParagraphs = (slide.bullets || []).map(
    (bullet) => `
      <a:p>
        <a:pPr lvl="0" marL="228600" indent="-152400">
          <a:buClr><a:srgbClr val="38BDF8"/></a:buClr>
          <a:buChar char="•"/>
        </a:pPr>
        <a:r>
          <a:rPr lang="en-US" sz="1800" dirty="0">
            <a:solidFill><a:srgbClr val="E2E8F0"/></a:solidFill>
            <a:latin typeface="Calibri"/>
          </a:rPr>
          <a:t>${escapeXml(bullet)}</a:t>
        </a:r>
      </a:p>`,
  );

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
       xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
       xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    <p:bg>
      <p:bgPr>
        <a:solidFill><a:srgbClr val="0B1026"/></a:solidFill>
        <a:effectLst/>
      </p:bgPr>
    </p:bg>
    <p:spTree>
      <p:nvGrpSpPr>
        <p:cNvPr id="1" name=""/>
        <p:cNvGrpSpPr/>
        <p:nvPr/>
      </p:nvGrpSpPr>
      <p:grpSpPr>
        <a:xfrm>
          <a:off x="0" y="0"/>
          <a:ext cx="0" cy="0"/>
          <a:chOff x="0" y="0"/>
          <a:chExt cx="0" cy="0"/>
        </a:xfrm>
      </p:grpSpPr>
      <p:sp>
        <p:nvSpPr>
          <p:cNvPr id="2" name="Accent Bar"/>
          <p:cNvSpPr/>
          <p:nvPr/>
        </p:nvSpPr>
        <p:spPr>
          <a:xfrm>
            <a:off x="0" y="0"/>
            <a:ext cx="12192000" cy="114300"/>
          </a:xfrm>
          <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
          <a:solidFill><a:srgbClr val="6366F1"/></a:solidFill>
          <a:ln><a:noFill/></a:ln>
        </p:spPr>
      </p:sp>
      <p:sp>
        <p:nvSpPr>
          <p:cNvPr id="3" name="Title"/>
          <p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr>
          <p:nvPr/>
        </p:nvSpPr>
        <p:spPr>
          <a:xfrm>
            <a:off x="762000" y="${isTitle ? '1828800' : '457200'}"/>
            <a:ext cx="10668000" cy="${isTitle ? '1371600' : '990600'}"/>
          </a:xfrm>
          <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
        </p:spPr>
        <p:txBody>
          <a:bodyPr wrap="square" anchor="${isTitle ? 'ctr' : 't'}"/>
          <a:lstStyle/>
          <a:p>
            <a:pPr algn="${isTitle ? 'ctr' : 'l'}"/>
            <a:r>
              <a:rPr lang="en-US" sz="${isTitle ? '4000' : '3000'}" b="1" dirty="0">
                <a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill>
                <a:latin typeface="Calibri"/>
              </a:rPr>
              <a:t>${titleText}</a:t>
            </a:r>
          </a:p>
        </p:txBody>
      </p:sp>
      ${
        subtitleText
          ? `<p:sp>
        <p:nvSpPr>
          <p:cNvPr id="4" name="Subtitle"/>
          <p:cNvSpPr/>
          <p:nvPr/>
        </p:nvSpPr>
        <p:spPr>
          <a:xfrm>
            <a:off x="762000" y="${isTitle ? '3352800' : '1400000'}"/>
            <a:ext cx="10668000" cy="685800"/>
          </a:xfrm>
          <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
        </p:spPr>
        <p:txBody>
          <a:bodyPr wrap="square"/>
          <a:lstStyle/>
          <a:p>
            <a:pPr algn="${isTitle ? 'ctr' : 'l'}"/>
            <a:r>
              <a:rPr lang="en-US" sz="2000" dirty="0">
                <a:solidFill><a:srgbClr val="CBD5E1"/></a:solidFill>
                <a:latin typeface="Calibri"/>
              </a:rPr>
              <a:t>${subtitleText}</a:t>
            </a:r>
          </a:p>
        </p:txBody>
      </p:sp>`
          : ''
      }
      ${
        bulletParagraphs.length > 0
          ? `<p:sp>
        <p:nvSpPr>
          <p:cNvPr id="5" name="Body"/>
          <p:cNvSpPr/>
          <p:nvPr/>
        </p:nvSpPr>
        <p:spPr>
          <a:xfrm>
            <a:off x="762000" y="${subtitleText ? (isTitle ? '4150000' : '2150000') : isTitle ? '3500000' : '1650000'}"/>
            <a:ext cx="10668000" cy="4000000"/>
          </a:xfrm>
          <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
        </p:spPr>
        <p:txBody>
          <a:bodyPr wrap="square"/>
          <a:lstStyle/>
          ${bulletParagraphs.join('\n')}
        </p:txBody>
      </p:sp>`
          : ''
      }
      <p:sp>
        <p:nvSpPr>
          <p:cNvPr id="6" name="Footer"/>
          <p:cNvSpPr/>
          <p:nvPr/>
        </p:nvSpPr>
        <p:spPr>
          <a:xfrm>
            <a:off x="762000" y="6324600"/>
            <a:ext cx="10668000" cy="304800"/>
          </a:xfrm>
          <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
        </p:spPr>
        <p:txBody>
          <a:bodyPr/>
          <a:lstStyle/>
          <a:p>
            <a:pPr algn="r"/>
            <a:r>
              <a:rPr lang="en-US" sz="1000" dirty="0">
                <a:solidFill><a:srgbClr val="64748B"/></a:solidFill>
                <a:latin typeface="Calibri"/>
              </a:rPr>
              <a:t>MAX AI Presentation  |  Slide ${slideIndex + 1} / ${totalSlides}</a:t>
            </a:r>
          </a:p>
        </p:txBody>
      </p:sp>
    </p:spTree>
  </p:cSld>
  <p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>
</p:sld>`;
}

function buildNotesSlideXml(notes: string): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:notes xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
         xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
         xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
      <p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="2" name="Notes"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
        <p:spPr><a:xfrm><a:off x="457200" y="457200"/><a:ext cx="5943600" cy="6858000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>
        <p:txBody>
          <a:bodyPr wrap="square"/>
          <a:lstStyle/>
          <a:p><a:r><a:rPr lang="en-US" sz="1200"/><a:t>${escapeXml(notes)}</a:t></a:r></a:p>
        </p:txBody>
      </p:sp>
    </p:spTree>
  </p:cSld>
</p:notes>`;
}

export async function buildPptxUint8Array(title: string, slides: CreationSlide[]): Promise<Uint8Array> {
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  const safeSlides: CreationSlide[] =
    slides.length > 0
      ? slides
      : [{ title: title || 'Presentation', bullets: ['Created with MAX AI'], layout: 'title' }];

  const slideContentTypes = safeSlides
    .map(
      (_, i) =>
        `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`,
    )
    .join('');

  const notesContentTypes = safeSlides
    .map((s, i) =>
      s.speakerNotes?.trim()
        ? `<Override PartName="/ppt/notesSlides/notesSlide${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.notesSlide+xml"/>`
        : '',
    )
    .join('');

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>
  <Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>
  <Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>
  <Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>
  <Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
  ${slideContentTypes}
  ${notesContentTypes}
</Types>`,
  );

  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
</Relationships>`,
  );

  zip.file(
    'docProps/core.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties"
                   xmlns:dc="http://purl.org/dc/elements/1.1/">
  <dc:title>${escapeXml(title || 'MAX AI Presentation')}</dc:title>
  <dc:creator>MAX AI</dc:creator>
</cp:coreProperties>`,
  );

  const slideIdsXml = safeSlides
    .map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 2}"/>`)
    .join('');

  const presentationRelsXml = [
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>`,
    ...safeSlides.map(
      (_, i) =>
        `<Relationship Id="rId${i + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${i + 1}.xml"/>`,
    ),
    `<Relationship Id="rId${safeSlides.length + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="theme/theme1.xml"/>`,
  ].join('');

  zip.file(
    'ppt/presentation.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
                xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
                xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"
                saveSubsetFonts="1">
  <p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>
  <p:sldIdLst>${slideIdsXml}</p:sldIdLst>
  <p:sldSz cx="12192000" cy="6858000" type="screen16x9"/>
  <p:notesSz cx="6858000" cy="9144000"/>
</p:presentation>`,
  );

  zip.file(
    'ppt/_rels/presentation.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${presentationRelsXml}</Relationships>`,
  );

  zip.file(
    'ppt/slideMasters/slideMaster1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
             xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
             xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr></p:spTree></p:cSld>
  <p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>
  <p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>
</p:sldMaster>`,
  );

  zip.file(
    'ppt/slideMasters/_rels/slideMaster1.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/>
</Relationships>`,
  );

  zip.file(
    'ppt/slideLayouts/slideLayout1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
             xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
             xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"
             type="blank" preserve="1">
  <p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr></p:spTree></p:cSld>
</p:sldLayout>`,
  );

  zip.file(
    'ppt/slideLayouts/_rels/slideLayout1.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/>
</Relationships>`,
  );

  zip.file(
    'ppt/theme/theme1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="MAX AI">
  <a:themeElements>
    <a:clrScheme name="MAX">
      <a:dk1><a:srgbClr val="0B1026"/></a:dk1>
      <a:lt1><a:srgbClr val="FFFFFF"/></a:lt1>
      <a:dk2><a:srgbClr val="1E293B"/></a:dk2>
      <a:lt2><a:srgbClr val="E2E8F0"/></a:lt2>
      <a:accent1><a:srgbClr val="6366F1"/></a:accent1>
      <a:accent2><a:srgbClr val="38BDF8"/></a:accent2>
      <a:accent3><a:srgbClr val="A855F7"/></a:accent3>
      <a:accent4><a:srgbClr val="10B981"/></a:accent4>
      <a:accent5><a:srgbClr val="F59E0B"/></a:accent5>
      <a:accent6><a:srgbClr val="EC4899"/></a:accent6>
      <a:hlink><a:srgbClr val="38BDF8"/></a:hlink>
      <a:folHlink><a:srgbClr val="A855F7"/></a:folHlink>
    </a:clrScheme>
    <a:fontScheme name="MAX">
      <a:majorFont><a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont>
      <a:minorFont><a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont>
    </a:fontScheme>
    <a:fmtScheme name="MAX"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst><a:lnStyleLst><a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst></a:fmtScheme>
  </a:themeElements>
</a:theme>`,
  );

  safeSlides.forEach((slide, i) => {
    const idx = i + 1;
    zip.file(`ppt/slides/slide${idx}.xml`, buildSlideXml(slide, i, safeSlides.length));
    const hasNotes = Boolean(slide.speakerNotes?.trim());
    zip.file(
      `ppt/slides/_rels/slide${idx}.xml.rels`,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
  ${hasNotes ? `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesSlide" Target="../notesSlides/notesSlide${idx}.xml"/>` : ''}
</Relationships>`,
    );

    if (hasNotes && slide.speakerNotes) {
      zip.file(`ppt/notesSlides/notesSlide${idx}.xml`, buildNotesSlideXml(slide.speakerNotes));
      zip.file(
        `ppt/notesSlides/_rels/notesSlide${idx}.xml.rels`,
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="../slides/slide${idx}.xml"/>
</Relationships>`,
      );
    }
  });

  return zip.generateAsync({ type: 'uint8array' });
}

export async function buildPptxArchiveBlob(title: string, slides: CreationSlide[]): Promise<Blob> {
  const bytes = await buildPptxUint8Array(title, slides);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new Blob([copy], {
    type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  });
}

// Safe client persistence with in-memory fallback (works even in strict privacy or sandbox modes)
const memoryFallback = new Map<string, string>();

function readStorage(key: string): string | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(key);
    }
  } catch {
    // Fallback below
  }
  return memoryFallback.get(key) ?? null;
}

function writeStorage(key: string, value: string): void {
  memoryFallback.set(key, value);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, value);
    }
  } catch {
    // In-memory fallback already updated
  }
}

export function loadCreationProjects(): SavedCreationProject[] {
  const raw = readStorage(CREATION_PROJECTS_STORAGE_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is SavedCreationProject =>
          Boolean(
            item &&
              typeof item === 'object' &&
              typeof item.id === 'string' &&
              item.plan &&
              Array.isArray(item.versions) &&
              item.versions.length > 0,
          ),
      )
      .slice(0, MAX_SAVED_PROJECTS);
  } catch {
    return [];
  }
}

export function saveCreationProjects(projects: SavedCreationProject[]): void {
  const trimmed = projects.slice(0, MAX_SAVED_PROJECTS).map((p) => ({
    ...p,
    versions: p.versions.slice(-MAX_VERSIONS_PER_PROJECT),
  }));
  writeStorage(CREATION_PROJECTS_STORAGE_KEY, JSON.stringify(trimmed));
}

export function upsertCreationProject(
  existing: SavedCreationProject[],
  next: SavedCreationProject,
): SavedCreationProject[] {
  const filtered = existing.filter((p) => p.id !== next.id);
  const updated = [
    {
      ...next,
      versions: next.versions.slice(-MAX_VERSIONS_PER_PROJECT),
    },
    ...filtered,
  ].slice(0, MAX_SAVED_PROJECTS);
  saveCreationProjects(updated);
  return updated;
}

export function deleteCreationProject(
  existing: SavedCreationProject[],
  projectId: string,
): SavedCreationProject[] {
  const updated = existing.filter((p) => p.id !== projectId);
  saveCreationProjects(updated);
  return updated;
}
