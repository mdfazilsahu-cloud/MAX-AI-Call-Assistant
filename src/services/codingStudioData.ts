import type { CodingLanguage, CodingLesson, LocalCodeAnalysis } from '../types/ultimateHub';

export const CODING_LANGUAGES: Array<{
  id: CodingLanguage;
  label: string;
  runMode: 'sandbox' | 'preview' | 'analyze';
  runHint: string;
}> = [
  { id: 'javascript', label: 'JavaScript', runMode: 'sandbox', runHint: 'Runs safely in browser sandbox' },
  { id: 'html', label: 'HTML', runMode: 'preview', runHint: 'Live isolated preview' },
  { id: 'css', label: 'CSS', runMode: 'preview', runHint: 'Live styled card preview' },
  { id: 'python', label: 'Python', runMode: 'analyze', runHint: 'Local check & AI explain (no server exec)' },
  { id: 'java', label: 'Java', runMode: 'analyze', runHint: 'Local check & AI explain (no server exec)' },
];

export const DEFAULT_CODE_TEMPLATES: Record<CodingLanguage, string> = {
  javascript: `// Safe Browser Sandbox JavaScript
function greet(name) {
  return "Hello, " + name + "! Welcome to MAX Coding Studio.";
}

const scores = [82, 91, 76, 95];
const average = scores.reduce((a, b) => a + b, 0) / scores.length;

console.log(greet("Explorer"));
console.log("Average score:", average.toFixed(1));
`,
  html: `<!DOCTYPE html>
<html>
  <head>
    <style>
      body {
        margin: 0;
        min-height: 100vh;
        display: grid;
        place-items: center;
        font-family: system-ui, sans-serif;
        background: #0a1026;
        color: #f8fafc;
      }
      .card {
        padding: 24px 28px;
        border-radius: 16px;
        border: 1px solid rgba(125, 211, 252, 0.4);
        background: #131c3d;
        text-align: center;
      }
      button {
        margin-top: 12px;
        padding: 10px 18px;
        border: 0;
        border-radius: 10px;
        background: #7c3aed;
        color: white;
        font-weight: 600;
        cursor: pointer;
      }
    </style>
  </head>
  <body>
    <div class="card">
      <h2>Hello from MAX Studio!</h2>
      <p id="msg">Tap the button to test interactive JS.</p>
      <button onclick="document.getElementById('msg').textContent = 'Interactive preview works!'">
        Run Action
      </button>
    </div>
  </body>
</html>`,
  css: `.demo-card {
  background: linear-gradient(135deg, #1e1b4b, #0c4a6e);
  color: #f8fafc;
  padding: 24px;
  border-radius: 18px;
  border: 1px solid rgba(167, 139, 250, 0.5);
  box-shadow: 0 12px 30px rgba(0, 0, 0, 0.35);
  text-align: center;
}

.demo-card h3 {
  margin: 0 0 8px;
  font-size: 20px;
  color: #7dd3fc;
}

.demo-card p {
  margin: 0;
  font-size: 14px;
  color: #cbd5e1;
}`,
  python: `# Python Beginner Example
def fibonacci(n):
    sequence = [0, 1]
    for _ in range(2, n):
        sequence.append(sequence[-1] + sequence[-2])
    return sequence[:n]

print("First 8 Fibonacci numbers:")
print(fibonacci(8))
`,
  java: `// Java Beginner Example
public class HelloMax {
    public static void main(String[] args) {
        int[] nums = {10, 20, 30, 40};
        int sum = 0;
        for (int n : nums) {
            sum += n;
        }
        System.out.println("Total sum: " + sum);
    }
}`,
};

export const CODING_LESSONS: CodingLesson[] = [
  {
    id: 'js-loops',
    language: 'javascript',
    title: 'Variables, Arrays & Loops',
    level: 'Beginner',
    summary: 'Store lists of values in arrays and summarize them cleanly with loops or reduce().',
    starterCode: `const planets = ["Mercury", "Venus", "Earth", "Mars"];
for (let i = 0; i < planets.length; i++) {
  console.log((i + 1) + ". " + planets[i]);
}`,
    challenge: 'Add Jupiter to the array and log the total count of planets.',
    tip: 'Use const by default and let only when a variable value changes.',
  },
  {
    id: 'html-card',
    language: 'html',
    title: 'Build a Profile Card',
    level: 'Beginner',
    summary: 'Combine semantic headings, paragraphs, and a styled button in one clean layout.',
    starterCode: `<style>
  body { background:#0b1026; color:#f1f5f9; font-family:system-ui; padding:24px; }
  .box { border:1px solid #818cf8; border-radius:14px; padding:20px; background:#141a3b; }
</style>
<div class="box">
  <h2>My Coding Card</h2>
  <p>Learning web design with MAX AI!</p>
</div>`,
    challenge: 'Add a bullet list of 3 favorite tech topics inside the card.',
    tip: 'Keep semantic tags clear: h2 for headings, p for prose, ul/li for lists.',
  },
  {
    id: 'css-flex',
    language: 'css',
    title: 'Gradients & Rounded Surfaces',
    level: 'Beginner',
    summary: 'Style dark futuristic cards with clean borders, spacing, and linear gradients.',
    starterCode: `.demo-card {
  background: linear-gradient(140deg, #0f172a, #312e81);
  color: #f8fafc;
  padding: 28px;
  border-radius: 20px;
  border: 2px solid #38bdf8;
  text-align: center;
}`,
    challenge: 'Change the border color to emerald (#34d399) and adjust padding.',
    tip: 'Consistent padding makes text inside cards much easier to read.',
  },
  {
    id: 'py-funcs',
    language: 'python',
    title: 'Functions & Conditionals',
    level: 'Beginner',
    summary: 'Write reusable Python functions with clear if/elif/else decision logic.',
    starterCode: `def check_grade(score):
    if score >= 90:
        return "A — Awesome work!"
    elif score >= 75:
        return "B — Great job!"
    else:
        return "Keep practicing!"

for s in [95, 80, 62]:
    print(s, "->", check_grade(s))`,
    challenge: 'Add an A+ tier for scores 98 and above.',
    tip: 'Every def, if, elif, else, and for line in Python ends with a colon (:).',
  },
  {
    id: 'java-oop',
    language: 'java',
    title: 'Classes & Methods',
    level: 'Beginner',
    summary: 'Structure strongly typed Java programs with classes, fields, and a main method.',
    starterCode: `public class RobotBuddy {
    public static String status(int battery) {
        if (battery > 50) return "Ready to explore!";
        return "Charging recommended.";
    }
    public static void main(String[] args) {
        System.out.println(status(85));
    }
}`,
    challenge: 'Add a second method that greets the user by name.',
    tip: 'In Java, every statement ends with a semicolon (;) and types must be declared.',
  },
];

export function analyzeCodeLocally(language: CodingLanguage, code: string): LocalCodeAnalysis {
  const trimmed = code.trim();
  if (!trimmed) {
    return {
      summary: 'Your editor is empty. Type or load a lesson to analyze code.',
      issues: [],
      suggestions: ['Start with a starter template or beginner lesson above.'],
      detectedFeatures: [],
    };
  }

  const lines = trimmed.split('\n');
  const issues: string[] = [];
  const suggestions: string[] = [];
  const detectedFeatures: string[] = [];

  // Bracket balance check
  const pairs: Array<[string, string, string]> = [
    ['(', ')', 'parentheses'],
    ['{', '}', 'curly braces'],
    ['[', ']', 'square brackets'],
  ];
  for (const [open, close, name] of pairs) {
    let balance = 0;
    for (const ch of trimmed) {
      if (ch === open) balance += 1;
      else if (ch === close) balance -= 1;
    }
    if (balance !== 0) {
      issues.push(
        `Unbalanced ${name}: found ${Math.abs(balance)} extra "${balance > 0 ? open : close}".`,
      );
    }
  }

  if (language === 'python') {
    if (/\bdef\s+\w+\(/.test(trimmed)) detectedFeatures.push('Function definition');
    if (/\b(for|while)\s+/.test(trimmed)) detectedFeatures.push('Loop');
    if (/\b(if|elif|else)\b/.test(trimmed)) detectedFeatures.push('Conditionals');
    lines.forEach((line, idx) => {
      const s = line.trim();
      if (/^(def|if|elif|else|for|while|class)\b/.test(s) && !s.startsWith('#') && !s.endsWith(':')) {
        issues.push(`Line ${idx + 1} may be missing a colon (:) at the end.`);
      }
    });
    if (/^\t/.test(trimmed)) {
      suggestions.push('Prefer 4 spaces over tabs for consistent Python indentation.');
    }
  } else if (language === 'java') {
    if (/\bclass\s+\w+/.test(trimmed)) detectedFeatures.push('Class declaration');
    if (/static\s+void\s+main/.test(trimmed)) detectedFeatures.push('Main entry point');
    if (/System\.out\.print/.test(trimmed)) detectedFeatures.push('Console output');
    lines.forEach((line, idx) => {
      const s = line.trim();
      if (
        s.length > 0 &&
        !s.startsWith('//') &&
        !s.startsWith('/*') &&
        !s.endsWith('{') &&
        !s.endsWith('}') &&
        !s.endsWith(';') &&
        !/^(if|for|while|public|private|class|else)\b/.test(s)
      ) {
        issues.push(`Line ${idx + 1} might be missing a semicolon (;).`);
      }
    });
  } else if (language === 'javascript') {
    if (/\bfunction\b|=>/.test(trimmed)) detectedFeatures.push('Functions');
    if (/\b(for|while|\.map|\.reduce|\.forEach)\b/.test(trimmed)) detectedFeatures.push('Iteration');
    if (/console\.(log|warn|error)/.test(trimmed)) detectedFeatures.push('Console logging');
    if (/\bvar\s+/.test(trimmed)) {
      suggestions.push('Consider replacing "var" with "const" or "let" for block scoping.');
    }
    if (/==[^=]/.test(trimmed)) {
      suggestions.push('Prefer strict equality (===) over loose equality (==) to avoid type coercion bugs.');
    }
  } else if (language === 'html') {
    if (/<(header|main|section|article|nav|footer)\b/i.test(trimmed)) {
      detectedFeatures.push('Semantic HTML');
    }
    if (/<style\b/i.test(trimmed)) detectedFeatures.push('Embedded CSS');
    if (/<script\b|onclick=/i.test(trimmed)) detectedFeatures.push('Interactive JS');
    if (/<img\b(?![^>]*alt=)/i.test(trimmed)) {
      issues.push('An <img> tag is missing an alt="..." attribute for accessibility.');
    }
  } else if (language === 'css') {
    if (/display\s*:\s*(flex|grid)/i.test(trimmed)) detectedFeatures.push('Modern layout');
    if (/linear-gradient|radial-gradient/i.test(trimmed)) detectedFeatures.push('Gradients');
    if (/border-radius/i.test(trimmed)) detectedFeatures.push('Rounded corners');
  }

  const summary = `Analyzed ${lines.length} line${lines.length === 1 ? '' : 's'} of ${language.toUpperCase()} locally${
    detectedFeatures.length > 0 ? ` — found: ${detectedFeatures.join(', ')}.` : '.'
  }`;

  if (issues.length === 0) {
    suggestions.push('Basic syntax checks passed cleanly! Click Run (for JS/HTML/CSS) or Ask MAX AI for a deeper review.');
  }

  return { summary, issues, suggestions, detectedFeatures };
}
