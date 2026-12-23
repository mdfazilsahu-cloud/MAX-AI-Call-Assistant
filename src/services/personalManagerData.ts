import type { ManagerReminder, ManagerState, ManagerTask } from '../types/ultimateHub';

export const PERSONAL_MANAGER_STORAGE_KEY = 'max_personal_manager_v1';

export function getTodayDateString(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function createInitialManagerState(): ManagerState {
  const today = getTodayDateString();
  return {
    tasks: [
      {
        id: 'seed-1',
        title: 'Explore a physics experiment in MAX Science Lab',
        category: 'Study',
        priority: 'medium',
        dueDate: today,
        dueTime: '17:00',
        completed: false,
        reminderEnabled: false,
        createdAt: Date.now(),
      },
      {
        id: 'seed-2',
        title: 'Review today’s high-priority goals',
        category: 'Personal',
        priority: 'high',
        dueDate: today,
        dueTime: '09:30',
        completed: false,
        reminderEnabled: true,
        createdAt: Date.now(),
      },
    ],
    reminders: [
      {
        id: 'rem-seed-1',
        title: 'Daily focus check-in with MAX',
        date: today,
        time: '18:00',
        dismissed: false,
        createdAt: Date.now(),
      },
    ],
  };
}

export function loadManagerState(): ManagerState {
  if (typeof window === 'undefined' || !window.localStorage) {
    return createInitialManagerState();
  }
  try {
    const raw = window.localStorage.getItem(PERSONAL_MANAGER_STORAGE_KEY);
    if (!raw) return createInitialManagerState();
    const parsed = JSON.parse(raw) as Partial<ManagerState>;
    return {
      tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
      reminders: Array.isArray(parsed.reminders) ? parsed.reminders : [],
    };
  } catch {
    return createInitialManagerState();
  }
}

export function saveManagerState(state: ManagerState): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(PERSONAL_MANAGER_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Graceful fallback if storage quota is full
  }
}

export function computeProductivitySummary(
  tasks: ManagerTask[],
  dateKey: string = getTodayDateString(),
): {
  totalToday: number;
  completedToday: number;
  highPriorityPending: number;
  completionRate: number;
  totalAll: number;
  completedAll: number;
} {
  const todayTasks = tasks.filter((t) => t.dueDate === dateKey);
  const completedToday = todayTasks.filter((t) => t.completed).length;
  const highPriorityPending = tasks.filter((t) => t.priority === 'high' && !t.completed).length;
  const completedAll = tasks.filter((t) => t.completed).length;
  const completionRate =
    todayTasks.length > 0 ? Math.round((completedToday / todayTasks.length) * 100) : 0;

  return {
    totalToday: todayTasks.length,
    completedToday,
    highPriorityPending,
    completionRate,
    totalAll: tasks.length,
    completedAll,
  };
}

export function getMonthCalendarDays(year: number, monthIndex0: number): Array<{
  dateKey: string;
  day: number;
  inCurrentMonth: boolean;
}> {
  const firstDay = new Date(year, monthIndex0, 1);
  const startOffset = firstDay.getDay(); // 0 = Sun
  const daysInMonth = new Date(year, monthIndex0 + 1, 0).getDate();
  const prevMonthDays = new Date(year, monthIndex0, 0).getDate();

  const cells: Array<{ dateKey: string; day: number; inCurrentMonth: boolean }> = [];

  for (let i = startOffset - 1; i >= 0; i -= 1) {
    const day = prevMonthDays - i;
    const dt = new Date(year, monthIndex0 - 1, day);
    cells.push({ dateKey: getTodayDateString(dt), day, inCurrentMonth: false });
  }

  for (let day = 1; day <= daysInMonth; day += 1) {
    const dt = new Date(year, monthIndex0, day);
    cells.push({ dateKey: getTodayDateString(dt), day, inCurrentMonth: true });
  }

  const remainder = cells.length % 7;
  if (remainder > 0) {
    for (let day = 1; day <= 7 - remainder; day += 1) {
      const dt = new Date(year, monthIndex0 + 1, day);
      cells.push({ dateKey: getTodayDateString(dt), day, inCurrentMonth: false });
    }
  }

  return cells;
}

export function getUpcomingRemindersCount(reminders: ManagerReminder[]): number {
  return reminders.filter((r) => !r.dismissed).length;
}
