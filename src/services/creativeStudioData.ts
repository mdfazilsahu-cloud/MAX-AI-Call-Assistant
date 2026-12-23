import type { CreativeDraft } from '../types/ultimateHub';

export const CREATIVE_DRAFTS_STORAGE_KEY = 'max_creative_drafts_v1';

export interface PosterTheme {
  id: string;
  label: string;
  bgStart: string;
  bgEnd: string;
  accent: string;
  text: string;
  subtext: string;
}

export const POSTER_THEMES: PosterTheme[] = [
  {
    id: 'cosmos',
    label: 'Deep Cosmos',
    bgStart: '#070B1A',
    bgEnd: '#312E81',
    accent: '#38BDF8',
    text: '#FFFFFF',
    subtext: '#CBD5E1',
  },
  {
    id: 'aurora',
    label: 'Neon Aurora',
    bgStart: '#06202B',
    bgEnd: '#1E1B4B',
    accent: '#34D399',
    text: '#FFFFFF',
    subtext: '#A7F3D0',
  },
  {
    id: 'sunset',
    label: 'Solar Burst',
    bgStart: '#1E1030',
    bgEnd: '#7C2D12',
    accent: '#FBBF24',
    text: '#FFFFFF',
    subtext: '#FDE68A',
  },
  {
    id: 'royal',
    label: 'Violet Lab',
    bgStart: '#110B29',
    bgEnd: '#4C1D95',
    accent: '#F472B6',
    text: '#FFFFFF',
    subtext: '#E9D5FF',
  },
];

export function generateLocalStory(topic: string, genre: string): { title: string; content: string } {
  const cleanTopic = topic.trim() || 'a glowing robot discovering music';
  const templates: Record<string, { title: string; body: string }> = {
    'Sci-Fi': {
      title: `Signal Beyond: ${cleanTopic}`,
      body: `In orbit above the cobalt clouds of Kepler-9, an explorer picked up a faint pulse linked to ${cleanTopic}.\n\nEvery monitor flickered in rhythm as the crew decoded the message: it wasn’t a warning — it was an invitation to build something extraordinary.\n\nWith thrusters humming and a trusty AI co-pilot plotting the arc, they stepped into the starlit unknown and changed the future forever.`,
    },
    Adventure: {
      title: `The Trail to ${cleanTopic}`,
      body: `At dawn, the compass needle refused to point north — it pointed straight toward ${cleanTopic}.\n\nCrossing mist-wrapped ridges and hidden canyon bridges, the traveler solved three ancient riddles etched in glowing stone.\n\nWhen the final door opened, the true treasure wasn’t gold at all, but the courage forged along every mile of the journey.`,
    },
    Comedy: {
      title: `The Great ${cleanTopic} Mix-Up`,
      body: `Nobody expected a calm Tuesday morning to turn into chaos over ${cleanTopic}, yet here we were — holding a blinking spatula and explaining ourselves to a very confused cat.\n\nAttempt one launched confetti into the ceiling fan. Attempt two impressed the entire neighborhood.\n\nBy sunset, everyone agreed: it was the funniest accidental victory of the year.`,
    },
    Inspirational: {
      title: `Small Steps Toward ${cleanTopic}`,
      body: `Every big dream begins quietly — a single sketch, a curious question, a first try at ${cleanTopic}.\n\nOn the days progress felt slow, persistence stayed loud. Little by little, experiments turned into breakthroughs.\n\nRemember: you don’t have to see the whole staircase to take the first confident step forward.`,
    },
  };
  const chosen = templates[genre] || templates['Sci-Fi'];
  return { title: chosen.title, content: chosen.body };
}

export function generateLocalIdeas(topic: string): { title: string; content: string } {
  const clean = topic.trim() || 'Smart Student App';
  const lines = [
    `1. Interactive Starter: Turn "${clean}" into a 5-minute daily challenge with streak rewards.`,
    `2. Visual Explainer: Create an animated step-by-step guide so beginners grasp "${clean}" instantly.`,
    `3. Community Showcase: Let people share remixes and vote on creative approaches to "${clean}".`,
    `4. Voice Companion Flow: Add hands-free voice tips and quick Q&A while using "${clean}".`,
    `5. Mini Portfolio Project: Ship a focused v1 of "${clean}" with exportable results and offline save.`,
  ];
  return { title: `5 Ideas for ${clean}`, content: lines.join('\n') };
}

export function generateLocalPresentation(topic: string, slideCount = 5): { title: string; content: string } {
  const clean = topic.trim() || 'Future of AI Companions';
  const slides = [
    `Slide 1 — Title: ${clean}\n• Subtitle: Practical insights, real-world impact, and what comes next\n• Speaker note: Open with a quick relatable question for the audience.`,
    `Slide 2 — Why It Matters\n• Clear problem statement behind ${clean}\n• Who benefits most today\n• One memorable stat or everyday example`,
    `Slide 3 — How It Works\n• Step 1: Core inputs and foundations\n• Step 2: Smart workflow or key mechanism\n• Step 3: Measurable outcome users can see`,
    `Slide 4 — Real-World Applications\n• Education & personal productivity\n• Creative design & engineering speed\n• Accessibility across mobile and desktop`,
    `Slide 5 — Key Takeaways & Next Steps\n• Start small with one focused experiment\n• Measure feedback and keep iterating\n• Invite questions and discussion`,
  ].slice(0, Math.max(3, Math.min(5, slideCount)));

  return { title: `${clean} — Slide Deck`, content: slides.join('\n\n') };
}

export function loadCreativeDrafts(): CreativeDraft[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(CREATIVE_DRAFTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCreativeDrafts(drafts: CreativeDraft[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(CREATIVE_DRAFTS_STORAGE_KEY, JSON.stringify(drafts.slice(0, 25)));
  } catch {
    // Ignore storage quota issues
  }
}
