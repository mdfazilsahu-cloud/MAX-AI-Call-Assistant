import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  History,
  Play,
  Plus,
  RotateCcw,
  Trash2,
  Trophy,
  XCircle,
} from 'lucide-react';
import {
  createSuiteId,
  downloadSuiteFile,
  getTodayDateString,
  scoreQuizAttempt,
  shuffleQuizQuestions,
} from '../../services/productivityStorage';
import type {
  CustomQuiz,
  QuizAppState,
  QuizAttemptResult,
  QuizDifficulty,
  QuizQuestion,
} from '../../types/productivitySuite';

interface QuizLearningAppProps {
  state: QuizAppState;
  onChange: (next: QuizAppState) => void;
}

type QuizView = 'library' | 'editor' | 'play' | 'result' | 'history';

const DIFF_BADGE: Record<QuizDifficulty, string> = {
  easy: 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200',
  medium: 'bg-amber-500/20 border-amber-400/40 text-amber-200',
  hard: 'bg-rose-500/20 border-rose-400/40 text-rose-200',
};

export function QuizLearningApp({ state, onChange }: QuizLearningAppProps) {
  const [view, setView] = useState<QuizView>('library');

  // Editor state
  const [editingQuizId, setEditingQuizId] = useState<string | null>(null);
  const [qTitle, setQTitle] = useState('');
  const [qDesc, setQDesc] = useState('');
  const [qDiff, setQDiff] = useState<QuizDifficulty>('medium');
  const [qTimeLimit, setQTimeLimit] = useState('60');
  const [qRandomize, setQRandomize] = useState(true);
  const [qList, setQList] = useState<QuizQuestion[]>([]);
  const [draftPrompt, setDraftPrompt] = useState('');
  const [draftOptions, setDraftOptions] = useState<[string, string, string, string]>([
    '',
    '',
    '',
    '',
  ]);
  const [draftCorrect, setDraftCorrect] = useState(0);
  const [draftExplanation, setDraftExplanation] = useState('');
  const [editorError, setEditorError] = useState<string | null>(null);

  // Runner state
  const [activeQuiz, setActiveQuiz] = useState<CustomQuiz | null>(null);
  const [orderedQuestions, setOrderedQuestions] = useState<QuizQuestion[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [selectedMap, setSelectedMap] = useState<Record<string, number>>({});
  const [instantFeedbackShown, setInstantFeedbackShown] = useState(false);
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);
  const startedAtRef = useRef<number>(Date.now());
  const [lastResult, setLastResult] = useState<QuizAttemptResult | null>(null);

  const bestScorePct = useMemo(() => {
    if (state.history.length === 0) return 0;
    return Math.max(...state.history.map((h) => h.percentage));
  }, [state.history]);

  const finishQuiz = (overrideSelected?: Record<string, number>) => {
    if (!activeQuiz) return;
    const elapsed = (Date.now() - startedAtRef.current) / 1000;
    const result = scoreQuizAttempt(
      activeQuiz,
      orderedQuestions,
      overrideSelected || selectedMap,
      elapsed,
    );
    setLastResult(result);
    onChange({
      ...state,
      history: [result, ...state.history].slice(0, 50),
    });
    setView('result');
    setRemainingSeconds(null);
  };

  useEffect(() => {
    if (view !== 'play' || remainingSeconds === null) return;
    if (remainingSeconds <= 0) {
      finishQuiz();
      return;
    }
    const timer = window.setTimeout(() => {
      setRemainingSeconds((prev) => (prev !== null ? Math.max(0, prev - 1) : null));
    }, 1000);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, remainingSeconds]);

  const startNewQuizEditor = (quiz?: CustomQuiz) => {
    if (quiz) {
      setEditingQuizId(quiz.id);
      setQTitle(quiz.title);
      setQDesc(quiz.description);
      setQDiff(quiz.difficulty);
      setQTimeLimit(String(quiz.timeLimitSeconds));
      setQRandomize(quiz.randomizeOrder);
      setQList(quiz.questions.map((q) => ({ ...q, options: [...q.options] as [string, string, string, string] })));
    } else {
      setEditingQuizId(null);
      setQTitle('');
      setQDesc('');
      setQDiff('medium');
      setQTimeLimit('60');
      setQRandomize(true);
      setQList([]);
    }
    setDraftPrompt('');
    setDraftOptions(['', '', '', '']);
    setDraftCorrect(0);
    setDraftExplanation('');
    setEditorError(null);
    setView('editor');
  };

  const handleAddQuestion = () => {
    const prompt = draftPrompt.trim();
    const cleaned = draftOptions.map((o) => o.trim()) as [string, string, string, string];
    if (!prompt || cleaned.some((o) => !o)) {
      setEditorError('Enter the question and all 4 answer options before adding.');
      return;
    }
    setEditorError(null);
    setQList((prev) => [
      ...prev,
      {
        id: createSuiteId('q'),
        question: prompt,
        options: cleaned,
        correctIndex: draftCorrect,
        explanation: draftExplanation.trim() || undefined,
      },
    ]);
    setDraftPrompt('');
    setDraftOptions(['', '', '', '']);
    setDraftCorrect(0);
    setDraftExplanation('');
  };

  const handleSaveQuiz = () => {
    if (!qTitle.trim()) {
      setEditorError('Please enter a quiz title.');
      return;
    }
    if (qList.length === 0) {
      setEditorError('Add at least one question before saving the quiz.');
      return;
    }
    const now = Date.now();
    const quiz: CustomQuiz = {
      id: editingQuizId || createSuiteId('quiz'),
      title: qTitle.trim(),
      description: qDesc.trim(),
      difficulty: qDiff,
      timeLimitSeconds: Math.max(0, Math.min(3600, Number(qTimeLimit) || 0)),
      randomizeOrder: qRandomize,
      questions: qList,
      createdAt: editingQuizId
        ? state.quizzes.find((q) => q.id === editingQuizId)?.createdAt || now
        : now,
      updatedAt: now,
    };
    const nextQuizzes = editingQuizId
      ? state.quizzes.map((q) => (q.id === editingQuizId ? quiz : q))
      : [quiz, ...state.quizzes];
    onChange({ ...state, quizzes: nextQuizzes });
    setView('library');
  };

  const handleStartQuiz = (quiz: CustomQuiz) => {
    const ordered = quiz.randomizeOrder ? shuffleQuizQuestions(quiz.questions) : [...quiz.questions];
    setActiveQuiz(quiz);
    setOrderedQuestions(ordered);
    setCurrentIdx(0);
    setSelectedMap({});
    setInstantFeedbackShown(false);
    startedAtRef.current = Date.now();
    setRemainingSeconds(quiz.timeLimitSeconds > 0 ? quiz.timeLimitSeconds : null);
    setView('play');
  };

  const currentQuestion = orderedQuestions[currentIdx];

  return (
    <div className="h-full overflow-y-auto p-3 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-white">Quiz & Learning App</h2>
          <p className="text-xs text-slate-400">
            Build custom quizzes, timed mode, randomized order, instant feedback & review.
          </p>
        </div>
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => startNewQuizEditor()}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-gradient-to-r from-cyan-500 to-violet-600 text-xs font-bold text-white"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Quiz</span>
          </button>
          <button
            type="button"
            onClick={() =>
              downloadSuiteFile(
                `max-quizzes-${getTodayDateString()}.json`,
                JSON.stringify(state, null, 2),
                'application/json;charset=utf-8',
              )
            }
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-cyan-500/30 bg-[#12193B] text-xs text-cyan-200"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export</span>
          </button>
        </div>
      </div>

      {/* Sub-nav */}
      <div className="flex gap-1.5">
        <button
          type="button"
          onClick={() => setView('library')}
          className={`px-3 py-1 rounded-lg text-xs font-semibold border ${
            view === 'library'
              ? 'bg-cyan-500/25 border-cyan-400/50 text-white'
              : 'bg-[#0D1330] border-slate-800 text-slate-400'
          }`}
        >
          My Quizzes ({state.quizzes.length})
        </button>
        <button
          type="button"
          onClick={() => setView('history')}
          className={`inline-flex items-center gap-1 px-3 py-1 rounded-lg text-xs font-semibold border ${
            view === 'history'
              ? 'bg-violet-500/25 border-violet-400/50 text-white'
              : 'bg-[#0D1330] border-slate-800 text-slate-400'
          }`}
        >
          <History className="w-3.5 h-3.5" />
          <span>Results ({state.history.length})</span>
        </button>
      </div>

      {view === 'library' && (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-xl border border-slate-800 bg-[#0D1330] p-3">
              <div className="text-[11px] text-slate-400">Saved Quizzes</div>
              <div className="text-xl font-bold text-white mt-0.5">{state.quizzes.length}</div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-[#0D1330] p-3">
              <div className="text-[11px] text-slate-400">Attempts</div>
              <div className="text-xl font-bold text-cyan-300 mt-0.5">{state.history.length}</div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-[#0D1330] p-3">
              <div className="text-[11px] text-slate-400">Best Score</div>
              <div className="text-xl font-bold text-emerald-300 mt-0.5">{bestScorePct}%</div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {state.quizzes.map((quiz) => (
              <div
                key={quiz.id}
                className="rounded-xl border border-slate-800 bg-[#0D1330] p-4 flex flex-col justify-between gap-3"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-sm font-bold text-white">{quiz.title}</h3>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border capitalize ${DIFF_BADGE[quiz.difficulty]}`}>
                      {quiz.difficulty}
                    </span>
                  </div>
                  {quiz.description && (
                    <p className="text-xs text-slate-400 mt-1">{quiz.description}</p>
                  )}
                  <div className="mt-2 flex flex-wrap gap-2 text-[11px] text-slate-400">
                    <span>{quiz.questions.length} questions</span>
                    <span>· {quiz.timeLimitSeconds > 0 ? `${quiz.timeLimitSeconds}s timer` : 'Untimed'}</span>
                    <span>· {quiz.randomizeOrder ? 'Randomized' : 'Fixed order'}</span>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800">
                  <button
                    type="button"
                    onClick={() => handleStartQuiz(quiz)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/25 hover:bg-cyan-500/35 border border-cyan-400/40 text-xs font-semibold text-cyan-100"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>Start Quiz</span>
                  </button>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => startNewQuizEditor(quiz)}
                      className="p-1.5 rounded-lg border border-slate-700 text-slate-300 hover:text-white"
                      aria-label="Edit quiz"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onChange({
                          ...state,
                          quizzes: state.quizzes.filter((q) => q.id !== quiz.id),
                        })
                      }
                      className="p-1.5 rounded-lg border border-slate-700 text-slate-300 hover:text-rose-300"
                      aria-label="Delete quiz"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {view === 'editor' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-800 bg-[#0D1330] p-4 space-y-3">
            <h3 className="text-sm font-bold text-white">
              {editingQuizId ? 'Edit Custom Quiz' : 'Create Custom Quiz'}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                value={qTitle}
                onChange={(e) => setQTitle(e.target.value)}
                placeholder="Quiz title"
                className="rounded-lg border border-slate-700 bg-[#080D21] px-3 py-2 text-xs text-white"
              />
              <input
                type="text"
                value={qDesc}
                onChange={(e) => setQDesc(e.target.value)}
                placeholder="Short description"
                className="rounded-lg border border-slate-700 bg-[#080D21] px-3 py-2 text-xs text-white"
              />
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <select
                value={qDiff}
                onChange={(e) => setQDiff(e.target.value as QuizDifficulty)}
                className="rounded-lg border border-slate-700 bg-[#080D21] px-2.5 py-1.5 text-white"
              >
                <option value="easy">Easy</option>
                <option value="medium">Medium</option>
                <option value="hard">Hard</option>
              </select>
              <label className="inline-flex items-center gap-1.5 text-slate-300">
                <span>Time limit (sec, 0=off):</span>
                <input
                  type="number"
                  min={0}
                  max={3600}
                  value={qTimeLimit}
                  onChange={(e) => setQTimeLimit(e.target.value)}
                  className="w-20 rounded border border-slate-700 bg-[#080D21] px-2 py-1 text-white"
                />
              </label>
              <label className="inline-flex items-center gap-1.5 text-slate-300">
                <input
                  type="checkbox"
                  checked={qRandomize}
                  onChange={(e) => setQRandomize(e.target.checked)}
                />
                <span>Randomize order</span>
              </label>
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-[#0D1330] p-4 space-y-2.5">
            <h4 className="text-xs font-bold text-cyan-200">Add Multiple-Choice Question</h4>
            <input
              type="text"
              value={draftPrompt}
              onChange={(e) => setDraftPrompt(e.target.value)}
              placeholder="Enter question..."
              className="w-full rounded-lg border border-slate-700 bg-[#080D21] px-3 py-2 text-xs text-white"
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {draftOptions.map((opt, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="correctOpt"
                    checked={draftCorrect === idx}
                    onChange={() => setDraftCorrect(idx)}
                    aria-label={`Mark option ${idx + 1} correct`}
                  />
                  <input
                    type="text"
                    value={opt}
                    onChange={(e) => {
                      const next = [...draftOptions] as [string, string, string, string];
                      next[idx] = e.target.value;
                      setDraftOptions(next);
                    }}
                    placeholder={`Option ${idx + 1}`}
                    className="flex-1 rounded-lg border border-slate-700 bg-[#080D21] px-2.5 py-1.5 text-xs text-white"
                  />
                </div>
              ))}
            </div>
            <input
              type="text"
              value={draftExplanation}
              onChange={(e) => setDraftExplanation(e.target.value)}
              placeholder="Optional explanation for review"
              className="w-full rounded-lg border border-slate-700 bg-[#080D21] px-3 py-1.5 text-xs text-white"
            />
            {editorError && <p className="text-xs text-rose-300">{editorError}</p>}
            <button
              type="button"
              onClick={handleAddQuestion}
              className="px-3 py-1.5 rounded-lg bg-violet-500/25 border border-violet-400/40 text-xs font-semibold text-violet-100"
            >
              + Add Question
            </button>
          </div>

          {qList.length > 0 && (
            <div className="space-y-2">
              {qList.map((q, idx) => (
                <div
                  key={q.id}
                  className="flex items-start justify-between gap-2 rounded-lg border border-slate-800 bg-[#0D1330] p-3 text-xs"
                >
                  <div>
                    <div className="font-semibold text-white">
                      {idx + 1}. {q.question}
                    </div>
                    <div className="text-[11px] text-emerald-300 mt-0.5">
                      Correct: {q.options[q.correctIndex]}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setQList((prev) => prev.filter((item) => item.id !== q.id))}
                    className="text-slate-500 hover:text-rose-300"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleSaveQuiz}
              className="px-4 py-2 rounded-lg bg-gradient-to-r from-cyan-500 to-violet-600 text-xs font-bold text-white"
            >
              Save Quiz ({qList.length} Qs)
            </button>
            <button
              type="button"
              onClick={() => setView('library')}
              className="px-4 py-2 rounded-lg border border-slate-700 text-xs text-slate-300"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {view === 'play' && activeQuiz && currentQuestion && (
        <div className="max-w-2xl mx-auto rounded-2xl border border-cyan-500/30 bg-[#0D1330] p-5 space-y-4">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-cyan-300">
              Question {currentIdx + 1} of {orderedQuestions.length}
            </span>
            {remainingSeconds !== null && (
              <span className="inline-flex items-center gap-1 font-mono font-bold text-amber-300">
                <Clock className="w-3.5 h-3.5" />
                {remainingSeconds}s
              </span>
            )}
          </div>
          <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-cyan-400 to-violet-500"
              style={{ width: `${Math.round(((currentIdx + 1) / orderedQuestions.length) * 100)}%` }}
            />
          </div>
          <h3 className="text-base font-bold text-white leading-snug">{currentQuestion.question}</h3>
          <div className="space-y-2">
            {currentQuestion.options.map((opt, idx) => {
              const chosen = selectedMap[currentQuestion.id];
              const isSelected = chosen === idx;
              const isCorrect = idx === currentQuestion.correctIndex;
              let cls = 'border-slate-700 bg-[#080D21] text-slate-200 hover:border-cyan-400/60';
              if (instantFeedbackShown) {
                if (isCorrect) cls = 'border-emerald-400 bg-emerald-950/60 text-emerald-100';
                else if (isSelected) cls = 'border-rose-400 bg-rose-950/60 text-rose-100';
              } else if (isSelected) {
                cls = 'border-cyan-400 bg-cyan-950/60 text-cyan-100';
              }
              return (
                <button
                  key={idx}
                  type="button"
                  disabled={instantFeedbackShown}
                  onClick={() => {
                    setSelectedMap((prev) => ({ ...prev, [currentQuestion.id]: idx }));
                    setInstantFeedbackShown(true);
                  }}
                  className={`w-full text-left px-4 py-3 rounded-xl border text-sm font-medium transition-colors flex items-center justify-between gap-2 ${cls}`}
                >
                  <span>{opt}</span>
                  {instantFeedbackShown && isCorrect && (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  )}
                  {instantFeedbackShown && isSelected && !isCorrect && (
                    <XCircle className="w-4 h-4 text-rose-400 shrink-0" />
                  )}
                </button>
              );
            })}
          </div>
          {instantFeedbackShown && currentQuestion.explanation && (
            <div className="rounded-lg border border-cyan-500/25 bg-cyan-950/35 p-3 text-xs text-cyan-100">
              {currentQuestion.explanation}
            </div>
          )}
          <div className="flex justify-between pt-2">
            <button
              type="button"
              onClick={() => setView('library')}
              className="px-3 py-1.5 rounded-lg border border-slate-700 text-xs text-slate-300"
            >
              Exit
            </button>
            <button
              type="button"
              onClick={() => {
                if (currentIdx + 1 < orderedQuestions.length) {
                  setCurrentIdx((i) => i + 1);
                  setInstantFeedbackShown(false);
                } else {
                  finishQuiz();
                }
              }}
              className="px-4 py-2 rounded-lg bg-gradient-to-r from-cyan-500 to-violet-600 text-xs font-bold text-white"
            >
              {currentIdx + 1 < orderedQuestions.length ? 'Next Question' : 'Finish & Review'}
            </button>
          </div>
        </div>
      )}

      {view === 'result' && lastResult && (
        <div className="max-w-2xl mx-auto space-y-4">
          <div className="rounded-2xl border border-violet-500/40 bg-[#0D1330] p-5 text-center space-y-2">
            <Trophy className="w-9 h-9 text-amber-300 mx-auto" />
            <h3 className="text-lg font-bold text-white">{lastResult.quizTitle}</h3>
            <div className="text-3xl font-black text-cyan-300">
              {lastResult.score}/{lastResult.total} ({lastResult.percentage}%)
            </div>
            <p className="text-xs text-slate-400">Completed in {lastResult.durationSeconds}s</p>
            <div className="flex justify-center gap-2 pt-2">
              {activeQuiz && (
                <button
                  type="button"
                  onClick={() => handleStartQuiz(activeQuiz)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-cyan-500/25 border border-cyan-400/40 text-xs font-bold text-cyan-100"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Practice Again</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setView('library')}
                className="px-4 py-2 rounded-lg border border-slate-700 text-xs text-slate-200"
              >
                Back to Quizzes
              </button>
            </div>
          </div>

          <div className="space-y-2">
            {lastResult.answers.map((ans, idx) => (
              <div
                key={ans.questionId}
                className={`rounded-xl border p-3.5 text-xs ${
                  ans.isCorrect
                    ? 'border-emerald-500/35 bg-emerald-950/30'
                    : 'border-rose-500/35 bg-rose-950/30'
                }`}
              >
                <div className="font-bold text-white">
                  {idx + 1}. {ans.question}
                </div>
                <div className="mt-1 text-slate-300">
                  Your answer:{' '}
                  <span className={ans.isCorrect ? 'text-emerald-300 font-semibold' : 'text-rose-300 font-semibold'}>
                    {ans.selectedIndex >= 0 ? ans.options[ans.selectedIndex] : 'Unanswered'}
                  </span>
                </div>
                {!ans.isCorrect && (
                  <div className="text-emerald-300 mt-0.5">
                    Correct answer: {ans.options[ans.correctIndex]}
                  </div>
                )}
                {ans.explanation && (
                  <div className="text-slate-400 mt-1 italic">{ans.explanation}</div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {view === 'history' && (
        <div className="space-y-2">
          {state.history.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-800 p-8 text-center text-xs text-slate-500">
              No quiz attempts yet. Take a quiz to track your learning progress!
            </div>
          ) : (
            state.history.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#0D1330] p-3 text-xs"
              >
                <div>
                  <div className="font-bold text-white">{item.quizTitle}</div>
                  <div className="text-[11px] text-slate-400">
                    {new Date(item.completedAt).toLocaleString()} · {item.durationSeconds}s
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-mono font-bold text-cyan-300">
                    {item.score}/{item.total} ({item.percentage}%)
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setLastResult(item);
                      setActiveQuiz(state.quizzes.find((q) => q.id === item.quizId) || null);
                      setView('result');
                    }}
                    className="px-2.5 py-1 rounded border border-violet-400/40 bg-violet-500/20 text-violet-100"
                  >
                    Review
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
