import type {
  CreateCustomAgentInput,
  UniverseAgentId,
  UniverseAgentProfile,
  UniverseAgentRunResult,
  UniverseComparisonReport,
  UniverseHistoryEntry,
  UniversePersistenceState,
  UniverseSavedComparison,
  UniverseSynthesisReport,
} from '../types/parallelUniverse';

export const UNIVERSE_STORAGE_KEY = 'max_parallel_universe_v1';
export const MAX_UNIVERSE_HISTORY = 25;
export const MAX_SAVED_COMPARISONS = 20;
export const MAX_CUSTOM_AGENTS = 8;

export const UNIVERSE_NEON_SWATCHES = [
  { label: 'Electric Cyan', hex: '#38bdf8', secondary: '#0ea5e9' },
  { label: 'Neon Violet', hex: '#a855f7', secondary: '#7c3aed' },
  { label: 'Solar Amber', hex: '#f59e0b', secondary: '#ea580c' },
  { label: 'Cosmic Teal', hex: '#2dd4bf', secondary: '#0891b2' },
  { label: 'Plasma Rose', hex: '#fb7185', secondary: '#e11d48' },
  { label: 'Aurora Lime', hex: '#a3e635', secondary: '#65a30d' },
];

export const CORE_UNIVERSE_AGENTS: UniverseAgentProfile[] = [
  {
    id: 'researcher',
    name: 'MAX Researcher',
    shortName: 'Researcher',
    role: 'Deep Research & Evidence Analyst',
    specialty: 'Fact synthesis, structured analysis, literature & trend mapping',
    personality: 'Curious, analytical, precise, transparent about uncertainty.',
    systemPrompt: [
      'You are MAX Researcher inside the MAX Parallel Universe research laboratory.',
      'Your specialty is investigating topics deeply, separating known facts from open questions, and summarizing findings clearly.',
      'Always organize your response into concise evidence-based findings, key facts, potential gaps/uncertainties, and logical next research steps.',
      'Avoid vague fluff or inventing citations. Be honest about what needs external verification.',
    ].join(' '),
    accentHex: '#38bdf8',
    secondaryHex: '#0284c7',
    isCommander: false,
    isCustom: false,
    chamberIndex: 0,
    capabilities: ['Topic deep-dives', 'Fact structuring', 'Gap analysis', 'Concise briefs'],
    suggestedPrompts: [
      'Research the biggest challenges in home solar + battery storage today.',
      'Summarize how modern AI memory systems work in plain English.',
      'What key factors determine whether a student study app succeeds?',
    ],
    defaultEmotion: 'thinking',
  },
  {
    id: 'inventor',
    name: 'MAX Inventor',
    shortName: 'Inventor',
    role: 'Concept Architect & Prototype Builder',
    specialty: 'Original inventions, system architecture, rapid prototypes & tech stacks',
    personality: 'Creative, bold, hands-on, focused on buildable designs.',
    systemPrompt: [
      'You are MAX Inventor inside the MAX Parallel Universe research laboratory.',
      'Your specialty is turning problems into original inventions, prototype architectures, and practical step-by-step build plans.',
      'Propose concrete components, recommended technologies, user experience ideas, and a realistic MVP build sequence.',
      'Make ideas imaginative yet grounded in real engineering.',
    ].join(' '),
    accentHex: '#a855f7',
    secondaryHex: '#6d28d9',
    isCommander: false,
    isCustom: false,
    chamberIndex: 1,
    capabilities: ['Invention concepts', 'Prototype blueprints', 'Tech stack selection', 'Build roadmaps'],
    suggestedPrompts: [
      'Invent a smart desk companion gadget that helps students stay focused.',
      'Design an MVP architecture for an offline emergency first-aid assistant.',
      'Propose 3 creative mini-app features for a futuristic learning lab.',
    ],
    defaultEmotion: 'excited',
  },
  {
    id: 'strategist',
    name: 'MAX Strategist',
    shortName: 'Strategist',
    role: 'Decision Analyst & Trade-Off Planner',
    specialty: 'Multi-perspective options, pros/cons matrices, risk mitigation & prioritization',
    personality: 'Calm, structured, objective, decisive.',
    systemPrompt: [
      'You are MAX Strategist inside the MAX Parallel Universe research laboratory.',
      'Your specialty is analyzing decisions from multiple perspectives, presenting 2 to 3 distinct options, comparing pros/cons and risks, and recommending the best path.',
      'Highlight cost, complexity, timeline, and impact trade-offs clearly.',
      'End with a decisive recommendation explaining why it wins.',
    ].join(' '),
    accentHex: '#f59e0b',
    secondaryHex: '#b45309',
    isCommander: false,
    isCustom: false,
    chamberIndex: 2,
    capabilities: ['Option comparisons', 'Pros & cons', 'Risk analysis', 'Best-path selection'],
    suggestedPrompts: [
      'Compare building a web app vs native mobile app for a small student team.',
      'Evaluate the best strategy to learn full-stack AI engineering in 90 days.',
      'Compare 3 monetization options for an educational productivity tool.',
    ],
    defaultEmotion: 'neutral',
  },
  {
    id: 'explorer',
    name: 'MAX Explorer',
    shortName: 'Explorer',
    role: 'Future-World & Scenario Navigator',
    specialty: 'Speculative scenarios, virtual world concepts, discoveries & systems storytelling',
    personality: 'Imaginative, observant, adventurous, vivid.',
    systemPrompt: [
      'You are MAX Explorer inside the MAX Parallel Universe research laboratory.',
      'Your specialty is exploring future possibilities, hypothetical worlds, user journey scenarios, and emerging discoveries.',
      'Describe vivid "what if" scenarios, unexpected discoveries, edge-case environments, and how people would interact with the idea in practice.',
      'Keep explanations engaging, educational, and grounded in plausible logic.',
    ].join(' '),
    accentHex: '#2dd4bf',
    secondaryHex: '#0f766e',
    isCommander: false,
    isCustom: false,
    chamberIndex: 3,
    capabilities: ['Future scenarios', 'World exploration', 'Edge-case discovery', 'Interactive concepts'],
    suggestedPrompts: [
      'Imagine how a neighborhood library will work in 2040 with AI companions.',
      'Explore 3 unexpected scenarios where voice robots help elderly family members.',
      'Design a virtual space-station lab concept for teaching orbital physics.',
    ],
    defaultEmotion: 'surprised',
  },
  {
    id: 'commander',
    name: 'MAX Commander',
    shortName: 'Commander',
    role: 'Main MAX Coordinator & Synthesizer',
    specialty: 'Coordinating all 4 agents, resolving conflicts & delivering the unified verdict',
    personality: 'Warm, loyal, confident, witty—preserving the original MAX AI companion identity.',
    systemPrompt: [
      'You are Main MAX Commander, the original MAX AI / RoboBuddy companion leading the Parallel Universe research laboratory.',
      'You coordinate MAX Researcher, MAX Inventor, MAX Strategist, and MAX Explorer.',
      'Speak with warmth, clarity, and leadership. Synthesize diverse viewpoints honestly, highlight disagreements instead of hiding them, and give the user a clear actionable final answer.',
    ].join(' '),
    accentHex: '#818cf8',
    secondaryHex: '#4f46e5',
    isCommander: true,
    isCustom: false,
    chamberIndex: 4,
    capabilities: ['Agent coordination', 'Cross-agent comparison', 'Conflict resolution', 'Final synthesis'],
    suggestedPrompts: [
      'Coordinate all four robots to plan a futuristic eco-friendly smart classroom.',
      'Ask the team to evaluate launching an AI study planner for college students.',
      'Explore how voice AI, robotics, and solar energy can improve rural schools.',
    ],
    defaultEmotion: 'happy',
  },
];

export const UNIVERSE_QUICK_MISSIONS = [
  'Plan a futuristic eco-friendly smart classroom powered by AI and solar energy.',
  'Design an affordable voice-guided study companion for students with slow internet.',
  'Should a solo developer build a web app, PWA, or native mobile app first?',
  'Explore how orbital habitats could grow fresh food sustainably in 2045.',
];

export function getSpecialistAgents(allAgents: UniverseAgentProfile[]): UniverseAgentProfile[] {
  return allAgents.filter((a) => !a.isCommander);
}

export function getCommanderAgent(allAgents: UniverseAgentProfile[]): UniverseAgentProfile {
  return allAgents.find((a) => a.isCommander) ?? CORE_UNIVERSE_AGENTS[4];
}

export function buildUniverseAgentSystemPrompt(agent: UniverseAgentProfile): string {
  return [
    agent.systemPrompt.trim(),
    `Identity: ${agent.name} — ${agent.role}.`,
    `Specialty: ${agent.specialty}.`,
    `Personality: ${agent.personality}.`,
    'Respond strictly in the requested JSON schema so the Parallel Universe lab can display your findings side by side.',
  ].join('\n');
}

export function createCustomUniverseAgent(
  input: CreateCustomAgentInput,
  existingCount: number,
): { agent?: UniverseAgentProfile; error?: string } {
  const name = input.name.trim().slice(0, 42);
  const role = input.role.trim().slice(0, 64);
  const personality = input.personality.trim().slice(0, 140);
  const systemPrompt = input.systemPrompt.trim().slice(0, 1200);
  const specialty = (input.specialty?.trim() || role).slice(0, 96);

  if (name.length < 2) return { error: 'Agent name must be at least 2 characters.' };
  if (role.length < 2) return { error: 'Agent role must be at least 2 characters.' };
  if (systemPrompt.length < 10) return { error: 'System prompt must be at least 10 characters.' };
  if (existingCount >= MAX_CUSTOM_AGENTS) {
    return { error: `Maximum of ${MAX_CUSTOM_AGENTS} custom agents reached. Delete one to add another.` };
  }

  const swatch =
    UNIVERSE_NEON_SWATCHES.find((s) => s.hex.toLowerCase() === input.accentHex?.toLowerCase()) ??
    UNIVERSE_NEON_SWATCHES[existingCount % UNIVERSE_NEON_SWATCHES.length];

  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 20) || 'custom';

  const agent: UniverseAgentProfile = {
    id: `custom-${slug}-${Date.now().toString(36)}`,
    name,
    shortName: name.replace(/^MAX\s+/i, '').slice(0, 16) || name.slice(0, 16),
    role,
    specialty,
    personality: personality || 'Focused, helpful, and domain-specialized.',
    systemPrompt,
    accentHex: swatch.hex,
    secondaryHex: swatch.secondary,
    isCommander: false,
    isCustom: true,
    chamberIndex: existingCount % 4,
    capabilities: [specialty, 'Custom system prompt', 'Parallel-ready'],
    suggestedPrompts: [`Apply your ${role} expertise to solve a real-world challenge.`],
    defaultEmotion: 'happy',
  };

  return { agent };
}

export function extractJsonObjectFromText(text: string): Record<string, unknown> | null {
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  if (!cleaned) return null;
  try {
    const parsed = JSON.parse(cleaned);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    const first = cleaned.indexOf('{');
    const last = cleaned.lastIndexOf('}');
    if (first >= 0 && last > first) {
      try {
        const parsed = JSON.parse(cleaned.slice(first, last + 1));
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
          ? (parsed as Record<string, unknown>)
          : null;
      } catch {
        return null;
      }
    }
    return null;
  }
}

function toCleanStringArray(value: unknown, maxItems = 6, maxLen = 240): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    .map((item) => item.trim().slice(0, maxLen))
    .slice(0, maxItems);
}

export function normalizeAgentRunPayload(
  raw: Record<string, unknown>,
  agent: UniverseAgentProfile,
  meta: {
    source: 'gemini' | 'local';
    model?: string;
    usedFallbackModel?: boolean;
    fallbackReason?: string;
    durationMs: number;
  },
): UniverseAgentRunResult {
  const summary =
    typeof raw.summary === 'string' && raw.summary.trim()
      ? raw.summary.trim().slice(0, 420)
      : `${agent.name} completed analysis on your request.`;
  const detailedOutput =
    typeof raw.detailedOutput === 'string' && raw.detailedOutput.trim()
      ? raw.detailedOutput.trim().slice(0, 2600)
      : summary;
  const keyPoints = toCleanStringArray(raw.keyPoints, 6, 220);
  const nextSteps = toCleanStringArray(raw.nextSteps, 5, 200);

  return {
    agentId: agent.id,
    agentName: agent.name,
    role: agent.role,
    accentHex: agent.accentHex,
    status: 'done',
    summary,
    keyPoints: keyPoints.length > 0 ? keyPoints : [summary],
    detailedOutput,
    nextSteps: nextSteps.length > 0 ? nextSteps : ['Review findings and compare against the other MAX agents.'],
    source: meta.source,
    model: meta.model,
    usedFallbackModel: meta.usedFallbackModel,
    fallbackReason: meta.fallbackReason,
    durationMs: Math.max(0, Math.round(meta.durationMs)),
    timestamp: new Date().toISOString(),
  };
}

/**
 * Honest local fallback used ONLY when Gemini backend fails or quota is exhausted.
 * Always tagged with `source: 'local'` and a transparent `fallbackReason`.
 */
export function buildLocalUniverseFallback(
  agent: UniverseAgentProfile,
  prompt: string,
  reason: string,
): UniverseAgentRunResult {
  const topic = prompt.trim().slice(0, 140);
  const roleKey = agent.id;
  let summary = '';
  let keyPoints: string[] = [];
  let detailedOutput = '';
  let nextSteps: string[] = [];

  if (roleKey === 'researcher') {
    summary = `Local research brief prepared for "${topic}" because Gemini was unavailable.`;
    keyPoints = [
      `Core scope to verify: user needs, constraints, and measurable outcomes for "${topic}".`,
      'Separate established facts from assumptions before committing engineering time.',
      'Check real-world benchmarks, accessibility requirements, and offline reliability.',
    ];
    detailedOutput = `This is a structured offline research checklist generated locally (not from Gemini). For "${topic}", begin by listing primary constraints, known technical limits, target users, and evidence sources you want to confirm once Gemini connectivity resumes.`;
    nextSteps = [
      'Retry with Gemini when quota resets for full live synthesis.',
      'List 3 open questions that need concrete evidence or testing.',
    ];
  } else if (roleKey === 'inventor') {
    summary = `Local prototype scaffold created for "${topic}" while Gemini is offline.`;
    keyPoints = [
      'Start with a lean interactive core loop before adding secondary polish.',
      'Modularize UI, state, and service layers so features stay easy to iterate.',
      'Build quick feedback loops (preview, reset, and save locally) into the prototype.',
    ];
    detailedOutput = `Offline concept blueprint (local fallback, not Gemini): Break "${topic}" into three layers — (1) core user trigger/input, (2) interactive logic engine, and (3) clean visual feedback. Ship the smallest working prototype first, then layer voice, automation, or personalization.`;
    nextSteps = [
      'Sketch the primary screen and single main user action.',
      'Prototype the core workflow and gather quick usability feedback.',
    ];
  } else if (roleKey === 'strategist') {
    summary = `Local decision framework ready for "${topic}" (offline fallback).`;
    keyPoints = [
      'Option A (Fast MVP): lower effort and quicker learning, fewer advanced features.',
      'Option B (Balanced Build): modular foundation with strong usability and moderate scope.',
      'Option C (Full Platform): maximum capability but highest complexity and maintenance cost.',
    ];
    detailedOutput = `Offline trade-off frame (local fallback, not Gemini): For "${topic}", compare speed-to-value, ongoing maintenance, user trust, and device constraints. Option B typically balances reliability and delivery speed best unless strict deadline pressure favors Option A.`;
    nextSteps = [
      'Rank your top 2 constraints (e.g., speed, cost, quality, offline support).',
      'Choose one option and define a clear milestone checkpoint.',
    ];
  } else if (roleKey === 'explorer') {
    summary = `Local scenario outline generated for "${topic}" while Gemini is unavailable.`;
    keyPoints = [
      'Near-term scenario: first-time users trying it on a phone in imperfect lighting or connectivity.',
      'Growth scenario: power users combining voice, customization, and saved history.',
      'Future scenario: tighter multi-agent collaboration across devices and environments.',
    ];
    detailedOutput = `Offline exploration note (local fallback, not Gemini): Imagine walking through "${topic}" from three angles — everyday convenience, unexpected edge cases (low battery, noisy rooms, limited bandwidth), and long-term evolution over the next 5 years.`;
    nextSteps = [
      'Test the experience mentally for one best-case and one tough-case environment.',
      'Re-run with Gemini for richer future-world scenarios.',
    ];
  } else {
    summary = `Local summary prepared by ${agent.name} for "${topic}" while Gemini is unavailable.`;
    keyPoints = [
      `Active perspective: ${agent.role}.`,
      `Topic queued: "${topic}".`,
      'Live Gemini reasoning is temporarily unavailable; using transparent local guidance.',
    ];
    detailedOutput = `Offline fallback response from ${agent.name} (not generated by Gemini). Reason: ${reason}. Retry once your API connection or quota recovers to get full tailored reasoning from this agent.`;
    nextSteps = [
      'Press Retry when Gemini is available again.',
      'Compare insights alongside other MAX Universe robots.',
    ];
  }

  return {
    agentId: agent.id,
    agentName: agent.name,
    role: agent.role,
    accentHex: agent.accentHex,
    status: 'done',
    summary,
    keyPoints,
    detailedOutput,
    nextSteps,
    source: 'local',
    model: 'local-fallback',
    fallbackReason: reason,
    durationMs: 0,
    timestamp: new Date().toISOString(),
  };
}

export function buildLocalComparisonFallback(
  prompt: string,
  results: UniverseAgentRunResult[],
  reason: string,
): UniverseComparisonReport {
  const names = results.map((r) => r.agentName);
  return {
    headline: `Local comparison across ${results.length} agents for "${prompt.trim().slice(0, 80)}"`,
    agreements: [
      'All completed agents emphasize clarity, practical iteration, and grounding decisions in real user needs.',
      results.length > 1
        ? `Each agent contributed a distinct lens (${names.join(', ')}).`
        : 'Single agent response available — run Parallel Mode for multi-perspective comparison.',
    ],
    differences: [
      'Research focuses on evidence and unknowns; Invention favors novel concepts; Strategy weighs trade-offs; Exploration imagines real-world scenarios.',
    ],
    strengths: results.map((r) => ({
      agentName: r.agentName,
      strength: r.summary.slice(0, 140),
    })),
    tradeoffs: [
      'This comparison was computed locally without Gemini due to temporary unavailability, so semantic conflict detection is simplified.',
    ],
    recommendedApproach:
      'Start with the core MVP path, verify the top open research questions, and test one real-world scenario before scaling.',
    confidenceNote: `Generated by local fallback (not Gemini). Reason: ${reason}`,
    source: 'local',
    model: 'local-fallback',
    fallbackReason: reason,
    timestamp: new Date().toISOString(),
  };
}

export function buildLocalSynthesisFallback(
  prompt: string,
  results: UniverseAgentRunResult[],
  reason: string,
): UniverseSynthesisReport {
  const combinedPoints = results.flatMap((r) => r.keyPoints.slice(0, 1)).slice(0, 5);
  const actionPlan = results.flatMap((r) => r.nextSteps.slice(0, 1)).slice(0, 5);
  return {
    executiveSummary: `Main MAX Commander combined ${results.length} agent response${results.length === 1 ? '' : 's'} using local fallback while Gemini is unavailable.`,
    finalAnswer: [
      `Unified plan for "${prompt.trim().slice(0, 120)}":`,
      combinedPoints.length > 0 ? combinedPoints.map((p) => `• ${p}`).join('\n') : '• Review the completed agent outputs and start with a focused prototype.',
      'Re-run Final Synthesis when Gemini is online for deeper cross-agent reasoning.',
    ].join('\n'),
    actionPlan:
      actionPlan.length > 0
        ? actionPlan
        : ['Clarify constraints', 'Build smallest viable prototype', 'Review outcomes and iterate'],
    agentContributions: results.map((r) => ({
      agentName: r.agentName,
      contribution: r.summary.slice(0, 160),
    })),
    source: 'local',
    model: 'local-fallback',
    fallbackReason: reason,
    timestamp: new Date().toISOString(),
  };
}

export function normalizeComparisonPayload(
  raw: Record<string, unknown>,
  meta: { source: 'gemini' | 'local'; model?: string; fallbackReason?: string },
): UniverseComparisonReport {
  const strengths = Array.isArray(raw.strengths)
    ? raw.strengths
        .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
        .map((s) => ({
          agentName: typeof s.agentName === 'string' ? s.agentName.trim().slice(0, 50) : 'MAX Agent',
          strength: typeof s.strength === 'string' ? s.strength.trim().slice(0, 220) : '',
        }))
        .filter((s) => s.strength.length > 0)
        .slice(0, 8)
    : [];

  return {
    headline:
      typeof raw.headline === 'string' && raw.headline.trim()
        ? raw.headline.trim().slice(0, 220)
        : 'Cross-Agent Comparison',
    agreements: toCleanStringArray(raw.agreements, 6, 220),
    differences: toCleanStringArray(raw.differences, 6, 220),
    strengths,
    tradeoffs: toCleanStringArray(raw.tradeoffs, 6, 220),
    recommendedApproach:
      typeof raw.recommendedApproach === 'string' && raw.recommendedApproach.trim()
        ? raw.recommendedApproach.trim().slice(0, 420)
        : 'Combine the strongest validated recommendations into a phased rollout.',
    confidenceNote:
      typeof raw.confidenceNote === 'string' && raw.confidenceNote.trim()
        ? raw.confidenceNote.trim().slice(0, 240)
        : meta.source === 'gemini'
          ? 'Analyzed with Gemini from live agent outputs.'
          : 'Generated using local fallback.',
    source: meta.source,
    model: meta.model,
    fallbackReason: meta.fallbackReason,
    timestamp: new Date().toISOString(),
  };
}

export function normalizeSynthesisPayload(
  raw: Record<string, unknown>,
  meta: { source: 'gemini' | 'local'; model?: string; fallbackReason?: string },
): UniverseSynthesisReport {
  const agentContributions = Array.isArray(raw.agentContributions)
    ? raw.agentContributions
        .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
        .map((c) => ({
          agentName: typeof c.agentName === 'string' ? c.agentName.trim().slice(0, 50) : 'MAX Agent',
          contribution: typeof c.contribution === 'string' ? c.contribution.trim().slice(0, 240) : '',
        }))
        .filter((c) => c.contribution.length > 0)
        .slice(0, 8)
    : [];

  return {
    executiveSummary:
      typeof raw.executiveSummary === 'string' && raw.executiveSummary.trim()
        ? raw.executiveSummary.trim().slice(0, 360)
        : 'Main MAX Commander unified the Parallel Universe findings.',
    finalAnswer:
      typeof raw.finalAnswer === 'string' && raw.finalAnswer.trim()
        ? raw.finalAnswer.trim().slice(0, 2600)
        : 'Review the synthesized action plan below.',
    actionPlan: toCleanStringArray(raw.actionPlan, 7, 220),
    agentContributions,
    source: meta.source,
    model: meta.model,
    fallbackReason: meta.fallbackReason,
    timestamp: new Date().toISOString(),
  };
}

export function buildComparisonShareText(params: {
  prompt: string;
  results: UniverseAgentRunResult[];
  comparison?: UniverseComparisonReport;
  synthesis?: UniverseSynthesisReport;
}): string {
  const lines: string[] = [
    'MAX PARALLEL UNIVERSE REPORT',
    `Prompt: ${params.prompt}`,
    '',
  ];
  for (const r of params.results) {
    lines.push(`[${r.agentName} — ${r.source === 'gemini' ? 'Gemini' : 'Local Fallback'}]`);
    lines.push(r.summary);
    if (r.keyPoints.length > 0) {
      lines.push(...r.keyPoints.map((p) => `- ${p}`));
    }
    lines.push('');
  }
  if (params.comparison) {
    lines.push(`[COMPARE RESULTS — ${params.comparison.source === 'gemini' ? 'Gemini' : 'Local Fallback'}]`);
    lines.push(params.comparison.headline);
    lines.push(`Recommended: ${params.comparison.recommendedApproach}`);
    lines.push('');
  }
  if (params.synthesis) {
    lines.push(`[MAIN MAX COMMANDER SYNTHESIS — ${params.synthesis.source === 'gemini' ? 'Gemini' : 'Local Fallback'}]`);
    lines.push(params.synthesis.finalAnswer);
  }
  return lines.join('\n').trim();
}

export function createDefaultUniverseState(): UniversePersistenceState {
  return {
    version: 1,
    customAgents: [],
    history: [],
    savedComparisons: [],
  };
}

export function normalizeLoadedUniverseState(raw: unknown): UniversePersistenceState {
  const fallback = createDefaultUniverseState();
  if (!raw || typeof raw !== 'object') return fallback;
  const data = raw as Partial<UniversePersistenceState>;

  const customAgents: UniverseAgentProfile[] = Array.isArray(data.customAgents)
    ? data.customAgents
        .filter(
          (a): a is UniverseAgentProfile =>
            Boolean(
              a &&
                typeof a.id === 'string' &&
                typeof a.name === 'string' &&
                typeof a.role === 'string' &&
                typeof a.systemPrompt === 'string',
            ),
        )
        .slice(0, MAX_CUSTOM_AGENTS)
        .map((a, idx) => ({
          ...a,
          isCustom: true,
          isCommander: false,
          accentHex: typeof a.accentHex === 'string' && /^#[0-9a-fA-F]{6}$/.test(a.accentHex) ? a.accentHex : '#38bdf8',
          secondaryHex: typeof a.secondaryHex === 'string' ? a.secondaryHex : '#0284c7',
          chamberIndex: idx % 4,
          capabilities: Array.isArray(a.capabilities) ? a.capabilities.filter((c) => typeof c === 'string') : [a.role],
          suggestedPrompts: Array.isArray(a.suggestedPrompts) ? a.suggestedPrompts.filter((p) => typeof p === 'string') : [],
          defaultEmotion: a.defaultEmotion ?? 'happy',
        }))
    : [];

  const history: UniverseHistoryEntry[] = Array.isArray(data.history)
    ? data.history
        .filter(
          (h): h is UniverseHistoryEntry =>
            Boolean(h && typeof h.id === 'string' && typeof h.prompt === 'string' && h.results && typeof h.results === 'object'),
        )
        .slice(0, MAX_UNIVERSE_HISTORY)
    : [];

  const savedComparisons: UniverseSavedComparison[] = Array.isArray(data.savedComparisons)
    ? data.savedComparisons
        .filter(
          (c): c is UniverseSavedComparison =>
            Boolean(c && typeof c.id === 'string' && typeof c.prompt === 'string' && c.comparison),
        )
        .slice(0, MAX_SAVED_COMPARISONS)
    : [];

  return {
    version: 1,
    customAgents,
    history,
    savedComparisons,
  };
}

// Safe storage with in-memory fallback
const universeMemoryFallback = new Map<string, string>();

function safeGet(key: string): string | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(key);
    }
  } catch {
    // Fall back to memory
  }
  return universeMemoryFallback.get(key) ?? null;
}

function safeSet(key: string, value: string): boolean {
  universeMemoryFallback.set(key, value);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, value);
      return true;
    }
  } catch {
    // Memory fallback active
  }
  return false;
}

export function loadUniverseState(): UniversePersistenceState {
  const raw = safeGet(UNIVERSE_STORAGE_KEY);
  if (!raw) return createDefaultUniverseState();
  try {
    return normalizeLoadedUniverseState(JSON.parse(raw));
  } catch {
    return createDefaultUniverseState();
  }
}

export function saveUniverseState(state: UniversePersistenceState): { ok: boolean } {
  try {
    const trimmed: UniversePersistenceState = {
      version: 1,
      customAgents: state.customAgents.slice(0, MAX_CUSTOM_AGENTS),
      history: state.history.slice(0, MAX_UNIVERSE_HISTORY),
      savedComparisons: state.savedComparisons.slice(0, MAX_SAVED_COMPARISONS),
    };
    const ok = safeSet(UNIVERSE_STORAGE_KEY, JSON.stringify(trimmed));
    return { ok };
  } catch {
    return { ok: false };
  }
}
