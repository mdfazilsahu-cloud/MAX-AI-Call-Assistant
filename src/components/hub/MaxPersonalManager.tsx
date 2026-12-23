import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Bell, Calendar, CheckSquare, Plus, Square, Trash2 } from 'lucide-react';
import {
  computeProductivitySummary,
  getMonthCalendarDays,
  getTodayDateString,
  loadManagerState,
  saveManagerState,
} from '../../services/personalManagerData';
import type { ManagerState, ManagerTask, TaskPriority } from '../../types/ultimateHub';

type ManagerView = 'tasks' | 'calendar' | 'reminders';

const PRIORITY_STYLE: Record<TaskPriority, string> = {
  high: 'text-rose-300',
  medium: 'text-amber-300',
  low: 'text-emerald-300',
};

export function MaxPersonalManager() {
  const [state, setState] = useState<ManagerState>(() => loadManagerState());
  const [view, setView] = useState<ManagerView>('tasks');
  const [filter, setFilter] = useState<'all' | 'active' | 'completed' | 'high'>('all');

  const todayKey = getTodayDateString();
  const [selectedDate, setSelectedDate] = useState(todayKey);
  const now = new Date();
  const [calMonth, setCalMonth] = useState({ year: now.getFullYear(), month: now.getMonth() });

  // New task form
  const [taskTitle, setTaskTitle] = useState('');
  const [taskPriority, setTaskPriority] = useState<TaskPriority>('medium');
  const [taskCategory, setTaskCategory] = useState<ManagerTask['category']>('Personal');
  const [taskTime, setTaskTime] = useState('');

  // New reminder form
  const [remTitle, setRemTitle] = useState('');
  const [remDate, setRemDate] = useState(todayKey);
  const [remTime, setRemTime] = useState('09:00');

  useEffect(() => {
    saveManagerState(state);
  }, [state]);

  const summary = useMemo(
    () => computeProductivitySummary(state.tasks, todayKey),
    [state.tasks, todayKey],
  );

  const filteredTasks = useMemo(() => {
    return state.tasks
      .filter((t) => {
        if (filter === 'active') return !t.completed;
        if (filter === 'completed') return t.completed;
        if (filter === 'high') return t.priority === 'high';
        return true;
      })
      .sort((a, b) => {
        if (a.completed !== b.completed) return a.completed ? 1 : -1;
        const pOrder = { high: 0, medium: 1, low: 2 };
        return pOrder[a.priority] - pOrder[b.priority];
      });
  }, [filter, state.tasks]);

  const handleAddTask = (e: FormEvent) => {
    e.preventDefault();
    const clean = taskTitle.trim();
    if (!clean) return;
    const nextTask: ManagerTask = {
      id: `task-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: clean,
      category: taskCategory,
      priority: taskPriority,
      dueDate: selectedDate || todayKey,
      dueTime: taskTime || undefined,
      completed: false,
      reminderEnabled: Boolean(taskTime),
      createdAt: Date.now(),
    };
    setState((prev) => ({ ...prev, tasks: [nextTask, ...prev.tasks] }));
    setTaskTitle('');
    setTaskTime('');
  };

  const handleToggleTask = (id: string) => {
    setState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) =>
        t.id === id
          ? {
              ...t,
              completed: !t.completed,
              completedAt: !t.completed ? Date.now() : undefined,
            }
          : t,
      ),
    }));
  };

  const handleDeleteTask = (id: string) => {
    setState((prev) => ({ ...prev, tasks: prev.tasks.filter((t) => t.id !== id) }));
  };

  const handleAddReminder = (e: FormEvent) => {
    e.preventDefault();
    const clean = remTitle.trim();
    if (!clean) return;
    setState((prev) => ({
      ...prev,
      reminders: [
        {
          id: `rem-${Date.now()}`,
          title: clean,
          date: remDate,
          time: remTime,
          dismissed: false,
          createdAt: Date.now(),
        },
        ...prev.reminders,
      ],
    }));
    setRemTitle('');
  };

  const calendarDays = useMemo(
    () => getMonthCalendarDays(calMonth.year, calMonth.month),
    [calMonth.month, calMonth.year],
  );
  const monthLabel = new Date(calMonth.year, calMonth.month, 1).toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
  });
  const tasksForSelectedDate = state.tasks.filter((t) => t.dueDate === selectedDate);

  return (
    <div className="flex flex-col gap-4" data-testid="hub-personal-manager">
      {/* Daily Productivity Summary */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pb-3 border-b border-violet-400/20">
        <div>
          <p className="text-[11px] text-slate-400">Today’s Progress</p>
          <p className="text-xl font-bold text-white tabular-nums">{summary.completionRate}%</p>
          <div className="mt-1 h-1.5 w-full rounded-full bg-[#141A3B] overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-sky-400 to-emerald-400 transition-transform duration-300 origin-left"
              style={{ transform: `scaleX(${summary.completionRate / 100})` }}
            />
          </div>
        </div>
        <div>
          <p className="text-[11px] text-slate-400">Done Today</p>
          <p className="text-xl font-bold text-emerald-300 tabular-nums">
            {summary.completedToday}/{summary.totalToday}
          </p>
        </div>
        <div>
          <p className="text-[11px] text-slate-400">High Priority Left</p>
          <p className="text-xl font-bold text-rose-300 tabular-nums">
            {summary.highPriorityPending}
          </p>
        </div>
        <div>
          <p className="text-[11px] text-slate-400">Reminders Active</p>
          <p className="text-xl font-bold text-sky-300 tabular-nums">
            {state.reminders.filter((r) => !r.dismissed).length}
          </p>
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="flex items-center gap-1.5 p-1 rounded-xl bg-[#0A0F24] border border-violet-400/20 self-start">
        {([
          { id: 'tasks', label: 'Tasks', icon: CheckSquare },
          { id: 'calendar', label: 'Calendar', icon: Calendar },
          { id: 'reminders', label: 'Reminders', icon: Bell },
        ] as const).map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setView(tab.id)}
              className={`inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg text-xs font-semibold transition-colors ${
                view === tab.id ? 'bg-violet-600 text-white' : 'text-slate-300 hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tasks View */}
      {view === 'tasks' && (
        <div className="space-y-3">
          <form onSubmit={handleAddTask} className="rounded-2xl border border-violet-400/25 bg-[#0F1532] p-3 space-y-2.5">
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={taskTitle}
                onChange={(e) => setTaskTitle(e.target.value)}
                placeholder="Add a task for your day…"
                data-testid="manager-task-input"
                className="flex-1 min-h-[42px] rounded-xl bg-[#080C1E] border border-violet-400/25 px-3 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-sky-400"
              />
              <button
                type="submit"
                data-testid="manager-add-task"
                className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-4 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>Add Task</span>
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <select
                value={taskPriority}
                onChange={(e) => setTaskPriority(e.target.value as TaskPriority)}
                className="min-h-[34px] rounded-lg bg-[#080C1E] border border-violet-400/20 px-2 text-slate-200"
                aria-label="Task priority"
              >
                <option value="high">High priority</option>
                <option value="medium">Medium priority</option>
                <option value="low">Low priority</option>
              </select>
              <select
                value={taskCategory}
                onChange={(e) => setTaskCategory(e.target.value as ManagerTask['category'])}
                className="min-h-[34px] rounded-lg bg-[#080C1E] border border-violet-400/20 px-2 text-slate-200"
                aria-label="Task category"
              >
                <option value="Personal">Personal</option>
                <option value="Work">Work</option>
                <option value="Study">Study</option>
                <option value="Project">Project</option>
                <option value="Health">Health</option>
              </select>
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="min-h-[34px] rounded-lg bg-[#080C1E] border border-violet-400/20 px-2 text-slate-200"
                aria-label="Task due date"
              />
              <input
                type="time"
                value={taskTime}
                onChange={(e) => setTaskTime(e.target.value)}
                className="min-h-[34px] rounded-lg bg-[#080C1E] border border-violet-400/20 px-2 text-slate-200"
                aria-label="Task time"
              />
            </div>
          </form>

          {/* Filters */}
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {(['all', 'active', 'completed', 'high'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                className={`min-h-[32px] px-2.5 rounded-lg border capitalize ${
                  filter === f
                    ? 'bg-sky-600/30 border-sky-400 text-white'
                    : 'bg-[#121836] border-violet-400/15 text-slate-300'
                }`}
              >
                {f}
              </button>
            ))}
          </div>

          {/* Task list */}
          <div className="space-y-2">
            {filteredTasks.length === 0 ? (
              <p className="text-xs text-slate-400 py-6 text-center">
                No tasks match this filter yet. Add one above to get started.
              </p>
            ) : (
              filteredTasks.map((task) => (
                <div
                  key={task.id}
                  className="flex items-start justify-between gap-3 rounded-xl border border-violet-400/20 bg-[#101634] p-3"
                >
                  <button
                    type="button"
                    onClick={() => handleToggleTask(task.id)}
                    aria-label={task.completed ? `Mark "${task.title}" incomplete` : `Complete "${task.title}"`}
                    className="mt-0.5 text-violet-300 hover:text-white shrink-0"
                  >
                    {task.completed ? (
                      <CheckSquare className="w-5 h-5 text-emerald-400" />
                    ) : (
                      <Square className="w-5 h-5" />
                    )}
                  </button>
                  <div className="min-w-0 flex-1">
                    <p
                      className={`text-sm font-medium ${
                        task.completed ? 'line-through text-slate-500' : 'text-slate-100'
                      }`}
                    >
                      {task.title}
                    </p>
                    <p className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
                      <span className={`font-semibold capitalize ${PRIORITY_STYLE[task.priority]}`}>
                        {task.priority}
                      </span>
                      {' · '}
                      {task.category}
                      {' · '}
                      {task.dueDate}
                      {task.dueTime ? ` at ${task.dueTime}` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteTask(task.id)}
                    aria-label={`Delete task ${task.title}`}
                    className="p-1.5 text-slate-500 hover:text-rose-300 shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Calendar View */}
      {view === 'calendar' && (
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_280px] gap-4">
          <div className="rounded-2xl border border-violet-400/20 bg-[#0F1532] p-3.5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-bold text-white">{monthLabel}</h3>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    setCalMonth((prev) =>
                      prev.month === 0
                        ? { year: prev.year - 1, month: 11 }
                        : { year: prev.year, month: prev.month - 1 },
                    )
                  }
                  className="min-h-[32px] px-2.5 rounded-lg bg-[#141A3B] border border-violet-400/20 text-xs text-slate-200"
                >
                  Prev
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setCalMonth((prev) =>
                      prev.month === 11
                        ? { year: prev.year + 1, month: 0 }
                        : { year: prev.year, month: prev.month + 1 },
                    )
                  }
                  className="min-h-[32px] px-2.5 rounded-lg bg-[#141A3B] border border-violet-400/20 text-xs text-slate-200"
                >
                  Next
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1 text-center text-[10px] text-slate-400 font-semibold">
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                <div key={d}>{d}</div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1">
              {calendarDays.map((cell) => {
                const count = state.tasks.filter((t) => t.dueDate === cell.dateKey).length;
                const active = selectedDate === cell.dateKey;
                const isToday = cell.dateKey === todayKey;
                return (
                  <button
                    key={cell.dateKey}
                    type="button"
                    onClick={() => setSelectedDate(cell.dateKey)}
                    className={`relative min-h-[42px] rounded-lg border text-xs tabular-nums flex flex-col items-center justify-center transition-colors ${
                      active
                        ? 'bg-violet-600/40 border-violet-400 text-white font-bold'
                        : isToday
                          ? 'bg-sky-500/15 border-sky-400/45 text-sky-200'
                          : cell.inCurrentMonth
                            ? 'bg-[#121836] border-violet-400/10 text-slate-200 hover:border-violet-400/35'
                            : 'bg-[#0A0F24] border-transparent text-slate-600'
                    }`}
                  >
                    <span>{cell.day}</span>
                    {count > 0 && (
                      <span className="text-[9px] text-emerald-300 font-bold leading-none mt-0.5">
                        {count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="rounded-2xl border border-violet-400/20 bg-[#0F1532] p-3.5 space-y-2.5">
            <h4 className="font-display text-sm font-bold text-white">{selectedDate}</h4>
            {tasksForSelectedDate.length === 0 ? (
              <p className="text-xs text-slate-400">No tasks scheduled for this date.</p>
            ) : (
              tasksForSelectedDate.map((t) => (
                <div key={t.id} className="rounded-lg border border-violet-400/15 bg-[#121836] p-2.5 text-xs">
                  <p className={t.completed ? 'line-through text-slate-500' : 'text-slate-100'}>
                    {t.title}
                  </p>
                  <p className="text-[10px] text-slate-400 mt-0.5 capitalize">
                    {t.priority} · {t.dueTime || 'All day'}
                  </p>
                </div>
              ))
            )}
            <button
              type="button"
              onClick={() => setView('tasks')}
              className="w-full min-h-[36px] rounded-lg bg-violet-600/30 hover:bg-violet-600/45 border border-violet-400/40 text-xs font-medium text-white"
            >
              Add Task for {selectedDate}
            </button>
          </div>
        </div>
      )}

      {/* Reminders View */}
      {view === 'reminders' && (
        <div className="space-y-3">
          <form onSubmit={handleAddReminder} className="rounded-2xl border border-violet-400/25 bg-[#0F1532] p-3 flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={remTitle}
              onChange={(e) => setRemTitle(e.target.value)}
              placeholder="Reminder note…"
              className="flex-1 min-h-[40px] rounded-xl bg-[#080C1E] border border-violet-400/25 px-3 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-sky-400"
            />
            <input
              type="date"
              value={remDate}
              onChange={(e) => setRemDate(e.target.value)}
              className="min-h-[40px] rounded-xl bg-[#080C1E] border border-violet-400/25 px-2 text-xs text-slate-200"
            />
            <input
              type="time"
              value={remTime}
              onChange={(e) => setRemTime(e.target.value)}
              className="min-h-[40px] rounded-xl bg-[#080C1E] border border-violet-400/25 px-2 text-xs text-slate-200"
            />
            <button
              type="submit"
              className="min-h-[40px] px-4 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold shrink-0"
            >
              Save Reminder
            </button>
          </form>

          <div className="space-y-2">
            {state.reminders.map((rem) => (
              <div
                key={rem.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-violet-400/20 bg-[#101634] p-3"
              >
                <div className="min-w-0">
                  <p className={`text-sm ${rem.dismissed ? 'line-through text-slate-500' : 'text-white'}`}>
                    {rem.title}
                  </p>
                  <p className="text-[11px] text-sky-300 tabular-nums mt-0.5">
                    {rem.date} at {rem.time}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      setState((prev) => ({
                        ...prev,
                        reminders: prev.reminders.map((r) =>
                          r.id === rem.id ? { ...r, dismissed: !r.dismissed } : r,
                        ),
                      }))
                    }
                    className="text-xs text-violet-300 hover:text-white"
                  >
                    {rem.dismissed ? 'Restore' : 'Done'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setState((prev) => ({
                        ...prev,
                        reminders: prev.reminders.filter((r) => r.id !== rem.id),
                      }))
                    }
                    aria-label="Delete reminder"
                    className="p-1 text-slate-500 hover:text-rose-300"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
          <p className="text-[11px] text-slate-400">
            All tasks, calendar plans, and reminders are saved locally in your browser.
          </p>
        </div>
      )}
    </div>
  );
}
