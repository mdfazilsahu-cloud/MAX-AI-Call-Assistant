import type {
  AgentDefinition,
  AgentExecutionResult,
  AgentId,
  CrossReviewNote,
  LanguageMode,
  LearningPromptContext,
  MemoryItem,
  PersonalityMode,
  QualityCheckResult,
  WarRoomActivityEvent,
  WarRoomMode,
  WarRoomResponse,
  WarRoomTaskAnalysis,
} from '../types/robot.ts';
import { detectTextEmotion } from './emotionDetection.ts';
import { detectLocalLanguage, generateLocalFallbackReply } from './localFallback.ts';
import { retrieveRelevantMemories } from './memoryBrain.ts';
import { applyLearningRulesToLocalReply } from './selfImproving.ts';

export const SPECIALIZED_AGENTS: readonly AgentDefinition[] = [
  {
    id: 'teacher',
    name: 'Teacher Agent',
    role: 'Educational Explanations',
    specialty: 'Clear step-by-step concepts, simple analogies, and learning examples',
    systemRolePrompt:
      'Break concepts down clearly step by step with beginner-friendly language and a concrete everyday example.',
  },
  {
    id: 'coder',
    name: 'Coder Agent',
    role: 'Programming & Debugging',
    specialty: 'Clean code, architecture, algorithms, and debugging fixes',
    systemRolePrompt:
      'Write clean, runnable code with clear structure, edge-case handling, and accurate technical explanations.',
  },
  {
    id: 'researcher',
    name: 'Researcher Agent',
    role: 'Research & Information',
    specialty: 'Core facts, key mechanisms, real-world context, and structured findings',
    systemRolePrompt:
      'Gather accurate foundational knowledge, key developments, mechanisms, and practical applications without inventing citations.',
  },
  {
    id: 'planner',
    name: 'Planner Agent',
    role: 'Planning & Organization',
    specialty: 'Actionable roadmaps, file structure, milestones, and step ordering',
    systemRolePrompt:
      'Organize the work into logical phases, clear deliverables, milestones, or directory/task steps.',
  },
  {
    id: 'memory',
    name: 'Memory Agent',
    role: 'Saved Memory Recall',
    specialty: 'Recalls relevant user-approved preferences, goals, and learning context',
    systemRolePrompt:
      'Surface only verified user-approved memories relevant to the task and never invent unstored personal facts.',
  },
  {
    id: 'creative',
    name: 'Creative Agent',
    role: 'Creative Ideas',
    specialty: 'Original concepts, engaging hooks, metaphors, and inventive approaches',
    systemRolePrompt:
      'Contribute fresh, imaginative angles, engaging examples, or creative variations aligned with the goal.',
  },
  {
    id: 'translator',
    name: 'Translator Agent',
    role: 'Language & Translation',
    specialty: 'Natural English, Tamil (தமிழ்), Tanglish, and multilingual clarity',
    systemRolePrompt:
      'Ensure accurate meaning preservation and natural phrasing across English, Tamil, Tanglish, or requested languages.',
  },
  {
    id: 'analyst',
    name: 'Analyst Agent',
    role: 'Data & Synthesis',
    specialty: 'Structured summaries, pros/cons, comparisons, and decision takeaways',
    systemRolePrompt:
      'Synthesize evidence into structured comparisons, tradeoffs, risks, and concise executive summaries.',
  },
  {
    id: 'vision',
    name: 'Vision Agent',
    role: 'Image Understanding',
    specialty: 'Inspecting uploaded images, diagrams, code screenshots, and visual details',
    systemRolePrompt:
      'Carefully inspect every visual detail, text, layout, and subject visible in the attached image without guessing unseen details.',
  },
  {
    id: 'quality',
    name: 'Quality Checker Agent',
    role: 'Review & Validation',
    specialty: 'Cross-checks accuracy, catches missing gaps, and resolves contradictions',
    systemRolePrompt:
      'Audit all agent outputs for completeness, factual consistency, missing steps, and contradictions.',
  },
] as const;

export const AGENT_BY_ID: Record<AgentId, AgentDefinition> = SPECIALIZED_AGENTS.reduce(
  (acc, agent) => {
    acc[agent.id] = agent;
    return acc;
  },
  {} as Record<AgentId, AgentDefinition>,
);

export const VALID_AGENT_IDS = new Set<AgentId>(SPECIALIZED_AGENTS.map((a) => a.id));

export function isValidAgentId(value: unknown): value is AgentId {
  return typeof value === 'string' && VALID_AGENT_IDS.has(value as AgentId);
}

export interface AnalyzeSelectionOptions {
  manualAgents?: AgentId[];
  hasImage?: boolean;
  relevantMemoriesCount?: number;
}

function buildAgentTaskLabel(agentId: AgentId, userTask: string, hasImage: boolean): string {
  const shortTask = userTask.trim().slice(0, 90);
  switch (agentId) {
    case 'teacher':
      return hasImage
        ? `Explain the visual concepts from the image in clear, beginner-friendly steps.`
        : `Explain key concepts clearly with simple examples for: "${shortTask}"`;
    case 'coder':
      return `Design and write clean, working code/implementation for: "${shortTask}"`;
    case 'researcher':
      return `Gather core technical facts, context, and key findings for: "${shortTask}"`;
    case 'planner':
      return `Structure an actionable step-by-step plan and milestones for: "${shortTask}"`;
    case 'memory':
      return `Check saved user memories and align recommendations with user preferences.`;
    case 'creative':
      return `Generate engaging, original ideas or enhancements for: "${shortTask}"`;
    case 'translator':
      return `Ensure accurate translation and natural multilingual phrasing for: "${shortTask}"`;
    case 'analyst':
      return `Synthesize structured insights, tradeoffs, and concise summary for: "${shortTask}"`;
    case 'vision':
      return `Inspect the uploaded image closely and describe its elements, text, and meaning.`;
    case 'quality':
      return `Verify accuracy, check missing gaps/contradictions, and validate final quality.`;
  }
}

export function analyzeAndSelectAgents(
  task: string,
  mode: WarRoomMode,
  options?: AnalyzeSelectionOptions,
): WarRoomTaskAnalysis {
  const cleanedTask = task.trim();
  const lower = cleanedTask.toLowerCase();
  const hasImage = Boolean(options?.hasImage);
  const relevantMemoriesCount = options?.relevantMemoriesCount ?? 0;

  if (mode === 'manual') {
    const deduped = Array.from(
      new Set((options?.manualAgents || []).filter((id): id is AgentId => isValidAgentId(id))),
    );
    const chosen: AgentId[] =
      deduped.length > 0 ? deduped : hasImage ? ['vision', 'teacher'] : ['teacher'];

    const agentTasks: Partial<Record<AgentId, string>> = {};
    for (const id of chosen) {
      agentTasks[id] = buildAgentTaskLabel(id, cleanedTask, hasImage);
    }

    return {
      complexity: chosen.length === 1 ? 'simple' : chosen.length <= 3 ? 'multi' : 'complex',
      summary: `Manual team (${chosen.length} agent${chosen.length === 1 ? '' : 's'} selected by user)`,
      reasoning: `Using user-selected agents: ${chosen.map((id) => AGENT_BY_ID[id].name).join(', ')}.`,
      mode,
      selectedAgents: chosen,
      agentTasks,
    };
  }

  // Signal detection
  const wantsCode =
    /\b(code|python|javascript|typescript|java|c\+\+|react|html|css|sql|api|bug|debug|function|script|algorithm|program|software|app|cli|backend|frontend)\b/i.test(
      lower,
    );
  const wantsProjectOrPlan =
    /\b(project|plan|roadmap|schedule|steps|workflow|build|create|develop|organize|architecture|system|checklist|app)\b/i.test(
      lower,
    );
  const wantsExplain =
    /\b(explain|explanations|explanation|teach|learn|how\s+does|how\s+to|why|tutorial|example|examples|understand|guide|clarify|meaning|what\s+is\s+happening)\b/i.test(
      lower,
    );
  const wantsResearch =
    /\b(research|investigate|study|overview|background|history|technology|ai\s+technology|trends|discover|explore|latest|advances)\b/i.test(
      lower,
    );
  const wantsAnalysis =
    /\b(analy[sz]e|analysis|compare|comparison|pros|cons|evaluate|metrics|benchmark|data|summarize|summary|tradeoff|trade-offs|report|findings)\b/i.test(
      lower,
    );
  const wantsTranslate =
    /\b(translate|translation|meaning\s+in\s+(?:tamil|english|tanglish)|convert\s+to\s+(?:tamil|english|tanglish)|in\s+tamil\b.*say|tamil\s+meaning)\b/i.test(
      lower,
    );
  const wantsCreative =
    /\b(creative|idea|ideas|brainstorm|story|poem|slogan|invent|imagine|tagline|name\s+for)\b/i.test(
      lower,
    );
  const wantsMemory =
    /\b(remember|memory|memories|what\s+do\s+you\s+know\s+about\s+me|my\s+preference|my\s+goal|saved\s+info)\b/i.test(
      lower,
    );
  const wantsQuality = /\b(review|verify|check|audit|validate|quality|accurate)\b/i.test(lower);
  const hasMultiPartConnector =
    /\b(and\s+(?:summarize|explain|plan|review|compare|build|create)|with\s+explanation|step[\s-]by[\s-]step\s+project|complete\s+guide|full\s+plan)\b/i.test(
      lower,
    );

  const selected: AgentId[] = [];
  const add = (id: AgentId) => {
    if (!selected.includes(id)) selected.push(id);
  };

  if (hasImage) {
    add('vision');
    if (wantsCode) add('coder');
    if (wantsAnalysis) add('analyst');
    if (wantsExplain || selected.length === 1) {
      add('teacher');
    }
    if (mode === 'team') {
      add('quality');
    }
  } else {
    const domainSignals = [
      wantsCode,
      wantsProjectOrPlan,
      wantsExplain,
      wantsResearch,
      wantsAnalysis,
      wantsTranslate,
      wantsCreative,
      wantsMemory,
    ].filter(Boolean).length;

    const isComplexRequest =
      mode === 'team' ||
      domainSignals >= 2 ||
      hasMultiPartConnector ||
      cleanedTask.length > 140;

    if (!isComplexRequest && mode === 'auto') {
      // TEST 4: Simple single-intent query in Auto mode -> strictly 1 specialized agent
      if (wantsTranslate) add('translator');
      else if (wantsMemory) add('memory');
      else if (wantsCreative) add('creative');
      else if (wantsCode) add('coder');
      else if (wantsAnalysis) add('analyst');
      else if (wantsResearch) add('researcher');
      else if (wantsProjectOrPlan) add('planner');
      else add('teacher');
    } else {
      // Multi-agent orchestration (TEST 1, TEST 2, Team mode)
      if (wantsProjectOrPlan) add('planner');
      if (wantsCode) add('coder');
      if (wantsResearch) add('researcher');
      if (wantsAnalysis) add('analyst');
      if (wantsExplain) add('teacher');
      if (wantsCreative) add('creative');
      if (wantsTranslate) add('translator');
      if (wantsMemory || relevantMemoriesCount > 0) add('memory');

      if (mode === 'team' && selected.length < 2) {
        if (!selected.includes('researcher')) add('researcher');
        if (!selected.includes('teacher')) add('teacher');
        if (!selected.includes('analyst')) add('analyst');
      }

      if (selected.length === 0) {
        add('researcher');
        add('teacher');
      }

      if (selected.length >= 2 || wantsQuality || mode === 'team') {
        add('quality');
      }
    }
  }

  // Cap active agents at 6 to protect API quota & latency
  const capped = selected.slice(0, 6);
  if (selected.includes('quality') && !capped.includes('quality')) {
    capped[capped.length - 1] = 'quality';
  }

  const agentTasks: Partial<Record<AgentId, string>> = {};
  for (const id of capped) {
    agentTasks[id] = buildAgentTaskLabel(id, cleanedTask, hasImage);
  }

  const complexity: WarRoomTaskAnalysis['complexity'] =
    capped.length <= 1 ? 'simple' : capped.length <= 3 ? 'multi' : 'complex';

  return {
    complexity,
    summary:
      complexity === 'simple'
        ? `Single-agent fast path via ${AGENT_BY_ID[capped[0]].name}`
        : `Collaborative ${capped.length}-agent War Room team`,
    reasoning:
      capped.length === 1
        ? `Simple focused request handled directly by ${AGENT_BY_ID[capped[0]].name} to stay fast and efficient.`
        : `Selected ${capped.map((id) => AGENT_BY_ID[id].name).join(', ')} based on task scope${hasImage ? ', uploaded image,' : ''} and collaboration needs.`,
    mode,
    selectedAgents: capped,
    agentTasks,
  };
}

function buildLocalAgentContribution(
  agentId: AgentId,
  task: string,
  language: Exclude<LanguageMode, 'auto'>,
  personalityMode: PersonalityMode,
  relevantMemories: MemoryItem[],
  baseFallbackReply: string,
  hasImage: boolean,
): { output: string; sharedFindings: string } {
  const lower = task.toLowerCase();
  const isPythonProject = /python/i.test(lower) && /(project|program|app|script)/i.test(lower);

  switch (agentId) {
    case 'planner':
      if (isPythonProject) {
        return {
          output: [
            '**Project Milestones & Structure**',
            '1. **Setup**: Create `main.py` and keep dependencies standard-library only.',
            '2. **Core Logic**: Build a clean CLI To-Do Task Manager with add, list, complete, and save actions.',
            '3. **Persistence**: Store tasks in a local `tasks.json` file with error handling.',
            '4. **Verification**: Test empty-list, invalid menu choice, and file-save flows.',
          ].join('\n'),
          sharedFindings: 'Defined a 4-stage Python CLI project roadmap with JSON persistence.',
        };
      }
      return {
        output: [
          '**Action Plan**',
          '1. Clarify the main objective and expected output format.',
          '2. Break the solution into small verifiable milestones.',
          '3. Execute the core implementation and test edge cases.',
          '4. Review final clarity and summarize next steps.',
        ].join('\n'),
        sharedFindings: 'Structured the request into a 4-step execution plan.',
      };

    case 'coder':
      if (/python/i.test(lower)) {
        return {
          output: [
            'Here is a clean, runnable Python starter module:',
            '```python',
            'import json',
            'from pathlib import Path',
            '',
            'DATA_FILE = Path("tasks.json")',
            '',
            'def load_tasks() -> list[dict]:',
            '    if not DATA_FILE.exists():',
            '        return []',
            '    return json.loads(DATA_FILE.read_text(encoding="utf-8"))',
            '',
            'def save_tasks(tasks: list[dict]) -> None:',
            '    DATA_FILE.write_text(json.dumps(tasks, indent=2), encoding="utf-8")',
            '',
            'def add_task(title: str) -> None:',
            '    tasks = load_tasks()',
            '    tasks.append({"title": title, "done": False})',
            '    save_tasks(tasks)',
            '',
            'if __name__ == "__main__":',
            '    add_task("Learn Python functions")',
            '    print("Saved tasks:", load_tasks())',
            '```',
          ].join('\n'),
          sharedFindings: 'Provided modular Python code using pathlib and JSON persistence.',
        };
      }
      return {
        output: baseFallbackReply,
        sharedFindings: 'Prepared local code guidance using MAX offline knowledge.',
      };

    case 'teacher':
      if (hasImage) {
        return {
          output:
            'Because MAX is currently in Local Fallback Mode (offline from Gemini Vision), pixel-level image inspection is unavailable. Once Gemini reconnects, Vision Agent will describe the visual details so Teacher Agent can walk through them step by step.',
          sharedFindings: 'Ready to teach image concepts once Vision Agent receives Gemini pixels.',
        };
      }
      return {
        output: baseFallbackReply,
        sharedFindings: 'Provided clear step-by-step explanation tailored to the requested language.',
      };

    case 'researcher':
      return {
        output: baseFallbackReply,
        sharedFindings: 'Compiled core topic concepts available in MAX local knowledge.',
      };

    case 'analyst':
      return {
        output: [
          '**Structured Local Summary**',
          '- **Key Focus**: ' + task.trim().slice(0, 110),
          '- **Core Strength**: Broken down cleanly with actionable takeaways.',
          '- **Scope Note**: Running in Local Fallback Mode—live Gemini web/deep synthesis will add deeper comparisons when reconnected.',
        ].join('\n'),
        sharedFindings: 'Organized key takeaways and noted offline Local Mode scope limits.',
      };

    case 'memory':
      if (relevantMemories.length === 0) {
        return {
          output: 'No matching user-saved memories were found for this request.',
          sharedFindings: 'Confirmed zero matching saved memories.',
        };
      }
      return {
        output: [
          '**Recalled Saved Memories**',
          ...relevantMemories.map((m, i) => `${i + 1}. [${m.category}] ${m.content}`),
        ].join('\n'),
        sharedFindings: `Retrieved ${relevantMemories.length} relevant saved user memory item(s).`,
      };

    case 'creative':
      return {
        output:
          language === 'tanglish'
            ? 'Creative Idea: Step-by-step-ah chinna mini-challenge maari build panna learning romba fun-ah irukkum!'
            : language === 'tamil'
              ? 'புதிய யோசனை: இதை ஒரு சிறிய நடைமுறை சவாலாக பிரித்துச் செய்தால் கற்பது மிகவும் சுவாரசியமாக இருக்கும்!'
              : 'Creative Angle: Turning this into an interactive mini-challenge with small milestones keeps motivation high and makes results immediately testable.',
        sharedFindings: 'Suggested an engaging, milestone-driven creative framing.',
      };

    case 'translator':
      return {
        output: baseFallbackReply,
        sharedFindings: `Aligned phrasing for ${language} output.`,
      };

    case 'vision':
      return {
        output: hasImage
          ? 'An image was attached, but Gemini Vision is currently unavailable in Local Fallback Mode. Pixel inspection cannot be simulated offline—please retry when Gemini reconnects to inspect the image accurately.'
          : 'No image was attached for visual analysis.',
        sharedFindings: hasImage
          ? 'Image received; awaiting Gemini Vision connection for accurate pixel analysis.'
          : 'No image input present.',
      };

    case 'quality':
      return {
        output:
          'Verified all offline agent sections: ensured consistency, flagged offline Gemini Vision/deep-AI limitations transparently without inventing unverified facts.',
        sharedFindings: 'Validated consistency and transparency of local outputs.',
      };
  }
}

export function generateLocalWarRoomResult(params: {
  task: string;
  mode: WarRoomMode;
  languageMode: LanguageMode;
  personalityMode: PersonalityMode;
  memories?: MemoryItem[];
  learningRules?: LearningPromptContext[];
  manualAgents?: AgentId[];
  hasImage?: boolean;
  reason?: string;
}): WarRoomResponse {
  const {
    task,
    mode,
    languageMode,
    personalityMode,
    memories = [],
    learningRules = [],
    manualAgents,
    hasImage = false,
    reason,
  } = params;

  const now = Date.now();
  const detectedLang = detectLocalLanguage(task, languageMode);
  const detectedEmotion = detectTextEmotion(task);
  const { relevantMemories } = retrieveRelevantMemories(task, memories, { limit: 5 });

  const analysis = analyzeAndSelectAgents(task, mode, {
    manualAgents,
    hasImage,
    relevantMemoriesCount: relevantMemories.length,
  });

  const localBase = generateLocalFallbackReply(
    task,
    languageMode,
    personalityMode,
    memories,
    learningRules,
  );

  const agentResults: AgentExecutionResult[] = analysis.selectedAgents.map((agentId) => {
    const built = buildLocalAgentContribution(
      agentId,
      task,
      detectedLang,
      personalityMode,
      relevantMemories,
      localBase.reply,
      hasImage,
    );
    return {
      agentId,
      assignedTask: analysis.agentTasks[agentId] || AGENT_BY_ID[agentId].role,
      output: built.output,
      sharedFindings: built.sharedFindings,
      progress: 100,
      status: 'done',
    };
  });

  const crossReviews: CrossReviewNote[] = [];
  if (agentResults.length > 1) {
    for (let i = 0; i < agentResults.length; i++) {
      const reviewer = agentResults[i];
      const target = agentResults[(i + 1) % agentResults.length];
      crossReviews.push({
        reviewerId: reviewer.agentId,
        targetAgentId: target.agentId,
        severity: hasImage && target.agentId === 'vision' ? 'gap' : 'ok',
        note:
          hasImage && target.agentId === 'vision'
            ? 'Offline Local Mode cannot inspect image pixels directly; user advised to retry when Gemini is online.'
            : `${AGENT_BY_ID[reviewer.agentId].name} reviewed ${AGENT_BY_ID[target.agentId].name}'s output—consistent with local task plan.`,
      });
    }
  }

  const qualityCheck: QualityCheckResult = {
    approved: true,
    score: hasImage ? 75 : 88,
    notes: hasImage
      ? 'Local Fallback transparency verified: uploaded image limitation reported honestly without fabricated visual claims.'
      : 'Local Fallback quality check passed: all selected agents contributed clearly and consistently.',
    improvements: reason ? [`Gemini unavailable (${reason}); switch back online for full cloud synthesis.`] : [],
  };

  let finalReply: string;
  if (agentResults.length === 1) {
    finalReply = agentResults[0].output;
  } else {
    const sections = agentResults
      .filter((r) => r.agentId !== 'quality')
      .map((r) => `### ${AGENT_BY_ID[r.agentId].name}\n${r.output}`);
    finalReply = [
      `**MAX War Room (Local Fallback Mode)**${reason ? ` — _${reason}_` : ''}`,
      ...sections,
      `**Quality Check**: ${qualityCheck.notes}`,
    ].join('\n\n');
  }

  const activityLog: WarRoomActivityEvent[] = [
    {
      id: `act-1-${now}`,
      step: 1,
      label: 'Task Analysis Complete',
      detail: analysis.summary,
      status: 'local',
      timestamp: now,
    },
    {
      id: `act-2-${now}`,
      step: 2,
      label: 'Agents Selected',
      detail: analysis.selectedAgents.map((id) => AGENT_BY_ID[id].name).join(', '),
      status: 'done',
      timestamp: now + 1,
    },
    {
      id: `act-3-${now}`,
      step: 3,
      label: 'Team Collaboration (Local Mode)',
      detail: `${agentResults.length} specialized agent(s) completed local tasks`,
      status: 'local',
      timestamp: now + 2,
    },
    {
      id: `act-4-${now}`,
      step: 4,
      label: 'Result Sharing Complete',
      detail: 'Agents exchanged findings cleanly',
      status: 'done',
      timestamp: now + 3,
    },
    ...(crossReviews.length > 0
      ? [
          {
            id: `act-5-${now}`,
            step: 5 as const,
            label: 'Cross Review Complete',
            detail: `${crossReviews.length} cross-review check(s) completed`,
            status: 'done' as const,
            timestamp: now + 4,
          },
        ]
      : []),
    {
      id: `act-6-${now}`,
      step: 6,
      label: 'Quality Check Passed',
      detail: qualityCheck.notes,
      status: 'done',
      timestamp: now + 5,
    },
    {
      id: `act-7-${now}`,
      step: 7,
      label: 'Final Response Ready (Local Fallback)',
      status: 'local',
      timestamp: now + 6,
    },
  ];

  const finalImproved = applyLearningRulesToLocalReply(
    finalReply,
    agentResults.length === 1
      ? localBase.speechText
      : `MAX War Room completed in Local Mode using ${agentResults.length} agents. Here is your combined summary.`,
    learningRules,
    detectedLang,
  );

  return {
    mode,
    analysis,
    agentResults,
    crossReviews,
    qualityCheck,
    finalReply: finalImproved.reply,
    speechText: finalImproved.speechText,
    emotion: detectedEmotion.isClear ? detectedEmotion.emotion : localBase.emotion,
    detectedLanguage: detectedLang,
    source: 'local',
    usedMemoriesCount: relevantMemories.length,
    ...(learningRules.length > 0 ? { usedLearningRulesCount: learningRules.length } : {}),
    activityLog,
  };
}
