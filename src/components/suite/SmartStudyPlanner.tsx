import { useMemo, useState } from 'react';
import {
  Bell,
  BellOff,
  Calendar,
  CheckCircle2,
  Circle,
  Clock,
  Download,
  Plus,
  Trash2,
  Trophy,
} from 'lucide-react';
import {
  calculateSessionMinutes,
  computeStudyProgress,
  createSuiteId,
  DAY_LABELS,
  downloadSuiteFile,
  getTodayDateString,
} from '../../services/productivityStorage';
import type {
  StudyPlannerState,
  StudyPriority,
} from '../../types/productivitySuite';

interface SmartStudyPlannerProps {
  state: StudyPlannerState;
  onChange: (next: StudyPlannerState) => void;
}

type StudySection = 'overview' | 'topics' | 'timetable' | 'exams';

const SUBJECT_COLORS = ['#38bdf8', '#a78bfa', '#34d399', '#f59e0b', '#fb7185', '#22d3ee'];

const PRIORITY_BADGE: Record<StudyPriority, string> = {
  high: 'bg-rose-500/20 text-rose-200 border-rose-400/40',
  medium: 'bg-amber-500/20 text-amber-200 border-amber-400/40',
  low: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40',
};

export function SmartStudyPlanner({ state, onChange }: SmartStudyPlannerProps) {
  const [section, setSection] = useState<StudySection>('overview');
  const [reminderStatus, setReminderStatus] = useState<string | null>(null);

  // Subject form
  const [newSubjectName, setNewSubjectName] = useState('');

  // Topic form
  const [topicTitle, setTopicTitle] = useState('');
  const [topicSubjectId, setTopicSubjectId] = useState(state.subjects[0]?.id || '');
  const [topicPriority, setTopicPriority] = useState<StudyPriority>('medium');
  const [topicMinutes, setTopicMinutes] = useState('45');
  const [topicFilter, setTopicFilter] = useState<'all' | 'pending' | 'completed'>('all');

  // Session form
  const [sessTitle, setSessTitle] = useState('');
  const [sessSubjectId, setSessSubjectId] = useState(state.subjects[0]?.id || '');
  const [sessDay, setSessDay] = useState<number>(new Date().getDay());
  const [sessStart, setSessStart] = useState('18:00');
  const [sessEnd, setSessEnd] = useState('19:00');

  // Exam form
  const [examTitle, setExamTitle] = useState('');
  const [examSubjectId, setExamSubjectId] = useState(state.subjects[0]?.id || '');
  const [examDate, setExamDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 14);
    return getTodayDateString(d);
  });
  const [examPriority, setExamPriority] = useState<StudyPriority>('high');
  const [examNotes, setExamNotes] = useState('');

  const todayKey = getTodayDateString();
  const progress = useMemo(() => computeStudyProgress(state, todayKey), [state, todayKey]);

  const subjectMap = useMemo(
    () => new Map(state.subjects.map((s) => [s.id, s])),
    [state.subjects],
  );

  const filteredTopics = useMemo(() => {
    const priorityRank: Record<StudyPriority, number> = { high: 0, medium: 1, low: 2 };
    return state.topics
      .filter((t) => {
        if (topicFilter === 'pending') return !t.completed;
        if (topicFilter === 'completed') return t.completed;
        return true;
      })
      .sort((a, b) => {
        if (a.completed !== b.completed) return a.completed ? 1 : -1;
        return priorityRank[a.priority] - priorityRank[b.priority];
      });
  }, [state.topics, topicFilter]);

  const handleAddSubject = () => {
    const name = newSubjectName.trim();
    if (!name) return;
    const color = SUBJECT_COLORS[state.subjects.length % SUBJECT_COLORS.length];
    const nextSubject = { id: createSuiteId('subj'), name, color };
    onChange({ ...state, subjects: [...state.subjects, nextSubject] });
    setNewSubjectName('');
    if (!topicSubjectId) setTopicSubjectId(nextSubject.id);
    if (!sessSubjectId) setSessSubjectId(nextSubject.id);
    if (!examSubjectId) setExamSubjectId(nextSubject.id);
  };

  const handleDeleteSubject = (id: string) => {
    onChange({
      ...state,
      subjects: state.subjects.filter((s) => s.id !== id),
      topics: state.topics.filter((t) => t.subjectId !== id),
      sessions: state.sessions.filter((s) => s.subjectId !== id),
      exams: state.exams.filter((e) => e.subjectId !== id),
    });
  };

  const handleAddTopic = () => {
    const title = topicTitle.trim();
    const subjectId = topicSubjectId || state.subjects[0]?.id;
    if (!title || !subjectId) return;
    const mins = Math.max(5, Math.min(600, Number(topicMinutes) || 30));
    onChange({
      ...state,
      topics: [
        {
          id: createSuiteId('top'),
          subjectId,
          title,
          priority: topicPriority,
          estimatedMinutes: mins,
          completed: false,
          createdAt: Date.now(),
        },
        ...state.topics,
      ],
    });
    setTopicTitle('');
  };

  const handleToggleTopic = (topicId: string) => {
    const target = state.topics.find((t) => t.id === topicId);
    if (!target) return;
    const nextCompleted = !target.completed;
    const delta = nextCompleted ? target.estimatedMinutes : -target.estimatedMinutes;
    const nextLogged = Math.max(0, (state.studyLogByDate[todayKey] || 0) + delta);
    onChange({
      ...state,
      topics: state.topics.map((t) =>
        t.id === topicId
          ? { ...t, completed: nextCompleted, completedAt: nextCompleted ? Date.now() : undefined }
          : t,
      ),
      studyLogByDate: { ...state.studyLogByDate, [todayKey]: nextLogged },
    });
  };

  const handleAddSession = () => {
    const title = sessTitle.trim();
    const subjectId = sessSubjectId || state.subjects[0]?.id;
    if (!title || !subjectId || calculateSessionMinutes(sessStart, sessEnd) <= 0) return;
    onChange({
      ...state,
      sessions: [
        ...state.sessions,
        {
          id: createSuiteId('sess'),
          subjectId,
          title,
          dayOfWeek: sessDay,
          startTime: sessStart,
          endTime: sessEnd,
          completed: false,
        },
      ],
    });
    setSessTitle('');
  };

  const handleToggleSession = (id: string) => {
    const target = state.sessions.find((s) => s.id === id);
    if (!target) return;
    const nextCompleted = !target.completed;
    const duration = calculateSessionMinutes(target.startTime, target.endTime);
    const nextLogged = Math.max(
      0,
      (state.studyLogByDate[todayKey] || 0) + (nextCompleted ? duration : -duration),
    );
    onChange({
      ...state,
      sessions: state.sessions.map((s) => (s.id === id ? { ...s, completed: nextCompleted } : s)),
      studyLogByDate: { ...state.studyLogByDate, [todayKey]: nextLogged },
    });
  };

  const handleAddExam = () => {
    const title = examTitle.trim();
    const subjectId = examSubjectId || state.subjects[0]?.id;
    if (!title || !subjectId || !examDate) return;
    onChange({
      ...state,
      exams: [
        ...state.exams,
        {
          id: createSuiteId('exam'),
          subjectId,
          title,
          examDate,
          priority: examPriority,
          notes: examNotes.trim() || undefined,
        },
      ],
    });
    setExamTitle('');
    setExamNotes('');
  };

  const handleToggleReminders = async () => {
    if (state.remindersEnabled) {
      onChange({ ...state, remindersEnabled: false });
      setReminderStatus('Study reminders turned off.');
      return;
    }
    if (typeof window === 'undefined' || !('Notification' in window)) {
      onChange({ ...state, remindersEnabled: true });
      setReminderStatus(
        'In-app reminders enabled. Browser push notifications are unsupported in this device/browser.',
      );
      return;
    }
    if (Notification.permission === 'granted') {
      onChange({ ...state, remindersEnabled: true });
      setReminderStatus('Browser notifications enabled while this app is open.');
      return;
    }
    try {
      const perm = await Notification.requestPermission();
      onChange({ ...state, remindersEnabled: perm === 'granted' });
      setReminderStatus(
        perm === 'granted'
          ? 'Browser notifications enabled! Upcoming exams will trigger reminders while open.'
          : 'Notification permission was denied. In-app exam countdowns remain active.',
      );
    } catch {
      setReminderStatus('Could not request notification permission in this context.');
    }
  };

  const handleLogQuickStudy = (minutes: number) => {
    const nextLogged = Math.max(0, (state.studyLogByDate[todayKey] || 0) + minutes);
    onChange({
      ...state,
      studyLogByDate: { ...state.studyLogByDate, [todayKey]: nextLogged },
    });
  };

  const handleExport = () => {
    downloadSuiteFile(
      `max-study-planner-${todayKey}.json`,
      JSON.stringify(state, null, 2),
      'application/json;charset=utf-8',
    );
  };

  return (
    <div className="h-full overflow-y-auto p-3 sm:p-5 space-y-4">
      {/* Header & Section Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-white">Smart Study Planner</h2>
          <p className="text-xs text-slate-400">
            Subjects, priority topics, weekly timetable, exam countdowns & daily goals.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void handleToggleReminders()}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium ${
              state.remindersEnabled
                ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200'
                : 'bg-[#12193B] border-slate-700 text-slate-300 hover:text-white'
            }`}
          >
            {state.remindersEnabled ? <Bell className="w-3.5 h-3.5" /> : <BellOff className="w-3.5 h-3.5" />}
            <span>Reminders</span>
          </button>
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-cyan-500/30 bg-[#12193B] hover:bg-slate-800 text-xs text-cyan-200"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export</span>
          </button>
        </div>
      </div>

      {reminderStatus && (
        <div className="rounded-lg border border-cyan-500/30 bg-cyan-950/40 px-3 py-2 text-xs text-cyan-200">
          {reminderStatus}
        </div>
      )}

      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {([
          { id: 'overview', label: 'Overview' },
          { id: 'topics', label: `Topics (${state.topics.length})` },
          { id: 'timetable', label: `Timetable (${state.sessions.length})` },
          { id: 'exams', label: `Exams (${progress.upcomingExams.length})` },
        ] as const).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setSection(tab.id)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap border transition-colors ${
              section === tab.id
                ? 'bg-violet-500/25 border-violet-400/50 text-white'
                : 'bg-[#0D1330] border-slate-800 text-slate-400 hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {section === 'overview' && (
        <div className="space-y-4">
          {/* KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-xl border border-slate-800 bg-[#0D1330] p-3.5">
              <div className="text-[11px] text-slate-400">Topics Completed</div>
              <div className="text-2xl font-bold text-white mt-1">
                {progress.completedTopics}/{progress.totalTopics}
              </div>
              <div className="mt-2 h-1.5 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-cyan-400 to-violet-500"
                  style={{ width: `${progress.completionRate}%` }}
                />
              </div>
              <div className="text-[10px] text-cyan-300 mt-1">{progress.completionRate}% complete</div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#0D1330] p-3.5">
              <div className="text-[11px] text-slate-400">Today&apos;s Study Goal</div>
              <div className="text-2xl font-bold text-white mt-1">
                {progress.todayMinutes}m
              </div>
              <div className="mt-2 h-1.5 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-emerald-400 to-cyan-400"
                  style={{ width: `${progress.goalRate}%` }}
                />
              </div>
              <div className="text-[10px] text-emerald-300 mt-1">
                Goal: {state.dailyGoalMinutes}m ({progress.goalRate}%)
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#0D1330] p-3.5">
              <div className="text-[11px] text-slate-400">High Priority Pending</div>
              <div className="text-2xl font-bold text-rose-300 mt-1">
                {progress.highPriorityPending}
              </div>
              <div className="text-[10px] text-slate-400 mt-2">
                {progress.pendingTopics} total topics remaining
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#0D1330] p-3.5">
              <div className="text-[11px] text-slate-400">Next Exam</div>
              <div className="text-2xl font-bold text-amber-300 mt-1">
                {progress.upcomingExams[0]
                  ? progress.upcomingExams[0].daysLeft === 0
                    ? 'Today'
                    : `${progress.upcomingExams[0].daysLeft}d`
                  : 'None'}
              </div>
              <div className="text-[10px] text-slate-400 mt-2 truncate">
                {progress.upcomingExams[0]?.title || 'Add an exam date'}
              </div>
            </div>
          </div>

          {/* Daily Goal Adjuster + Subjects */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-xl border border-slate-800 bg-[#0D1330] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
                  <Trophy className="w-4 h-4 text-emerald-300" />
                  <span>Daily Goal & Quick Log</span>
                </h3>
                <div className="flex items-center gap-1.5 text-xs">
                  <span className="text-slate-400">Goal (min):</span>
                  <input
                    type="number"
                    min={15}
                    max={720}
                    step={15}
                    value={state.dailyGoalMinutes}
                    onChange={(e) =>
                      onChange({
                        ...state,
                        dailyGoalMinutes: Math.max(15, Math.min(720, Number(e.target.value) || 60)),
                      })
                    }
                    className="w-16 rounded border border-slate-700 bg-[#080D21] px-2 py-1 text-white"
                  />
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {[15, 30, 45, 60].map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => handleLogQuickStudy(m)}
                    className="px-3 py-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/15 hover:bg-emerald-500/25 text-xs font-semibold text-emerald-200"
                  >
                    + {m} min studied
                  </button>
                ))}
              </div>
              <div className="pt-2 border-t border-slate-800">
                <h4 className="text-xs font-semibold text-slate-300 mb-2">Upcoming Exams</h4>
                {progress.upcomingExams.length === 0 ? (
                  <p className="text-xs text-slate-500">No upcoming exams scheduled.</p>
                ) : (
                  <div className="space-y-2">
                    {progress.upcomingExams.slice(0, 3).map((ex) => (
                      <div
                        key={ex.id}
                        className="flex items-center justify-between gap-2 rounded-lg bg-[#080D21] border border-slate-800 px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-white truncate">{ex.title}</div>
                          <div className="text-[11px] text-slate-400">
                            {subjectMap.get(ex.subjectId)?.name || 'Subject'} · {ex.examDate}
                          </div>
                        </div>
                        <span className="shrink-0 px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-200 font-bold text-[11px]">
                          {ex.daysLeft === 0 ? 'Today' : `${ex.daysLeft} days`}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#0D1330] p-4 space-y-3">
              <h3 className="text-sm font-bold text-white">Subjects ({state.subjects.length})</h3>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newSubjectName}
                  onChange={(e) => setNewSubjectName(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleAddSubject()}
                  placeholder="Add subject (e.g. Biology, History)"
                  className="flex-1 min-w-0 rounded-lg border border-slate-700 bg-[#080D21] px-3 py-1.5 text-xs text-white focus:outline-none focus:border-cyan-400"
                />
                <button
                  type="button"
                  onClick={handleAddSubject}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-cyan-500/25 hover:bg-cyan-500/35 border border-cyan-400/40 text-xs font-semibold text-cyan-100"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add</span>
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {state.subjects.map((subj) => (
                  <div
                    key={subj.id}
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-700/80 bg-[#080D21] px-2.5 py-1.5 text-xs text-white"
                  >
                    <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: subj.color }} />
                    <span>{subj.name}</span>
                    <button
                      type="button"
                      onClick={() => handleDeleteSubject(subj.id)}
                      className="text-slate-500 hover:text-rose-300"
                      aria-label={`Delete subject ${subj.name}`}
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {section === 'topics' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-800 bg-[#0D1330] p-4 space-y-3">
            <h3 className="text-sm font-bold text-white">Add Study Topic</h3>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
              <input
                type="text"
                value={topicTitle}
                onChange={(e) => setTopicTitle(e.target.value)}
                placeholder="Topic title (e.g. Newton's Laws)"
                className="sm:col-span-5 rounded-lg border border-slate-700 bg-[#080D21] px-3 py-2 text-xs text-white"
              />
              <select
                value={topicSubjectId || state.subjects[0]?.id || ''}
                onChange={(e) => setTopicSubjectId(e.target.value)}
                className="sm:col-span-3 rounded-lg border border-slate-700 bg-[#080D21] px-2.5 py-2 text-xs text-white"
              >
                {state.subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <select
                value={topicPriority}
                onChange={(e) => setTopicPriority(e.target.value as StudyPriority)}
                className="sm:col-span-2 rounded-lg border border-slate-700 bg-[#080D21] px-2.5 py-2 text-xs text-white"
              >
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
              <input
                type="number"
                min={5}
                max={600}
                value={topicMinutes}
                onChange={(e) => setTopicMinutes(e.target.value)}
                placeholder="Min"
                className="sm:col-span-1 rounded-lg border border-slate-700 bg-[#080D21] px-2 py-2 text-xs text-white"
              />
              <button
                type="button"
                onClick={handleAddTopic}
                className="sm:col-span-1 rounded-lg bg-cyan-500/25 hover:bg-cyan-500/35 border border-cyan-400/40 py-2 text-xs font-semibold text-cyan-100"
              >
                Add
              </button>
            </div>
          </div>

          <div className="flex gap-1.5">
            {(['all', 'pending', 'completed'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setTopicFilter(f)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold capitalize border ${
                  topicFilter === f
                    ? 'bg-cyan-500/20 border-cyan-400/40 text-cyan-200'
                    : 'bg-[#0D1330] border-slate-800 text-slate-400'
                }`}
              >
                {f}
              </button>
            ))}
          </div>

          <div className="space-y-2">
            {filteredTopics.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-800 p-6 text-center text-xs text-slate-500">
                No topics match this filter.
              </div>
            ) : (
              filteredTopics.map((topic) => {
                const subj = subjectMap.get(topic.subjectId);
                return (
                  <div
                    key={topic.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#0D1330] px-3.5 py-2.5"
                  >
                    <button
                      type="button"
                      onClick={() => handleToggleTopic(topic.id)}
                      className="flex items-center gap-3 min-w-0 flex-1 text-left"
                    >
                      {topic.completed ? (
                        <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                      ) : (
                        <Circle className="w-5 h-5 text-slate-500 shrink-0" />
                      )}
                      <div className="min-w-0">
                        <div
                          className={`text-sm font-medium truncate ${
                            topic.completed ? 'line-through text-slate-500' : 'text-white'
                          }`}
                        >
                          {topic.title}
                        </div>
                        <div className="text-[11px] text-slate-400 flex items-center gap-2">
                          <span>{subj?.name || 'General'}</span>
                          <span>· {topic.estimatedMinutes} min</span>
                        </div>
                      </div>
                    </button>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border capitalize ${PRIORITY_BADGE[topic.priority]}`}>
                      {topic.priority}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onChange({ ...state, topics: state.topics.filter((t) => t.id !== topic.id) })
                      }
                      className="text-slate-500 hover:text-rose-300"
                      aria-label="Delete topic"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {section === 'timetable' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-800 bg-[#0D1330] p-4 space-y-3">
            <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
              <Clock className="w-4 h-4 text-cyan-300" />
              <span>Schedule Study Session</span>
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
              <input
                type="text"
                value={sessTitle}
                onChange={(e) => setSessTitle(e.target.value)}
                placeholder="Session title"
                className="sm:col-span-4 rounded-lg border border-slate-700 bg-[#080D21] px-3 py-2 text-xs text-white"
              />
              <select
                value={sessSubjectId || state.subjects[0]?.id || ''}
                onChange={(e) => setSessSubjectId(e.target.value)}
                className="sm:col-span-2 rounded-lg border border-slate-700 bg-[#080D21] px-2 py-2 text-xs text-white"
              >
                {state.subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <select
                value={sessDay}
                onChange={(e) => setSessDay(Number(e.target.value))}
                className="sm:col-span-2 rounded-lg border border-slate-700 bg-[#080D21] px-2 py-2 text-xs text-white"
              >
                {DAY_LABELS.map((lbl, idx) => (
                  <option key={lbl} value={idx}>
                    {lbl}
                  </option>
                ))}
              </select>
              <input
                type="time"
                value={sessStart}
                onChange={(e) => setSessStart(e.target.value)}
                className="sm:col-span-1.5 rounded-lg border border-slate-700 bg-[#080D21] px-1.5 py-2 text-xs text-white"
              />
              <input
                type="time"
                value={sessEnd}
                onChange={(e) => setSessEnd(e.target.value)}
                className="sm:col-span-1.5 rounded-lg border border-slate-700 bg-[#080D21] px-1.5 py-2 text-xs text-white"
              />
              <button
                type="button"
                onClick={handleAddSession}
                className="sm:col-span-1 rounded-lg bg-violet-500/25 hover:bg-violet-500/35 border border-violet-400/40 py-2 text-xs font-semibold text-violet-100"
              >
                Add
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {DAY_LABELS.map((day, dayIdx) => {
              const daySessions = state.sessions
                .filter((s) => s.dayOfWeek === dayIdx)
                .sort((a, b) => a.startTime.localeCompare(b.startTime));
              return (
                <div key={day} className="rounded-xl border border-slate-800 bg-[#0D1330] p-3">
                  <div className="text-xs font-bold text-cyan-300 mb-2 flex items-center justify-between">
                    <span>{day}</span>
                    <span className="text-[10px] text-slate-500">{daySessions.length} sessions</span>
                  </div>
                  {daySessions.length === 0 ? (
                    <p className="text-[11px] text-slate-600">No sessions scheduled</p>
                  ) : (
                    <div className="space-y-2">
                      {daySessions.map((sess) => (
                        <div
                          key={sess.id}
                          className="flex items-start justify-between gap-2 rounded-lg border border-slate-800 bg-[#080D21] p-2 text-xs"
                        >
                          <button
                            type="button"
                            onClick={() => handleToggleSession(sess.id)}
                            className="flex items-start gap-2 text-left min-w-0"
                          >
                            {sess.completed ? (
                              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                            ) : (
                              <Circle className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                            )}
                            <div className="min-w-0">
                              <div className={`font-semibold truncate ${sess.completed ? 'line-through text-slate-500' : 'text-white'}`}>
                                {sess.title}
                              </div>
                              <div className="text-[10px] text-slate-400">
                                {sess.startTime}–{sess.endTime} · {subjectMap.get(sess.subjectId)?.name || 'Subject'}
                              </div>
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onChange({ ...state, sessions: state.sessions.filter((s) => s.id !== sess.id) })
                            }
                            className="text-slate-500 hover:text-rose-300"
                            aria-label="Delete session"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {section === 'exams' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-800 bg-[#0D1330] p-4 space-y-3">
            <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
              <Calendar className="w-4 h-4 text-amber-300" />
              <span>Add Exam Countdown</span>
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
              <input
                type="text"
                value={examTitle}
                onChange={(e) => setExamTitle(e.target.value)}
                placeholder="Exam title"
                className="sm:col-span-4 rounded-lg border border-slate-700 bg-[#080D21] px-3 py-2 text-xs text-white"
              />
              <select
                value={examSubjectId || state.subjects[0]?.id || ''}
                onChange={(e) => setExamSubjectId(e.target.value)}
                className="sm:col-span-3 rounded-lg border border-slate-700 bg-[#080D21] px-2 py-2 text-xs text-white"
              >
                {state.subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <input
                type="date"
                value={examDate}
                onChange={(e) => setExamDate(e.target.value)}
                className="sm:col-span-2 rounded-lg border border-slate-700 bg-[#080D21] px-2 py-2 text-xs text-white"
              />
              <select
                value={examPriority}
                onChange={(e) => setExamPriority(e.target.value as StudyPriority)}
                className="sm:col-span-2 rounded-lg border border-slate-700 bg-[#080D21] px-2 py-2 text-xs text-white"
              >
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
              <button
                type="button"
                onClick={handleAddExam}
                className="sm:col-span-1 rounded-lg bg-amber-500/25 hover:bg-amber-500/35 border border-amber-400/40 py-2 text-xs font-semibold text-amber-100"
              >
                Add
              </button>
            </div>
            <input
              type="text"
              value={examNotes}
              onChange={(e) => setExamNotes(e.target.value)}
              placeholder="Optional exam notes or syllabus focus"
              className="w-full rounded-lg border border-slate-700 bg-[#080D21] px-3 py-1.5 text-xs text-white"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {state.exams.map((ex) => {
              const countdown = progress.upcomingExams.find((u) => u.id === ex.id);
              const daysLeft = countdown ? countdown.daysLeft : -1;
              return (
                <div
                  key={ex.id}
                  className="rounded-xl border border-slate-800 bg-[#0D1330] p-4 flex items-start justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h4 className="text-sm font-bold text-white">{ex.title}</h4>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border capitalize ${PRIORITY_BADGE[ex.priority]}`}>
                        {ex.priority}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 mt-1">
                      {subjectMap.get(ex.subjectId)?.name || 'Subject'} · {ex.examDate}
                    </p>
                    {ex.notes && <p className="text-[11px] text-slate-300 mt-1.5">{ex.notes}</p>}
                  </div>
                  <div className="flex flex-col items-end gap-2 shrink-0">
                    <span className="px-2.5 py-1 rounded-lg bg-amber-500/20 border border-amber-400/40 text-amber-200 text-xs font-bold">
                      {daysLeft < 0 ? 'Past' : daysLeft === 0 ? 'Today!' : `${daysLeft}d left`}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onChange({ ...state, exams: state.exams.filter((e) => e.id !== ex.id) })
                      }
                      className="text-slate-500 hover:text-rose-300"
                      aria-label="Delete exam"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
