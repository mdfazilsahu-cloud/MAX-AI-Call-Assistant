import type { LanguageMode, PersonalityMode, UserTextEmotion } from '../types/robot.ts';

type TargetLanguage = Exclude<LanguageMode, 'auto'>;

export interface EmotionDetectionResult {
  emotion: UserTextEmotion;
  isClear: boolean;
}

interface EmotionPatternRule {
  emotion: Exclude<UserTextEmotion, 'neutral'>;
  pattern: RegExp;
  weight: number;
  negatedBy?: RegExp;
}

const EMOTION_RULES: EmotionPatternRule[] = [
  // EXCITED (high-energy joy, hype, celebration)
  {
    emotion: 'excited',
    pattern:
      /\b(excited|thrilled|pumped|hyped|stoked|ecstatic|overjoyed|amazing|awesome|fantastic|incredible|unbelievable|woohoo|yay+|yippee|hooray|omg|can't wait|cant wait|let's go|lets go|brilliant|superb|semma|vera\s*level|mass|kalakkal|thara\s*local)\b|அருமை|அற்புதம்|உற்சாகம்|உற்சாகமாக|சூப்பர்|🎉|🥳|🤩|🚀|🔥|🙌/i,
    weight: 3,
    negatedBy: /\b(not|never|hardly)\s+(excited|thrilled|amazed|awesome|fantastic)\b/i,
  },
  {
    emotion: 'excited',
    pattern: /\b(got the job|passed my|won the|we won|birthday|celebrat|finally did it)\b/i,
    weight: 2.5,
  },
  // ANGRY (anger, frustration, annoyance)
  {
    emotion: 'angry',
    pattern:
      /\b(angry|furious|mad|pissed|outraged|enraged|livid|fuming|annoyed|irritated|frustrated|fed up|hate|terrible|horrible|worst|stupid|idiotic|useless|trash|shut up|ridiculous|unacceptable|kovam|kobam|kaduppu|gaandu|veruppu|erichal)\b|கோபம்|எரிச்சல்|வெறுப்பு|கடுப்பு|😡|🤬|😠|💢/i,
    weight: 3,
    negatedBy: /\b(not|never|no longer)\s+(angry|mad|furious|annoyed|frustrated|upset)\b/i,
  },
  {
    emotion: 'angry',
    pattern: /\b(why won't this|nothing works|drives me crazy|sick of|tired of this)\b/i,
    weight: 2,
  },
  // SAD (sorrow, disappointment, loneliness, feeling down)
  {
    emotion: 'sad',
    pattern:
      /\b(sad|unhappy|depressed|heartbroken|devastated|miserable|lonely|alone|hopeless|down|gloomy|cry|crying|tears|miss you|miss my|bad day|rough day|disappointed|hurt|painful|grief|sorry to hear|sogam|kashtam|valikkudhu|azhugai|varutham|kavala)\b|சோகம்|வருத்தம்|கஷ்டம்|அழுகை|தனிமை|கண்ணீர்|😢|😭|😔|😞|💔|🥺/i,
    weight: 3,
    negatedBy: /\b(not|never|no longer)\s+(sad|unhappy|down|depressed|lonely|upset)\b/i,
  },
  {
    emotion: 'sad',
    pattern: /\b(feel low|feeling low|lost my|failed my|didn't make it|didnt make it)\b/i,
    weight: 2.5,
  },
  // CONFUSED (puzzled, lost, unsure, unclear)
  {
    emotion: 'confused',
    pattern:
      /\b(confused|confusing|puzzled|perplexed|baffled|bewildered|lost|stuck|unclear|clueless|don't understand|dont understand|didn't understand|didnt understand|can't understand|cant understand|makes no sense|no sense|what do you mean|how does that even|huh|Wait what|kulappam|puriyala|puriyavilla|theriyala|enna nadakkudhu)\b|குழப்பம்|புரியவில்லை|புரியல|தெரியல|😕|🤔|😵‍💫|❓/i,
    weight: 3,
    negatedBy: /\b(not|no longer|never)\s+(confused|lost|stuck|unsure)\b|\bno confusion\b/i,
  },
  {
    emotion: 'confused',
    pattern: /\?{2,}|what\?\!|\?\!/i,
    weight: 2,
  },
  // HAPPY (warmth, gratitude, cheerfulness, smiles)
  {
    emotion: 'happy',
    pattern:
      /\b(happy|glad|joy|joyful|cheerful|delighted|pleased|grateful|thankful|thank you|thanks|thx|love it|loved it|wonderful|lovely|great day|good day|feeling good|feel good|doing great|smiling|smile|blessed|sandhosham|santhosham|nandri|nalla irukken|super happy)\b|சந்தோஷம்|மகிழ்ச்சி|நன்றி|நல்லா இருக்கேன்|😊|😄|😁|😃|❤️|💕|👍/i,
    weight: 2.5,
    negatedBy: /\b(not|never|hardly)\s+(happy|glad|good|great|pleased|grateful)\b/i,
  },
  {
    emotion: 'happy',
    pattern: /:\)|:D|\^\^/i,
    weight: 2,
  },
];

export function detectTextEmotion(rawText: string): EmotionDetectionResult {
  const text = rawText.trim();
  if (!text) {
    return { emotion: 'neutral', isClear: false };
  }

  // Respect explicit emotion-pose test phrases too (e.g., "look angry", "be sad")
  const explicitMatch = text.match(
    /^(?:look|be|show|feel)\s+(happy|sad|angry|confused|excited|neutral)\b/i,
  );
  if (explicitMatch) {
    return {
      emotion: explicitMatch[1].toLowerCase() as UserTextEmotion,
      isClear: true,
    };
  }

  const scores: Record<Exclude<UserTextEmotion, 'neutral'>, number> = {
    happy: 0,
    sad: 0,
    angry: 0,
    confused: 0,
    excited: 0,
  };
  const earliestIndex: Record<Exclude<UserTextEmotion, 'neutral'>, number> = {
    happy: Number.POSITIVE_INFINITY,
    sad: Number.POSITIVE_INFINITY,
    angry: Number.POSITIVE_INFINITY,
    confused: Number.POSITIVE_INFINITY,
    excited: Number.POSITIVE_INFINITY,
  };

  for (const rule of EMOTION_RULES) {
    const match = rule.pattern.exec(text);
    if (match) {
      if (rule.negatedBy && rule.negatedBy.test(text)) {
        continue;
      }
      scores[rule.emotion] += rule.weight;
      if (match.index < earliestIndex[rule.emotion]) {
        earliestIndex[rule.emotion] = match.index;
      }
    }
  }

  // Exclamation boost for clear positive/angry signals (never forces emotion alone)
  const hasMultipleExclamations = /!{2,}/.test(text);
  if (hasMultipleExclamations) {
    if (scores.happy > 0 || scores.excited > 0) {
      scores.excited += 1.5;
    } else if (scores.angry > 0) {
      scores.angry += 1;
    }
  }

  const entries = Object.entries(scores) as Array<
    [Exclude<UserTextEmotion, 'neutral'>, number]
  >;
  entries.sort((a, b) => b[1] - a[1] || earliestIndex[a[0]] - earliestIndex[b[0]]);

  const [topEmotion, topScore] = entries[0];
  const [secondEmotion, secondScore] = entries[1];

  // If no clear signal, default to neutral
  if (topScore < 2) {
    return { emotion: 'neutral', isClear: false };
  }

  // Ambiguous tie between opposing emotions (e.g. happy + sad, excited + angry) defaults to neutral
  const isPositive = (e: Exclude<UserTextEmotion, 'neutral'>) => e === 'happy' || e === 'excited';
  const isNegative = (e: Exclude<UserTextEmotion, 'neutral'>) => e === 'sad' || e === 'angry';
  const isConflictingTie =
    secondScore >= topScore &&
    ((isPositive(topEmotion) && isNegative(secondEmotion)) ||
      (isNegative(topEmotion) && isPositive(secondEmotion)));

  if (isConflictingTie) {
    return { emotion: 'neutral', isClear: false };
  }

  return { emotion: topEmotion, isClear: true };
}

export function getEmotionSupportiveReply(
  emotion: Exclude<UserTextEmotion, 'neutral'>,
  lang: TargetLanguage,
  personality: PersonalityMode,
): string {
  if (emotion === 'sad') {
    if (lang === 'tamil') {
      return personality === 'professional'
        ? 'உங்கள் செய்தியில் வருத்தம் தென்படுவதாகத் தெரிகிறது. அமைதியாகப் பகிருங்கள்; உங்களால் முடிந்தவரை உதவ நான் தயாராக இருக்கிறேன்.'
        : 'உங்கள் செய்தியைப் பார்க்கும்போது கொஞ்சம் சோகமாக இருக்கிறதோ என்று தோன்றுகிறது. விருப்பம் இருந்தால் என்ன நடந்தது என்று பகிருங்கள்—நான் உடன் இருக்கிறேன்.';
    }
    if (lang === 'tanglish') {
      return personality === 'professional'
        ? 'Unga message-la konjam varutham irukkara madhiri theriyudhu. Dhayavu seidhu share pannunga, ennala mudinja udhavi seigiren.'
        : 'Unga message paakkum bodhu konjam down-ah irukkara madhiri theriyudhu. Pesanum nu thonuchina enna aachu nu sollunga, naan kooda irukken.';
    }
    if (personality === 'professional') {
      return 'It sounds from your message like things might be weighing on you. Please feel free to share what would be most helpful right now, and I will gladly assist.';
    }
    if (personality === 'teacher') {
      return 'It sounds like things might feel a bit heavy right now. We can take it one small step at a time—let me know how I can help.';
    }
    return "It sounds from your message like you might be having a tough moment. I'm right here if you'd like to talk it through or take things one step at a time.";
  }

  if (emotion === 'angry') {
    if (lang === 'tamil') {
      return personality === 'professional'
        ? 'உங்கள் செய்தியில் சற்று எரிச்சல் அல்லது விரக்தி இருப்பதாகத் தெரிகிறது. அமைதியாகப் பிரச்சினையைப் பிரித்துத் தீர்க்கலாம்.'
        : 'உங்கள் செய்தியைப் பார்க்கும்போது கொஞ்சம் கோபமாகவோ கடுப்பாகவோ இருப்பது போல் தெரிகிறது. என்ன பிரச்சினை என்று சொல்லுங்கள், சேர்ந்து சமாதானமாகத் தீர்க்கலாம்.';
    }
    if (lang === 'tanglish') {
      return personality === 'professional'
        ? 'Unga message-la konjam frustration irukkara madhiri theriyudhu. Namma step-by-step-ah idha calm-ah sari pannalam.'
        : 'Unga message-la konjam kovam illa kaduppu irukkara madhiri theriyudhu! Enna problem nu sollunga, namma calm-ah fix pannalam.';
    }
    if (personality === 'professional') {
      return 'It sounds from your message like this situation may be frustrating. Let us look at the issue calmly and work toward a clear solution.';
    }
    return "It sounds like that might be really frustrating. Take a breath—I'm on your side, and we can sort it out calmly step by step.";
  }

  if (emotion === 'confused') {
    if (lang === 'tamil') {
      return 'உங்கள் செய்தியில் சிறிய குழப்பம் இருப்பதாகத் தெரிகிறது! கவலை வேண்டாம்—எந்தப் பகுதி தெளிவாக இல்லை என்று சொல்லுங்கள், எளிய உதாரணத்துடன் விளக்குகிறேன்.';
    }
    if (lang === 'tanglish') {
      return 'Konjam confused-ah irukkara madhiri theriyudhu! Kavalai padadhinga—endha part puriyala nu sollunga, simple example-oda clear pannalam.';
    }
    return "It sounds like something might feel unclear right now—and that's completely okay! Tell me which part feels puzzling, and we'll break it down clearly with a simple example.";
  }

  if (emotion === 'excited') {
    if (lang === 'tamil') {
      return personality === 'professional'
        ? 'உங்கள் செய்தியில் மிகுந்த உற்சாகம் தெரிகிறது! இந்த நல்ல செய்தியைக் கேட்க மகிழ்ச்சியாக உள்ளது.'
        : 'வாவ்! உங்கள் செய்தியில் செம உற்சாகம் தெரிகிறது! என்ன விசேஷம் என்று சொல்லுங்கள், நானும் உங்களோடு சேர்ந்து கொண்டாடுகிறேன்!';
    }
    if (lang === 'tanglish') {
      return personality === 'professional'
        ? 'Unga message-la romba enthusiasm theriyudhu! Idhu migavum nalla vishayam.'
        : 'Whoa! Semma excited-ah pesura madhiri theriyudhu! Enna super news nu sollunga, naanum romba happy!';
    }
    if (personality === 'professional') {
      return 'Your message comes across with great enthusiasm! Please share the details—I would be glad to help you build on that momentum.';
    }
    return 'Whoa, it sounds like you have some super exciting energy right there! Tell me all about it—I love hearing good news!';
  }

  // Happy
  if (lang === 'tamil') {
    return personality === 'professional'
      ? 'உங்கள் செய்தியில் மகிழ்ச்சியான மனநிலை தெரிகிறது. இன்று நான் உங்களுக்கு எவ்வாறு உதவட்டும்?'
      : 'உங்கள் செய்தி மிகவும் மகிழ்ச்சியாக இருக்கிறது! இன்று நான் உங்களுக்கு எப்படி உதவட்டும்?';
  }
  if (lang === 'tanglish') {
    return personality === 'professional'
      ? 'Unga message romba positive-ah irukku. Innaikku naan ungalukku epdi udhava mudiyum?'
      : 'Super! Unga message romba happy-ah irukku! Innaikku enna pesa porom sollunga!';
  }
  if (personality === 'professional') {
    return 'It is great to pick up such a positive tone in your message. How may I assist you today?';
  }
  return "It sounds like you're in a bright mood—that makes me smile too! How can I help you today?";
}

export function getEmotionLeadIn(
  emotion: Exclude<UserTextEmotion, 'neutral'>,
  lang: TargetLanguage,
): string {
  if (emotion === 'sad') {
    return lang === 'tamil'
      ? 'உங்கள் செய்தியில் சற்று வருத்தம் தென்படுவதாகத் தெரிகிறது; இதோ உதவ முயற்சிக்கிறேன்.'
      : lang === 'tanglish'
        ? 'Unga message-la konjam varutham irukkara madhiri theriyudhu—idho help panna try panren.'
        : 'It sounds like things may feel a bit heavy right now, so I want to help gently.';
  }
  if (emotion === 'angry') {
    return lang === 'tamil'
      ? 'இது சற்று எரிச்சலூட்டுவதாகத் தெரிகிறது; அமைதியாகப் பார்ப்போம்.'
      : lang === 'tanglish'
        ? 'Idhu konjam frustrating-ah irukkara madhiri theriyudhu—calm-ah paakkalam.'
        : 'It sounds like that may feel frustrating—let us take a calm look together.';
  }
  if (emotion === 'confused') {
    return lang === 'tamil'
      ? 'சற்று குழப்பமாகத் தெரிகிறதா? எளிமையாக விளக்குகிறேன்.'
      : lang === 'tanglish'
        ? 'Konjam confusing-ah irukkara madhiri theriyudhu—simple-ah clear pannalam.'
        : 'It sounds like this might feel a bit puzzling, so let us break it down simply.';
  }
  if (emotion === 'excited') {
    return lang === 'tamil'
      ? 'அருமையான உற்சாகம் தெரிகிறது!'
      : lang === 'tanglish'
        ? 'Semma excited energy theriyudhu!'
        : 'Love the enthusiastic energy in your message!';
  }
  return lang === 'tamil'
    ? 'மகிழ்ச்சியான தொனி தெரிகிறது!'
    : lang === 'tanglish'
      ? 'Super happy tone theriyudhu!'
      : 'Glad to hear such a positive note!';
}
