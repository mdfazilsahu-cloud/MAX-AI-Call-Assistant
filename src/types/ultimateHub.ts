export type UltimateHubModuleId =
  | 'overview'
  | 'science'
  | 'manager'
  | 'world'
  | 'coding'
  | 'creative';

export type TaskPriority = 'high' | 'medium' | 'low';

export interface ManagerTask {
  id: string;
  title: string;
  category: 'Work' | 'Study' | 'Personal' | 'Health' | 'Project';
  priority: TaskPriority;
  dueDate: string; // YYYY-MM-DD
  dueTime?: string; // HH:mm
  completed: boolean;
  reminderEnabled: boolean;
  notes?: string;
  createdAt: number;
  completedAt?: number;
}

export interface ManagerReminder {
  id: string;
  title: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
  dismissed: boolean;
  createdAt: number;
}

export interface ManagerState {
  tasks: ManagerTask[];
  reminders: ManagerReminder[];
}

export type CodingLanguage = 'javascript' | 'html' | 'css' | 'python' | 'java';

export interface CodingLesson {
  id: string;
  language: CodingLanguage;
  title: string;
  level: 'Beginner' | 'Intermediate';
  summary: string;
  starterCode: string;
  challenge: string;
  tip: string;
}

export interface LocalCodeAnalysis {
  summary: string;
  issues: string[];
  suggestions: string[];
  detectedFeatures: string[];
}

export interface WorldPlace {
  id: string;
  name: string;
  country: string;
  continent: string;
  kind: 'City' | 'Landmark' | 'Country';
  lat: number;
  lon: number;
  population?: string;
  fact: string;
  highlights: string[];
  color: string;
}

export interface SolarBody {
  id: string;
  name: string;
  kind: 'Star' | 'Rocky Planet' | 'Gas Giant' | 'Ice Giant';
  radiusScale: number;
  orbitRadius: number;
  orbitSpeed: number;
  color: string;
  ring?: boolean;
  distanceFromSun: string;
  dayLength: string;
  yearLength: string;
  moons: string;
  fact: string;
}

export interface CreativeDraft {
  id: string;
  kind: 'story' | 'idea' | 'slides' | 'writing';
  title: string;
  content: string;
  createdAt: number;
}
