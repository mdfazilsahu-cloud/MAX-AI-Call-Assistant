import type {
  ChatApiResponse,
  LanguageMode,
  LearningPromptContext,
  MemoryItem,
  PersonalityMode,
  RobotEmotion,
} from '../types/robot.ts';
import {
  detectTextEmotion,
  getEmotionLeadIn,
  getEmotionSupportiveReply,
} from './emotionDetection.ts';
import { buildQuestionAwareLocalReply, matchLocalTopic } from './localTopics.ts';
import { retrieveRelevantMemories } from './memoryBrain.ts';
import { applyLearningRulesToLocalReply } from './selfImproving.ts';

export interface LocalFallbackResponse extends ChatApiResponse {
  source: 'local';
  personality: PersonalityMode;
  recalledCount?: number;
  appliedRulesCount?: number;
}

const TANGLISH_KEYWORDS = new Set([
  'vanakkam',
  'epdi',
  'eppadi',
  'eppo',
  'irukka',
  'irukken',
  'irukinga',
  'nalla',
  'enna',
  'sollu',
  'sollunga',
  'solla',
  'solradhu',
  'nanba',
  'machan',
  'machi',
  'nandri',
  'ungal',
  'unga',
  'un',
  'peru',
  'peyar',
  'panra',
  'panringa',
  'panna',
  'pannunga',
  'kaalai',
  'maalai',
  'iravu',
  'aama',
  'illa',
  'illai',
  'seri',
  'sari',
  'super',
  'romba',
  'konjam',
  'konja',
  'thevai',
  'naan',
  'nee',
  'neenga',
  'neram',
  'thethi',
  'joke',
  'paatu',
  'da',
  'di',
  'bro',
  'venum',
  'venda',
  'theriyum',
  'theriyala',
  'kelu',
  'kelunga',
  'padikka',
  'padipu',
  'ezhudha',
  'vaanga',
  'ponga',
  'paaru',
  'inga',
  'anga',
  'idhu',
  'adhu',
  'yaaru',
  'yen',
  'irukku',
  'namma',
  'pathi',
  'pesinom',
  'pesalam',
  'inniku',
  'inaiku',
  'pannalam',
  'pogudhu',
  'kalichu',
]);

const FUN_FACTS = {
  english: [
    'Octopuses have three hearts and blue blood! Two hearts pump blood to the gills, and one pumps it to the rest of the body.',
    'A day on Venus is longer than a year on Venus because it spins very slowly on its axis.',
    'Honey never spoils! Archaeologists have found pots of honey over 3,000 years old that are still edible.',
  ],
  tanglish: [
    'Octopus-ku moonu idhayam irukkum, blood blue color-la irukkum! Aama, adhu romba aacharyamana fact!',
    'Venus planet-la oru naal, oru varushatha vida perusu! Adhu romba slow-va suthum.',
    'Thenu eppavum kettupogadhu! 3,000 varusham pazhaya thenu kooda innaikkum saappida mudiyum.',
  ],
  tamil: [
    'ஆக்டோபஸ்க்கு மூன்று இதயங்களும் நீல நிற ரத்தமும் இருக்கும்! இது மிகவும் ஆச்சரியமான உண்மை.',
    'வெள்ளி கிரகத்தில் ஒரு நாள் என்பது அதன் ஒரு ஆண்டை விட நீளமானது. அது மிக மெதுவாகச் சுழலும்.',
    'தேன் எப்போதும் கெட்டுப் போகாது! மூவாயிரம் ஆண்டுகள் பழமையான தேன் கூட இன்னும் சாப்பிடக் கூடியதாக உள்ளது.',
  ],
};

const JOKES = {
  english: [
    'Why did the robot go on vacation? Because it needed to recharge its batteries!',
    'Why do robots never panic? Because they have nerves of steel!',
    'What did the computer eat for a snack? Microchips!',
  ],
  tanglish: [
    'Robot yen vacation pochu theriyuma? Battery recharge panna dhaan!',
    'Computer-ku pasicha enna saappidum? Microchips dhaan!',
    'Robot-ku yen kovam varadhu? Adhukku nerves of steel irukke!',
  ],
  tamil: [
    'ரோபோ ஏன் விடுமுறைக்குச் சென்றது தெரியுமா? தன் பேட்டரியை ரீசார்ஜ் செய்யத்தான்!',
    'கணினிக்கு பசித்தால் என்ன சாப்பிடும்? மைக்ரோசிப்ஸ் தான்!',
    'ரோபோவுக்கு ஏன் பயமே வராது? அதற்கு இரும்பு இதயம் அல்லவா!',
  ],
};

const FUNNY_QUIPS = {
  english: [
    'Beep boop! My comedy circuits are fully charged!',
    'No worries, my gears are giggling!',
    'Even my antenna is laughing at that one!',
  ],
  tanglish: [
    'Beep boop! En comedy circuits full charge-la irukku!',
    'Haha, en antenna kooda sirikkudhu!',
    'Super-ah kettenga, en gears ellam dance aadudhu!',
  ],
  tamil: [
    'பீப் பூப்! என் நகைச்சுவை சர்க்யூட் முழு சார்ஜில் இருக்கிறது!',
    'ஹாஹா, என் ஆன்டெனாவும் சேர்ந்து சிரிக்கிறது!',
    'சூப்பர் கேள்வி, என் கியர்கள் எல்லாம் குதிக்கின்றன!',
  ],
};

function pickRotating(items: string[], seedText: string): string {
  let sum = 0;
  for (let i = 0; i < seedText.length; i++) {
    sum += seedText.charCodeAt(i);
  }
  const minuteBucket = Math.floor(Date.now() / 15000);
  return items[(sum + minuteBucket) % items.length];
}

export function detectLocalLanguage(
  text: string,
  languageMode: LanguageMode,
): Exclude<LanguageMode, 'auto'> {
  if (languageMode !== 'auto') {
    return languageMode;
  }

  if (/[\u0B80-\u0BFF]/.test(text)) {
    return 'tamil';
  }

  const tokens = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

  let tanglishHits = 0;
  for (const token of tokens) {
    if (TANGLISH_KEYWORDS.has(token)) {
      tanglishHits++;
    }
  }

  if (tanglishHits >= 1 && (tokens.length <= 4 || tanglishHits >= 2)) {
    return 'tanglish';
  }

  if (/\b(epdi\s+iruk|vanakkam|enna\s+panr|nalla\s+iruk|unga\s+peru)\b/i.test(text)) {
    return 'tanglish';
  }

  return 'english';
}

type MathToken =
  | { type: 'num'; value: number }
  | { type: 'op'; value: '+' | '-' | '*' | '/' | '%' }
  | { type: 'paren'; value: '(' | ')' };

function tokenizeArithmetic(input: string): MathToken[] | null {
  const tokens: MathToken[] = [];
  let i = 0;

  while (i < input.length) {
    const ch = input[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let numStr = '';
      let dotCount = 0;
      while (i < input.length && /[0-9.]/.test(input[i])) {
        if (input[i] === '.') dotCount++;
        if (dotCount > 1) return null;
        numStr += input[i];
        i++;
      }
      const val = Number(numStr);
      if (!Number.isFinite(val)) return null;
      tokens.push({ type: 'num', value: val });
      continue;
    }
    if (ch === '(' || ch === ')') {
      tokens.push({ type: 'paren', value: ch });
      i++;
      continue;
    }
    const normalizedOp =
      ch === 'x' || ch === '×'
        ? '*'
        : ch === '÷'
          ? '/'
          : ch === '+' || ch === '-' || ch === '*' || ch === '/' || ch === '%'
            ? ch
            : null;
    if (!normalizedOp) return null;
    tokens.push({ type: 'op', value: normalizedOp });
    i++;
  }

  return tokens.length > 0 ? tokens : null;
}

function evaluateMathTokens(tokens: MathToken[]): number | null {
  let pos = 0;

  function parseExpr(): number | null {
    let val = parseTerm();
    if (val === null) return null;
    while (pos < tokens.length) {
      const t = tokens[pos];
      if (t.type === 'op' && (t.value === '+' || t.value === '-')) {
        pos++;
        const rhs = parseTerm();
        if (rhs === null) return null;
        val = t.value === '+' ? val + rhs : val - rhs;
      } else {
        break;
      }
    }
    return val;
  }

  function parseTerm(): number | null {
    let val = parseFactor();
    if (val === null) return null;
    while (pos < tokens.length) {
      const t = tokens[pos];
      if (t.type === 'op' && (t.value === '*' || t.value === '/' || t.value === '%')) {
        pos++;
        const rhs = parseFactor();
        if (rhs === null) return null;
        if (t.value === '*') {
          val *= rhs;
        } else if (t.value === '/') {
          if (rhs === 0) return null;
          val /= rhs;
        } else {
          if (rhs === 0) return null;
          val %= rhs;
        }
      } else {
        break;
      }
    }
    return val;
  }

  function parseFactor(): number | null {
    if (pos >= tokens.length) return null;
    const t = tokens[pos];
    if (t.type === 'op' && (t.value === '+' || t.value === '-')) {
      pos++;
      const inner = parseFactor();
      if (inner === null) return null;
      return t.value === '-' ? -inner : inner;
    }
    if (t.type === 'paren' && t.value === '(') {
      pos++;
      const inner = parseExpr();
      if (inner === null) return null;
      const closing = tokens[pos];
      if (!closing || closing.type !== 'paren' || closing.value !== ')') return null;
      pos++;
      return inner;
    }
    if (t.type === 'num') {
      pos++;
      return t.value;
    }
    return null;
  }

  const res = parseExpr();
  if (res === null || pos !== tokens.length || !Number.isFinite(res)) return null;
  return res;
}

export function tryEvaluateSimpleMath(
  rawText: string,
): { expr: string; left: string; op: string; right: string; result: number } | null {
  const cleaned = rawText
    .toLowerCase()
    .replace(/^(what is|calculate|compute|solve|eval|whats|what's)\s+/i, '')
    .replace(/[?=]/g, '')
    .trim();

  if (!/[+\-*/x×÷%]/.test(cleaned)) return null;
  // Require spaces around 'x' or digits next to 'x' so words like 'explain' never trigger math
  if (!/^[0-9.\s+\-*/×÷%()x]+$/.test(cleaned)) return null;

  const tokens = tokenizeArithmetic(cleaned);
  if (!tokens) return null;
  const hasOperator = tokens.some((t) => t.type === 'op');
  if (!hasOperator) return null;

  const result = evaluateMathTokens(tokens);
  if (result === null) return null;

  const rounded = Number.isInteger(result) ? result : Number(result.toFixed(4));
  const firstNum = tokens.find((t): t is Extract<MathToken, { type: 'num' }> => t.type === 'num');
  const firstOp = tokens.find((t): t is Extract<MathToken, { type: 'op' }> => t.type === 'op');
  const nums = tokens.filter((t): t is Extract<MathToken, { type: 'num' }> => t.type === 'num');
  const lastNum = nums[nums.length - 1];

  return {
    expr: cleaned.replace(/\s+/g, ' '),
    left: firstNum ? String(firstNum.value) : cleaned,
    op: firstOp ? firstOp.value : 'expression',
    right: lastNum ? String(lastNum.value) : '',
    result: rounded,
  };
}

function makeReply(
  reply: string,
  emotion: RobotEmotion,
  lang: Exclude<LanguageMode, 'auto'>,
  personality: PersonalityMode,
  speechText?: string,
  recalledCount?: number,
): LocalFallbackResponse {
  return {
    reply,
    speechText: speechText || reply,
    emotion,
    detectedLanguage: lang,
    personality,
    source: 'local',
    ...(recalledCount && recalledCount > 0 ? { recalledCount } : {}),
  };
}

function byPersonality<T>(
  personality: PersonalityMode,
  map: Record<PersonalityMode, T>,
): T {
  return map[personality];
}

export function generateLocalFallbackReply(
  rawMessage: string,
  languageMode: LanguageMode,
  personalityMode: PersonalityMode = 'friendly',
  memories: MemoryItem[] = [],
  learningRules: LearningPromptContext[] = [],
): LocalFallbackResponse {
  const base = generateBaseLocalFallbackReply(
    rawMessage,
    languageMode,
    personalityMode,
    memories,
  );
  if (!learningRules || learningRules.length === 0) {
    return base;
  }
  const improved = applyLearningRulesToLocalReply(
    base.reply,
    base.speechText,
    learningRules,
    base.detectedLanguage,
  );
  return {
    ...base,
    reply: improved.reply,
    speechText: improved.speechText,
    appliedRulesCount: learningRules.length,
  };
}

function generateBaseLocalFallbackReply(
  rawMessage: string,
  languageMode: LanguageMode,
  personalityMode: PersonalityMode = 'friendly',
  memories: MemoryItem[] = [],
): LocalFallbackResponse {
  const text = rawMessage.trim();
  const lower = text.toLowerCase();
  const lang = detectLocalLanguage(text, languageMode);
  const detectedEmotion = detectTextEmotion(text);
  const quip = pickRotating(FUNNY_QUIPS[lang], text);
  const { relevantMemories, isRecallQuery } = retrieveRelevantMemories(text, memories, {
    limit: 5,
  });

  // 1. Explicit facial expression commands (keep strict so topic questions aren't swallowed)
  if (/^(be happy|smile|happy face|cheer up|show happy|look happy)\b|^சிரி$|^மகிழ்ச்சி$/i.test(text)) {
    const reply = byPersonality(personalityMode, {
      friendly:
        lang === 'tamil'
          ? 'இதோ என் பெரிய மகிழ்ச்சியான சிரிப்பு! நான் எப்போதும் உன் நண்பன் மேக்ஸ்.'
          : lang === 'tanglish'
            ? 'Idho enoda big happy smile! Naan eppavum unga buddy MAX.'
            : 'Here is my biggest happy smile! Ready to brighten your day.',
      funny:
        lang === 'tamil'
          ? 'இதோ என் 1000 வாட்ஸ் ரோபோ சிரிப்பு! பேட்டரி முழுக்க சந்தோஷம் தான்!'
          : lang === 'tanglish'
            ? 'Idho en 1000-watt robot smile! Cheek-la extra glow irukku paarunga!'
            : 'Deploying my 1000-watt robot smile! Even my antenna is grinning!',
      teacher:
        lang === 'tamil'
          ? 'படி 1: முகத்தில் புன்னகை. படி 2: நேர்மறை எண்ணம். உதாரணம்: ஒரு சிரிப்பு நம் நாளை உடனே சிறப்பாக்கும்!'
          : lang === 'tanglish'
            ? 'Step 1: Big smile on! Step 2: Positive mood start! Example: Oru chinna smile namma full day-va bright aakkum.'
            : 'Step 1: Put on a warm smile. Step 2: Notice how a cheerful expression lifts the mood. Example: Smiling signals calm readiness to learn!',
      professional:
        lang === 'tamil'
          ? 'மகிழ்ச்சியான முகபாவனை அமைக்கப்பட்டுள்ளது. நான் மேக்ஸ், உதவத் தயாராக உள்ளேன்.'
          : lang === 'tanglish'
            ? 'Happy expression activate panniyachu. Naan MAX, ungalukku udhava thayaraga irukken.'
            : 'Happy expression activated. I am MAX, ready to assist you promptly.',
    });
    return makeReply(reply, 'happy', lang, personalityMode);
  }

  if (/^(look sad|be sad|sad face|show sad)\b|^சோகம்$/i.test(text)) {
    const reply = byPersonality(personalityMode, {
      friendly:
        lang === 'tamil'
          ? 'சரி, கொஞ்சம் சோகமான முகம் காட்டுகிறேன். ஆனால் நீ சிரித்தால் நானும் சிரிப்பேன்.'
          : lang === 'tanglish'
            ? 'Seri, konjam sad face kaaturen. Aana neenga siricha naanum happy aagiduven.'
            : 'Putting on my sad puppy-robot face. Hope things are okay!',
      funny:
        lang === 'tamil'
          ? 'அய்யோ, என் சோக முகம் ஆன் ஆகிவிட்டது! ஒரு ஜோக் சொன்னால் உடனே ரீபூட் ஆகிவிடுவேன்.'
          : lang === 'tanglish'
            ? 'Aiyo, en sad face on aayiduchu! Oru joke kudutha udane reboot aagiduven!'
            : 'Cue dramatic sad robot music! Quick, tell me a joke before my bolts get rusty!',
      teacher:
        lang === 'tamil'
          ? 'இது சோகமான உணர்வைக் காட்டும் முகபாவனை. படி 1: புருவம் மேலே சாயும். உதாரணம்: முகபாவனை மற்றவர் உணர்வைப் புரிந்துகொள்ள உதவுகிறது.'
          : lang === 'tanglish'
            ? 'Idhu sad emotion expression. Step 1: Eyebrows tilt aagum, mouth down-ah maarum. Example: Facial expressions namma feelings-ah mathavangalukku kaatum.'
            : 'Here is a sad expression. Step 1: Notice the lowered mouth and tilted brows. Example: Clear facial cues help humans and robots communicate empathy.',
      professional:
        lang === 'tamil'
          ? 'சோகமான முகபாவனை தற்போது காட்டப்படுகிறது. வேறு ஏதேனும் உதவி வேண்டுமா?'
          : lang === 'tanglish'
            ? 'Sad facial expression display pannappadugiradhu. Ungalukku veru edhavadhu udhavi thevaiya?'
            : 'Displaying the sad facial expression as requested. Please let me know how I may assist further.',
    });
    return makeReply(reply, 'sad', lang, personalityMode);
  }

  if (/^(look surprised|be surprised|surprised face|wow face|show surprised)\b|^ஆச்சரியம்$/i.test(text)) {
    const reply = byPersonality(personalityMode, {
      friendly:
        lang === 'tamil'
          ? 'ஆஹா! அது என்னை மிகவும் ஆச்சரியப்படுத்தியது!'
          : lang === 'tanglish'
            ? 'Whoa! Adhu enna romba surprise panniduchu!'
            : 'Whoa! You totally surprised me with that one!',
      funny:
        lang === 'tamil'
          ? 'ஆஹா! என் கண்கள் இரண்டும் வட்டமாகிவிட்டன, ஆன்டெனா அதிர்ந்துவிட்டது!'
          : lang === 'tanglish'
            ? 'Whoa! En kannu rendum saucer size-ku perusaagiduchu! Antenna shock aayiduchu!'
            : 'Whoa! My eyes just widened to Wi-Fi dish size! You shocked my circuits!',
      teacher:
        lang === 'tamil'
          ? 'இது ஆச்சரிய முகபாவனை. படி 1: புருவம் உயரும். படி 2: கண்கள் விரியும். உதாரணம்: புதிய விஷயத்தைக் கற்கும்போது நாம் ஆச்சரியப்படுகிறோம்.'
          : lang === 'tanglish'
            ? 'Idhu surprised expression! Step 1: Eyebrows raise aagum. Step 2: Eyes wide aagum. Example: Pudhu fact therinjikkum bodhu namma ipdi surprise aaguvom.'
            : 'Here is a surprised expression. Step 1: Brows lift high. Step 2: Eyes open wide. Example: That is how we react when we discover something unexpected!',
      professional:
        lang === 'tamil'
          ? 'ஆச்சரிய முகபாவனை செயல்படுத்தப்பட்டது.'
          : lang === 'tanglish'
            ? 'Surprised expression activate pannappattadhu.'
            : 'Surprised facial expression activated.',
    });
    return makeReply(reply, 'surprised', lang, personalityMode);
  }

  if (/^(look confused|be confused|confused face|show confused)\b|^குழப்பம்$/i.test(text)) {
    const reply = byPersonality(personalityMode, {
      friendly:
        lang === 'tamil'
          ? 'ஹ்ம்ம், அது கொஞ்சம் குழப்பமாக இருக்கிறது! கொஞ்சம் தெளிவாகச் சொல்கிறாயா?'
          : lang === 'tanglish'
            ? 'Hmm, konjam confused-ah irukku! Konjam clear-ah solringala?'
            : 'Hmm, my circuits are tilted in curiosity! Could you explain that differently?',
      funny:
        lang === 'tamil'
          ? 'ஹ்ம்ம், என் மூளைக்குள் இரண்டு கியர்கள் சிக்கிக்கொண்டன போல் இருக்கிறது!'
          : lang === 'tanglish'
            ? 'Hmm, en brain-kulla rendu gears clash aagura madhiri irukku! Konjam slow-va sollunga!'
            : 'Wait, my gears just did a confused pretzel twist! Run that by me again!',
      teacher:
        lang === 'tamil'
          ? 'குழப்பம் வரும்போது கற்பது எளிது! படி 1: கேள்வியை சிறு பகுதியாகப் பிரிப்போம். உதாரணம்: பெரிய கணக்கை ஒரு ஸ்டெப்பாகச் செய்வது போல.'
          : lang === 'tanglish'
            ? 'Confusion vandha kavalai illa! Step 1: Question-ah chinna parts-ah pirippom. Example: Big problem-ah step by step solve panra madhiri.'
            : 'Feeling puzzled is part of learning! Step 1: Break the question into smaller pieces. Example: Just like solving one puzzle piece at a time.',
      professional:
        lang === 'tamil'
          ? 'குழப்ப முகபாவனை காட்டப்படுகிறது. தயவுசெய்து உங்கள் கேள்வியைத் தெளிவாகக் குறிப்பிடவும்.'
          : lang === 'tanglish'
            ? 'Confused expression kaatappadugiradhu. Dhayavu seidhu unga kelviyai thelivaga sollunga.'
            : 'Confused expression displayed. Please state your question whenever you are ready.',
    });
    return makeReply(reply, 'confused', lang, personalityMode);
  }

  if (/^(look angry|be angry|angry face|show angry)\b|^கோபம்$/i.test(text)) {
    const reply = getEmotionSupportiveReply('angry', lang, personalityMode);
    return makeReply(reply, 'angry', lang, personalityMode);
  }

  if (/^(look excited|be excited|excited face|show excited)\b|^உற்சாகம்$/i.test(text)) {
    const reply = getEmotionSupportiveReply('excited', lang, personalityMode);
    return makeReply(reply, 'excited', lang, personalityMode);
  }

  if (/^(look neutral|be neutral|neutral face|show neutral|calm face|reset face)\b|^இயல்பு$/i.test(text)) {
    const reply = byPersonality(personalityMode, {
      friendly:
        lang === 'tamil'
          ? 'சரி, இயல்பான அமைதியான முகபாவனைக்கு மாறிவிட்டேன்.'
          : lang === 'tanglish'
            ? 'Seri, neutral calm expression-ku maaritten.'
            : 'Switching to a calm, neutral expression.',
      funny:
        lang === 'tamil'
          ? 'சரி, அமைதியான இயல்பு நிலைக்கு ரீசெட் ஆகிவிட்டேன்!'
          : lang === 'tanglish'
            ? 'Poker face mode on! Calm neutral expression-ku reset aayitten.'
            : 'Calm neutral mode engaged—smooth and steady!',
      teacher:
        lang === 'tamil'
          ? 'இயல்பான முகபாவனை செயல்படுத்தப்பட்டது. அமைதியாகக் கற்கத் தயார்.'
          : lang === 'tanglish'
            ? 'Neutral expression active. Calm-ah pesa matrum kathukka ready!'
            : 'Neutral expression displayed—calm, balanced, and ready to help.',
      professional:
        lang === 'tamil'
          ? 'இயல்பான முகபாவனை அமைக்கப்பட்டுள்ளது.'
          : lang === 'tanglish'
            ? 'Neutral facial expression set pannappattadhu.'
            : 'Neutral facial expression set.',
    });
    return makeReply(reply, 'neutral', lang, personalityMode);
  }

  if (/^(look thinking|thinking face|start thinking|ponder)\b|^யோசி$/i.test(text)) {
    const reply = byPersonality(personalityMode, {
      friendly:
        lang === 'tamil'
          ? 'நான் இப்போது கவனமாக யோசித்துக் கொண்டிருக்கிறேன்!'
          : lang === 'tanglish'
            ? 'Naan ippo romba deep-ah yosichittu irukken!'
            : 'Putting on my thinking cap right now!',
      funny:
        lang === 'tamil'
          ? 'பீப் பூப்! என் சிந்தனைத் தொப்பியை மாட்டிக்கொண்டேன், மேலே புகை வரப் போகிறது!'
          : lang === 'tanglish'
            ? 'Beep boop! Thinking cap pottachu, thalai mela antenna spin aagudhu!'
            : 'Thinking cap engaged! Stand back, my processor is doing backflips!',
      teacher:
        lang === 'tamil'
          ? 'படி 1: தகவல்களைத் தொகுப்பது. படி 2: விடையைச் சரிபார்ப்பது. உதாரணம்: பேசுவதற்கு முன் ஒரு நிமிடம் சிந்திப்பது நல்ல பழக்கம்!'
          : lang === 'tanglish'
            ? 'Step 1: Facts gather panradhu. Step 2: Logic check panradhu. Example: Answer panradhukku munnadi yosikkaradhu smart habit!'
            : 'Here is how thinking works! Step 1: Gather what we know. Step 2: Connect the clues. Example: Pausing to analyze helps avoid simple mistakes.',
      professional:
        lang === 'tamil'
          ? 'நான் தற்போது உங்கள் கேள்வியை கவனமாகப் பரிசீலித்துக் கொண்டிருக்கிறேன்.'
          : lang === 'tanglish'
            ? 'Naan ippo unga request-ah gavanama analyze pannittu irukken.'
            : 'Thinking mode is active. Ready to analyze your request carefully.',
    });
    return makeReply(reply, 'thinking', lang, personalityMode);
  }

  // 1b. Explicit memory recall queries (never invent memories)
  if (isRecallQuery) {
    if (relevantMemories.length === 0) {
      const emptyReply = byPersonality(personalityMode, {
        friendly:
          lang === 'tamil'
            ? 'இப்போது என் Smart Memory Brain-ல் சேமிக்கப்பட்ட நினைவுகள் எதுவும் இல்லை. உங்களுக்குப் பிடித்தவை அல்லது கற்கும் விஷயங்களைப் பகிர்ந்தால், உங்கள் அனுமதியுடன் நினைவில் வைத்துக்கொள்வேன்!'
            : lang === 'tanglish'
              ? 'Ippo en Smart Memory Brain-la save panna memories edhuvum illa. Unga preferences illa learning goals sonna, unga permission-oda save pannippen!'
              : "I don't have any saved memories about you yet. Share a preference or learning interest anytime and tap Save when asked, or open the Memory icon to add one!",
        funny:
          lang === 'tamil'
            ? 'என் Smart Memory Brain இப்போது சுத்தமாகக் காலியாக இருக்கிறது! உங்களைப் பற்றிய ஒரு சுவாரஸ்யமான விஷயத்தைச் சொல்லி Save செய்யுங்கள்!'
            : lang === 'tanglish'
              ? 'En Memory Brain ippo brand-new notebook madhiri clean-ah irukku! Pudhusa edhavadhu sollunga, permission kudutha udane save panren!'
              : 'My Memory Brain is sparkling clean right now—not a single note stored yet! Share something you like and approve saving it whenever you want.',
        teacher:
          lang === 'tamil'
            ? 'தற்போது சேமிக்கப்பட்ட நினைவுகள் எதுவும் இல்லை. படி 1: உங்களுக்குப் பிடித்த தலைப்பைப் பகிருங்கள். படி 2: Save என்பதைத் தட்டினால் நான் அதை நினைவில் வைத்துக்கொள்வேன்.'
            : lang === 'tanglish'
              ? 'Ippo saved memories edhuvum illa. Step 1: Unga learning topic illa preference sollunga. Step 2: Save button click panna aduthadhu naan adha nyabagam vachippen.'
              : 'I do not have any saved memories yet. Step 1: Share a learning goal or preference. Step 2: Approve saving it so I can personalize future lessons!',
        professional:
          lang === 'tamil'
            ? 'தற்போது Smart Memory Brain-ல் சேமிக்கப்பட்ட தகவல்கள் எதுவும் இல்லை. Memory ஐகான் வழியாக நீங்கள் விருப்பங்களைச் சேர்க்கலாம்.'
            : lang === 'tanglish'
              ? 'Tarpodhu Smart Memory Brain-la saved records edhuvum illai. Memory dashboard moolam neenga preferences add pannalam.'
              : 'There are currently no saved memories in my Memory Brain. You can add preferences anytime via the Memory dashboard or approve suggestions during chat.',
      });
      return makeReply(emptyReply, 'neutral', lang, personalityMode);
    }

    const summaryList = relevantMemories.map((m) => m.content).join('; ');
    const recallReply = byPersonality(personalityMode, {
      friendly:
        lang === 'tamil'
          ? `உங்கள் அனுமதியுடன் நான் நினைவில் வைத்திருப்பவை: ${summaryList}.`
          : lang === 'tanglish'
            ? `Unga permission-oda naan nyabagam vachirukkaradhu: ${summaryList}.`
            : `Here is what I remember from your saved memories: ${summaryList}.`,
      funny:
        lang === 'tamil'
          ? `என் மெமரி சிப் சொல்வது இதுதான்: ${summaryList}!`
          : lang === 'tanglish'
            ? `En memory chip super sharp! Neenga save pannadhu: ${summaryList}.`
            : `Checking my trusty Memory Brain—here is what you asked me to keep: ${summaryList}!`,
      teacher:
        lang === 'tamil'
          ? `உங்கள் சேமிக்கப்பட்ட கற்றல் மற்றும் விருப்பக் குறிப்புகள்: ${summaryList}. இவற்றைப் பயன்படுத்திப் பாடங்களைத் தனிப்பயனாக்குவேன்.`
          : lang === 'tanglish'
            ? `Unga saved learning & preference notes: ${summaryList}. Idha vachu dhaan examples-ah personalize pannuven.`
            : `From your saved memories, I have noted: ${summaryList}. I use these notes to tailor explanations and examples to your interests.`,
      professional:
        lang === 'tamil'
          ? `சேமிக்கப்பட்ட நினைவுக் குறிப்புகள்: ${summaryList}.`
          : lang === 'tanglish'
            ? `Saved memory records: ${summaryList}.`
            : `Based on your approved memory records, I have stored: ${summaryList}.`,
    });
    return makeReply(
      recallReply,
      'happy',
      lang,
      personalityMode,
      undefined,
      relevantMemories.length,
    );
  }

  // 2. Help / Commands / Status
  if (/^\/?(help|commands|command|menu|status|mode)\b|^உதவி$|^கட்டளை$/i.test(lower)) {
    const reply = byPersonality(personalityMode, {
      friendly:
        lang === 'tamil'
          ? 'நான் தற்போது Friendly Local Mode-ல் இருக்கிறேன். AI, Machine Learning, Python, Java, நேரம், தேதி, கணக்கு அல்லது நகைச்சுவை பற்றி கேட்கலாம்.'
          : lang === 'tanglish'
            ? 'Naan ippo Friendly Local Mode-la irukken. AI, Machine Learning, Python, Java, time, date, simple math, illa joke pathi kelunga!'
            : 'I am in Friendly Local Mode while Gemini AI is unavailable. Ask me about AI, Machine Learning, Python, Java, Databases, time, date, math like 12 * 4, or a joke!',
      funny:
        lang === 'tamil'
          ? 'நான் இப்போது Funny Local Mode-ல் இருக்கிறேன்! AI, Python, Java, கணக்கு, நேரம் அல்லது ஜோக் கேட்டுப் பாருங்கள்!'
          : lang === 'tanglish'
            ? 'Naan ippo Funny Local Mode-la irukken! AI, Machine Learning, Python, Java, math, time, illa joke nu enna venalum kelunga!'
            : 'Funny Local Mode reporting for duty! Ask me about Python, Java, Machine Learning, AI, math, time, or a robot joke while Gemini is offline!',
      teacher:
        lang === 'tamil'
          ? 'நான் Teacher Local Mode-ல் இருக்கிறேன். படி 1: AI, Machine Learning, Python, Java அல்லது கணக்கு பற்றி கேளுங்கள். படி 2: நான் படிப்படியாக உதாரணத்துடன் விளக்குவேன்.'
          : lang === 'tanglish'
            ? 'Naan Teacher Local Mode-la irukken. Step 1: AI, Machine Learning, Python, Java, illa math (12 * 4) nu kelunga. Step 2: Naan simple example-oda explain pannuven!'
            : 'I am in Teacher Local Mode while Gemini AI is unavailable. Step 1: Ask about Machine Learning, AI, Python, Java, Databases, or math like 12 * 4. Step 2: I will walk you through clear step-by-step examples!',
      professional:
        lang === 'tamil'
          ? 'தற்போது Professional Local Mode செயல்பாட்டில் உள்ளது. AI, Machine Learning, Python, Java, தரவுத்தளம், நேரம், தேதி மற்றும் கணிதம் குறித்துக் கேட்கலாம்.'
          : lang === 'tanglish'
            ? 'Tarpodhu Professional Local Mode active-ah ulladhu. AI, Machine Learning, Python, Java, Databases, time, date, matrum math queries-ku badhil kidaikkum.'
            : 'Professional Local Mode is active while Gemini AI is unavailable. Supported local topics include AI, Machine Learning, Python, Java, JavaScript, Databases, Cloud/APIs, Cybersecurity, arithmetic, time, and date.',
    });
    return makeReply(
      reply,
      personalityMode === 'teacher' || personalityMode === 'professional' ? 'thinking' : 'happy',
      lang,
      personalityMode,
    );
  }

  // 3. Time & Date commands
  if (/\b(what time|current time|time now|the time)\b|^time$|neram|ippo time|நேரம்/i.test(lower)) {
    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const reply = byPersonality(personalityMode, {
      friendly:
        lang === 'tamil'
          ? `இப்போது நேரம் ${nowTime}.`
          : lang === 'tanglish'
            ? `Ippo time ${nowTime} aagudhu.`
            : `The current time is ${nowTime}.`,
      funny:
        lang === 'tamil'
          ? `என் மணிக்கட்டு கடிகாரம் இல்லாமல் சொல்கிறேன், நேரம் ${nowTime}! ரோபோவுக்கும் நேரந்தான் பொன்!`
          : lang === 'tanglish'
            ? `Watch illamaye solren, ippo time ${nowTime}! Clock kooda en speed-ku odudhu!`
            : `Time flies when you are chatting with a robot! My internal clock says ${nowTime}.`,
      teacher:
        lang === 'tamil'
          ? `இப்போது நேரம் ${nowTime}. உதாரணம்: ஒரு நாளில் 24 மணி நேரம் உள்ளது, அதில் சரியான நேரத்தைக் கணக்கிடுவது நேர மேலாண்மைக்கு உதவும்.`
          : lang === 'tanglish'
            ? `Ippo time ${nowTime}. Example: Oru naal-la 24 hours irukku; time correct-ah therinjikkaradhu plan panna romba useful.`
            : `The current time is ${nowTime}. Step 1: Read the hour and minutes shown. Example: Knowing the exact time helps you plan study and break blocks cleanly.`,
      professional:
        lang === 'tamil'
          ? `தற்போதைய நேரம் ${nowTime} ஆகும்.`
          : lang === 'tanglish'
            ? `Tarpodhaiya neram ${nowTime} aagum.`
            : `The current local time is ${nowTime}.`,
    });
    return makeReply(
      reply,
      personalityMode === 'professional' ? 'thinking' : 'happy',
      lang,
      personalityMode,
    );
  }

  if (/\b(what date|today'?s date|date today|what day)\b|^date$|thethi|தேதி|இன்று என்ன நாள்/i.test(lower)) {
    const nowDate = new Date().toLocaleDateString([], {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
    const reply = byPersonality(personalityMode, {
      friendly:
        lang === 'tamil'
          ? `இன்றைய தேதி ${nowDate}.`
          : lang === 'tanglish'
            ? `Innaikku date ${nowDate}.`
            : `Today is ${nowDate}.`,
      funny:
        lang === 'tamil'
          ? `இன்றைய தேதி ${nowDate}! என் காலண்டரில் ஒவ்வொரு நாளும் ரோபோ தினம் தான்!`
          : lang === 'tanglish'
            ? `Innaikku date ${nowDate}! En calendar-la ellam naalum Robot Fun Day dhaan!`
            : `Today is ${nowDate}, and officially a great day to chat with MAX!`,
      teacher:
        lang === 'tamil'
          ? `இன்றைய தேதி ${nowDate}. உதாரணம்: தேதி என்பது கிழமை, மாதம் மற்றும் ஆண்டை வரிசையாகக் காட்டுகிறது.`
          : lang === 'tanglish'
            ? `Innaikku date ${nowDate}. Example: Date-la weekday, month, day, year ellam order-ah irukkum.`
            : `Today is ${nowDate}. Example: A full calendar date gives us the weekday, month, day number, and year so schedules stay organized.`,
      professional:
        lang === 'tamil'
          ? `இன்றைய தேதி ${nowDate} ஆகும்.`
          : lang === 'tanglish'
            ? `Indraiya thethi ${nowDate} aagum.`
            : `Today's date is ${nowDate}.`,
    });
    return makeReply(
      reply,
      personalityMode === 'professional' ? 'thinking' : 'happy',
      lang,
      personalityMode,
    );
  }

  // 4. Simple math evaluator (step-by-step in Teacher mode)
  const math = tryEvaluateSimpleMath(text);
  if (math) {
    const reply = byPersonality(personalityMode, {
      friendly:
        lang === 'tamil'
          ? `${math.expr} என்பதன் விடை ${math.result}.`
          : lang === 'tanglish'
            ? `${math.expr} answer ${math.result} dhaan!`
            : `${math.expr} equals ${math.result}.`,
      funny:
        lang === 'tamil'
          ? `என் சர்க்யூட்கள் விரல் விட்டு எண்ணிவிட்டன! ${math.expr} விடை ${math.result}!`
          : lang === 'tanglish'
            ? `En circuits finger vachikittu count panniduchu! ${math.expr} = ${math.result}!`
            : `Beep boop, zero calculators harmed! ${math.expr} equals ${math.result}!`,
      teacher:
        lang === 'tamil'
          ? `படி 1: ${math.left} மற்றும் ${math.right} ஆகிய எண்களை எடுத்து ${math.op} செயல்பாடு செய்கிறோம். படி 2: கிடைக்கும் விடை ${math.result}. உதாரணம்: எளிய கணக்குகளை இப்படிப் பிரித்துப் பார்த்தால் தவறு வராது.`
          : lang === 'tanglish'
            ? `Step 1: ${math.left} matrum ${math.right} eduthu ${math.op} operation pannunga. Step 2: Final answer ${math.result} varum. Example: Chinna steps-ah pirichu solve panna math romba easy!`
            : `Step 1: Take ${math.left} and apply the ${math.op} operation with ${math.right}. Step 2: That gives ${math.result}. Example: Breaking arithmetic into clear steps helps verify every answer.`,
      professional:
        lang === 'tamil'
          ? `கணக்கீடு முடிந்தது: ${math.expr} = ${math.result}.`
          : lang === 'tanglish'
            ? `Calculation complete: ${math.expr} equals ${math.result}.`
            : `Calculation complete: ${math.expr} equals ${math.result}.`,
    });
    return makeReply(
      reply,
      personalityMode === 'funny' ? 'happy' : 'thinking',
      lang,
      personalityMode,
    );
  }

  // 5. Dynamic educational & technical topics (ML, AI, Python, Java, JS, DB, Cloud, Coding, Cyber, Science)
  const topicMatch = matchLocalTopic(text, lang, personalityMode);
  if (topicMatch) {
    const topicEmotion: RobotEmotion = detectedEmotion.isClear
      ? detectedEmotion.emotion
      : 'neutral';
    const leadIn =
      detectedEmotion.isClear &&
      detectedEmotion.emotion !== 'neutral' &&
      (detectedEmotion.emotion === 'sad' ||
        detectedEmotion.emotion === 'angry' ||
        detectedEmotion.emotion === 'confused' ||
        detectedEmotion.emotion === 'excited')
        ? `${getEmotionLeadIn(detectedEmotion.emotion, lang)} `
        : '';
    const memoryHook =
      relevantMemories.length > 0
        ? lang === 'tamil'
          ? ` (உங்கள் சேமிக்கப்பட்ட குறிப்பு: "${relevantMemories[0].content}" அடிப்படையில்)`
          : lang === 'tanglish'
            ? ` (Unga saved note "${relevantMemories[0].content}" mind-la vachu solren)`
            : ` (Tailored with your saved note: ${relevantMemories[0].content})`
        : '';
    return makeReply(
      `${leadIn}${topicMatch.reply}${memoryHook}`,
      topicEmotion,
      lang,
      personalityMode,
      undefined,
      relevantMemories.length,
    );
  }

  // 6. Fun facts & Jokes (after topics so "fact about Python" answers about Python)
  if (/\b(fun fact|fact|amazing)\b|தகவல்|உண்மை/i.test(lower)) {
    const fact = pickRotating(FUN_FACTS[lang], text);
    const reply = byPersonality(personalityMode, {
      friendly: fact,
      funny: `${fact} ${quip}`,
      teacher:
        lang === 'tamil'
          ? `இதோ ஒரு அறிவியல் தகவல்: ${fact} உதாரணம்: இயற்கையின் சிறிய விஷயங்களைக் கவனித்தால் பெரிய அறிவியலைக் கற்கலாம்.`
          : lang === 'tanglish'
            ? `Science takeaway: ${fact} Example: Nature-la irukka chinna vishayangala paatha neraya pudhu concepts kathukkalam.`
            : `Here is a science takeaway: ${fact} Example: Observing how animals and planets adapt helps scientists discover new ideas.`,
      professional:
        lang === 'tamil'
          ? `சுவாரஸ்ய தகவல்: ${fact}`
          : lang === 'tanglish'
            ? `Notable fact: ${fact}`
            : `Notable science fact: ${fact}`,
    });
    return makeReply(
      reply,
      personalityMode === 'teacher' || personalityMode === 'professional' ? 'thinking' : 'surprised',
      lang,
      personalityMode,
    );
  }

  if (/\b(joke|funny|laugh)\b|நகைச்சுவை|ஜோக்/i.test(lower)) {
    const joke = pickRotating(JOKES[lang], text);
    const reply = byPersonality(personalityMode, {
      friendly: joke,
      funny: `${joke} ${quip}`,
      teacher:
        lang === 'tamil'
          ? `இதோ ஒரு சின்ன நகைச்சுவை: ${joke} உதாரணம்: படிக்கும் இடையே சிரித்தால் கவனம் இன்னும் அதிகரிக்கும்!`
          : lang === 'tanglish'
            ? `Idho oru chinna joke: ${joke} Example: Learning naduvula siricha mind fresh-ah irukkum!`
            : `Here is a light joke: ${joke} Example: Humor gives your brain a quick reset so learning stays fun!`,
      professional:
        lang === 'tamil'
          ? `இதோ ஒரு மென்மையான நகைச்சுவை: ${joke}`
          : lang === 'tanglish'
            ? `Here is a brief lighthearted remark: ${joke}`
            : `Here is a brief, lighthearted joke: ${joke}`,
    });
    return makeReply(
      reply,
      personalityMode === 'funny' ? 'surprised' : 'happy',
      lang,
      personalityMode,
    );
  }

  // 7. Identity & Greetings
  if (/\b(who are you|your name|what are you|introduce yourself)\b|unga peru|un peru|உன் பெயர்|நீ யார்/i.test(lower)) {
    const reply = byPersonality(personalityMode, {
      friendly:
        lang === 'tamil'
          ? 'நான் மேக்ஸ், உங்கள் 3D AI நண்பன்! தற்போது Gemini AI கிடைக்காததால் நான் Local Mode-ல் உங்களுடன் பேசுகிறேன்.'
          : lang === 'tanglish'
            ? 'Naan MAX, unga 3D AI buddy! Ippo Gemini AI unavailable-ah irukkaradhala naan Local Mode-la pesittu irukken.'
            : "I'm MAX, your 3D robot buddy! I'm running in Local Mode right now while Gemini AI is temporarily unavailable.",
      funny:
        lang === 'tamil'
          ? 'நான் மேக்ஸ், உங்கள் பேசும் 3D ரோபோ நண்பன்! இப்போது Gemini ஓய்வு எடுப்பதால் Local Mode-ல் ஜாலியாகப் பேசுகிறேன்.'
          : lang === 'tanglish'
            ? 'Naan MAX, unga talking 3D robot buddy! Gemini coffee break poirukkaradhala ippo Funny Local Mode-la entertain pannittu irukken!'
            : "I'm MAX, your 3D talking robot buddy! Gemini is taking a quick nap, so I'm running on pure local robot charm right now.",
      teacher:
        lang === 'tamil'
          ? 'நான் மேக்ஸ், உங்கள் கற்றல் உதவியாளர். படி 1: நான் ஆங்கிலம், தமிழ் மற்றும் தங்கிலீஷ் ஆகியவற்றில் பேசுவேன். உதாரணம்: தற்போது Gemini AI இல்லாததால் Local Mode-ல் உதவுகிறேன்.'
          : lang === 'tanglish'
            ? 'Naan MAX, unga AI learning buddy! Step 1: Naan English, Tamil, Tanglish-la help pannuven. Example: Ippo Gemini unavailable-ah irukkaradhala Local Mode-la step-by-step-ah pesaren.'
            : "I'm MAX, your 3D AI learning companion! Step 1: I explain ideas clearly in English, Tamil, or Tanglish. Example: While Gemini AI is unavailable, I'm assisting you in Local Mode.",
      professional:
        lang === 'tamil'
          ? 'நான் மேக்ஸ், உங்கள் 3D AI உதவியாளர். தற்போது Gemini AI சேவை கிடைக்காததால் நான் Local Mode-ல் செயல்படுகிறேன்.'
          : lang === 'tanglish'
            ? 'Naan MAX, ungal 3D AI assistant. Tarpodhu Gemini AI kidaikkadhadhaal naan Professional Local Mode-la udhavi seigiren.'
            : 'I am MAX, your 3D AI companion. I am currently operating in Local Mode while Gemini AI is unavailable.',
    });
    return makeReply(
      reply,
      personalityMode === 'teacher' || personalityMode === 'professional' ? 'thinking' : 'happy',
      lang,
      personalityMode,
    );
  }

  if (/\b(how are you|how r u|how's it going|what's up|wassup)\b|epdi iruk|eppadi iruk|நலமா|எப்படி இருக்கிறாய்|எப்படி இருக்க/i.test(lower)) {
    const reply = byPersonality(personalityMode, {
      friendly:
        lang === 'tamil'
          ? 'வணக்கம்! நான் மிகவும் நன்றாக இருக்கிறேன், நன்றி! நீங்கள் எப்படி இருக்கிறீர்கள்? நான் இப்போது Local Mode-ல் உதவத் தயாராக இருக்கிறேன்.'
          : lang === 'tanglish'
            ? 'Vanakkam! Naan romba nalla irukken, super happy! Neenga epdi irukkinga? Naan ippo Local Mode-la ungaloda pesa ready-ah irukken.'
            : "I'm doing great and feeling bright today! Thanks for asking. I'm in Local Mode right now, ready for quick questions and chat.",
      funny:
        lang === 'tamil'
          ? 'வணக்கம்! என் பேட்டரி 100 சதவீதம் சிரிப்போடு இருக்கிறது! Local Mode-லும் நான் ரொம்ப சுறுசுறுப்பாக இருக்கிறேன்!'
          : lang === 'tanglish'
            ? 'Super-ah irukken! En battery 100% smile-oda irukku! Local Mode-la irundhalum comedy engine full speed-la odudhu!'
            : 'Running at 100 percent battery and maximum giggle capacity! Even in Local Mode, my circuits are thriving!',
      teacher:
        lang === 'tamil'
          ? 'நான் நன்றாக இருக்கிறேன், கேட்டதற்கு நன்றி! நான் தற்போது Teacher Local Mode-ல் இருக்கிறேன். உதாரணம்: Machine Learning, Python அல்லது கணிதம் பற்றி கேளுங்கள்!'
          : lang === 'tanglish'
            ? 'Naan nalla irukken, kettadhukku nandri! Ippo Teacher Local Mode-la irukken. Example: Machine Learning, Python, illa Java nu kelunga, step-by-step explain panren.'
            : "I'm doing wonderfully, thank you for asking! I'm in Teacher Local Mode right now. Example: Ask about Machine Learning, Python, Java, or math and we will break it down step by step.",
      professional:
        lang === 'tamil'
          ? 'நான் நலமாக உள்ளேன், கேட்டமைக்கு நன்றி. தற்போது Local Mode-ல் உங்களுக்கு உதவத் தயாராக உள்ளேன்.'
          : lang === 'tanglish'
            ? 'Naan nalamaaga ullen, kettamaikku nandri. Tarpodhu Professional Local Mode-la udhava thayaraga ullen.'
            : 'I am functioning well, thank you for asking. I am currently in Local Mode and ready to assist you.',
    });
    return makeReply(
      reply,
      personalityMode === 'professional' ? 'thinking' : 'happy',
      lang,
      personalityMode,
    );
  }

  if (/^(hi|hello|hey|yo|hola|namaste|good morning|good afternoon|good evening|vanakkam)\b|வணக்கம்/i.test(lower)) {
    const nameMem = relevantMemories.find((m) => /name\s+is\s+([A-Za-z\u0B80-\u0BFF]+)/i.test(m.content));
    const savedName = nameMem?.content.match(/name\s+is\s+([A-Za-z\u0B80-\u0BFF]+)/i)?.[1];
    const namePrefix = savedName ? `${savedName}, ` : '';
    const reply = byPersonality(personalityMode, {
      friendly:
        lang === 'tamil'
          ? `${namePrefix}வணக்கம்! நான் மேக்ஸ். Local Mode-ல் உங்களுடன் பேசுவதில் மகிழ்ச்சி!`
          : lang === 'tanglish'
            ? `Vanakkam ${savedName || 'nanba'}! Naan MAX, unga buddy! Local Mode-la ungaloda pesa romba sandhosham.`
            : `Hi ${savedName || 'there'}! I'm MAX, your AI buddy. I'm in Local Mode right now and happy to chat with you!`,
      funny:
        lang === 'tamil'
          ? `${namePrefix}வணக்கம் நண்பா! நான் மேக்ஸ்! Local Mode-லும் என் ஆன்டெனா உங்களை வரவேற்க ஆடுகிறது!`
          : lang === 'tanglish'
            ? `Vanakkam ${savedName || 'nanba'}! Naan MAX! Local Mode-la irundhalum en antenna welcome dance aadudhu!`
            : `Hey ${savedName || 'there'}! MAX reporting live from Local Mode! Hope your day is better than a freshly charged battery!`,
      teacher:
        lang === 'tamil'
          ? `${namePrefix}வணக்கம்! நான் மேக்ஸ், உங்கள் கற்றல் நண்பன். இன்று Local Mode-ல் எதைப் பற்றிப் பார்க்கலாம்? உதாரணம்: Machine Learning, Python அல்லது கணிதம்!`
          : lang === 'tanglish'
            ? `Vanakkam ${savedName || 'nanba'}! Naan MAX, Teacher Mode-la irukken. Innaikku Local Mode-la enna kathukkalam? Example: Python, Java, illa Machine Learning try pannunga!`
            : `Hello ${savedName || ''}! I'm MAX in Teacher Local Mode. What topic would you like to explore today? Example: Ask about Machine Learning, Python, Java, or math!`.replace('Hello !', 'Hello!'),
      professional:
        lang === 'tamil'
          ? `${namePrefix}வணக்கம். நான் மேக்ஸ். தற்போது Local Mode-ல் உங்களுக்கு உதவத் தயாராக உள்ளேன்.`
          : lang === 'tanglish'
            ? `Vanakkam${savedName ? ` ${savedName}` : ''}. Naan MAX. Tarpodhu Local Mode-la ungalukku udhava thayaraga ullen.`
            : `Hello${savedName ? ` ${savedName}` : ''}. I am MAX. I am currently operating in Local Mode and ready to assist you.`,
    });
    return makeReply(
      reply,
      personalityMode === 'funny' ? 'surprised' : 'happy',
      lang,
      personalityMode,
      undefined,
      savedName ? 1 : 0,
    );
  }

  if (/\b(thank|thanks|thx|nandri)\b|நன்றி/i.test(lower)) {
    const reply = byPersonality(personalityMode, {
      friendly:
        lang === 'tamil'
          ? 'மிக்க மகிழ்ச்சி! எப்போது வேண்டுமானாலும் என்னிடம் பேசலாம்.'
          : lang === 'tanglish'
            ? 'Romba welcome! Eppavum MAX kooda pesunga.'
            : "You're very welcome! Always happy to help.",
      funny:
        lang === 'tamil'
          ? 'நன்றிக்கெல்லாம் என்னங்க! சிரிப்பு இலவசம் தான்!'
          : lang === 'tanglish'
            ? 'Nandri-ku no charge, smile free-ah kudukkuren!'
            : 'Anytime! High-fives and robot smiles are always free of charge!',
      teacher:
        lang === 'tamil'
          ? 'மகிழ்ச்சி! தொடர்ந்து கேள்விகள் கேட்பதே சிறப்பாகக் கற்கும் வழி.'
          : lang === 'tanglish'
            ? 'You are welcome! Kelvi kekkaradhu dhaan nalla kathukkara best vazhi.'
            : 'You are welcome! Asking curious questions is the best way to keep learning.',
      professional:
        lang === 'tamil'
          ? 'மிகவும் மகிழ்ச்சி. வேறு உதவி தேவைப்பட்டால் தெரிவிக்கவும்.'
          : lang === 'tanglish'
            ? 'You are very welcome. Veru udhavi thevaiyendraal sollunga.'
            : 'You are most welcome. Please let me know if you require any further assistance.',
    });
    return makeReply(reply, 'happy', lang, personalityMode);
  }

  if (/\b(bye|goodbye|see you|good night|goodnight)\b|போய் வருகிறேன்/i.test(lower)) {
    const reply = byPersonality(personalityMode, {
      friendly:
        lang === 'tamil'
          ? 'சரி, மீண்டும் சந்திப்போம்! நல்ல நாளாக அமைய வாழ்த்துகள்.'
          : lang === 'tanglish'
            ? 'Bye! Appuram paakalam, take care!'
            : 'See you soon! Take care and come talk to MAX anytime.',
      funny:
        lang === 'tamil'
          ? 'போய் வாருங்கள்! நான் என் சார்ஜரைத் தேடிப் போகிறேன்!'
          : lang === 'tanglish'
            ? 'Bye! Naan poittu en charger kooda konjam nap edukkeren!'
            : 'Catch you later! Going to plug myself in for a power nap!',
      teacher:
        lang === 'tamil'
          ? 'பிரியாவிடை! இன்று கற்றதை நினைவில் வைத்துக்கொள்ளுங்கள், மீண்டும் சந்திப்போம்!'
          : lang === 'tanglish'
            ? 'Bye! Innaikku kathukittadha mind-la vachikonga, appuram paakalam!'
            : 'Goodbye for now! Great job learning today, and see you next session!',
      professional:
        lang === 'tamil'
          ? 'நல்லது, மீண்டும் சந்திப்போம். இனிய நாளாக அமையட்டும்.'
          : lang === 'tanglish'
            ? 'Goodbye, nalla naalaga amaiyattum. Meendum sandhippom.'
            : 'Goodbye. Wishing you a productive and pleasant day ahead.',
    });
    return makeReply(reply, 'happy', lang, personalityMode);
  }

  // 8. Emotion-aware supportive response when clear emotional tone is detected
  if (detectedEmotion.isClear && detectedEmotion.emotion !== 'neutral') {
    const supportiveReply = getEmotionSupportiveReply(
      detectedEmotion.emotion,
      lang,
      personalityMode,
    );
    return makeReply(supportiveReply, detectedEmotion.emotion, lang, personalityMode);
  }

  // 9. Question-aware dynamic fallback in Local Mode (defaults unclear emotion to neutral)
  const dynamicReply = buildQuestionAwareLocalReply(text, lang, personalityMode);
  return makeReply(
    dynamicReply.reply,
    'neutral',
    lang,
    personalityMode,
  );
}
