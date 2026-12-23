import { useMemo, useState } from 'react';
import {
  Download,
  Edit3,
  FileJson,
  Plus,
  Trash2,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import {
  computeExpenseSummary,
  createSuiteId,
  downloadSuiteFile,
  EXPENSE_CATEGORIES,
  getTodayDateString,
  transactionsToCsv,
} from '../../services/productivityStorage';
import type {
  ExpenseTrackerState,
  ExpenseTransaction,
  TransactionType,
} from '../../types/productivitySuite';

interface ExpenseTrackerAppProps {
  state: ExpenseTrackerState;
  onChange: (next: ExpenseTrackerState) => void;
}

export function ExpenseTrackerApp({ state, onChange }: ExpenseTrackerAppProps) {
  const [period, setPeriod] = useState<'daily' | 'weekly' | 'monthly' | 'all'>('monthly');
  const [typeFilter, setTypeFilter] = useState<'all' | TransactionType>('all');
  const [categoryFilter, setCategoryFilter] = useState('All');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [txType, setTxType] = useState<TransactionType>('expense');
  const [txAmount, setTxAmount] = useState('');
  const [txCategory, setTxCategory] = useState<string>(EXPENSE_CATEGORIES[0]);
  const [txDate, setTxDate] = useState(getTodayDateString());
  const [txDesc, setTxDesc] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const [budgetCat, setBudgetCat] = useState<string>(EXPENSE_CATEGORIES[0]);
  const [budgetAmount, setBudgetAmount] = useState('');

  const summary = useMemo(
    () => computeExpenseSummary(state.transactions, state.budgets, period),
    [state.transactions, state.budgets, period],
  );

  const visibleTransactions = useMemo(
    () =>
      summary.filtered
        .filter((tx) => (typeFilter === 'all' ? true : tx.type === typeFilter))
        .filter((tx) => (categoryFilter === 'All' ? true : tx.category === categoryFilter))
        .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt),
    [summary.filtered, typeFilter, categoryFilter],
  );

  const fmt = (n: number) => `${state.currency}${n.toFixed(2)}`;

  const resetForm = () => {
    setEditingId(null);
    setTxAmount('');
    setTxDesc('');
    setTxDate(getTodayDateString());
    setFormError(null);
  };

  const handleSaveTransaction = () => {
    const amt = Number(txAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setFormError('Please enter a valid positive amount.');
      return;
    }
    if (!txDate) {
      setFormError('Please choose a transaction date.');
      return;
    }
    setFormError(null);

    if (editingId) {
      onChange({
        ...state,
        transactions: state.transactions.map((t) =>
          t.id === editingId
            ? { ...t, type: txType, amount: amt, category: txCategory, date: txDate, description: txDesc.trim() }
            : t,
        ),
      });
    } else {
      const nextTx: ExpenseTransaction = {
        id: createSuiteId('tx'),
        type: txType,
        amount: amt,
        category: txCategory,
        date: txDate,
        description: txDesc.trim() || txCategory,
        createdAt: Date.now(),
      };
      onChange({ ...state, transactions: [nextTx, ...state.transactions] });
    }
    resetForm();
  };

  const handleStartEdit = (tx: ExpenseTransaction) => {
    setEditingId(tx.id);
    setTxType(tx.type);
    setTxAmount(String(tx.amount));
    setTxCategory(tx.category);
    setTxDate(tx.date);
    setTxDesc(tx.description);
    setFormError(null);
  };

  const handleSaveBudget = () => {
    const limit = Number(budgetAmount);
    if (!Number.isFinite(limit) || limit < 0) return;
    const nextBudgets = { ...state.budgets };
    if (limit === 0) {
      delete nextBudgets[budgetCat];
    } else {
      nextBudgets[budgetCat] = limit;
    }
    onChange({ ...state, budgets: nextBudgets });
    setBudgetAmount('');
  };

  const maxChartVal = Math.max(1, ...summary.categoryChart.map((c) => c.amount));
  const incomeBarPct =
    summary.totalIncome + summary.totalExpense > 0
      ? Math.round((summary.totalIncome / (summary.totalIncome + summary.totalExpense)) * 100)
      : 0;

  return (
    <div className="h-full overflow-y-auto p-3 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-white">Expense Tracker</h2>
          <p className="text-xs text-slate-400">
            Personal budgeting & expense analytics (not a banking or payment app).
          </p>
        </div>
        <div className="flex items-center gap-1.5 flex-wrap">
          <select
            value={state.currency}
            onChange={(e) => onChange({ ...state, currency: e.target.value })}
            aria-label="Currency symbol"
            className="rounded-lg border border-slate-700 bg-[#0D1330] px-2 py-1.5 text-xs text-white"
          >
            <option value="$">USD ($)</option>
            <option value="₹">INR (₹)</option>
            <option value="€">EUR (€)</option>
            <option value="£">GBP (£)</option>
          </select>
          <button
            type="button"
            onClick={() =>
              downloadSuiteFile(
                `max-expenses-${getTodayDateString()}.csv`,
                transactionsToCsv(state.transactions),
                'text/csv;charset=utf-8',
              )
            }
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-500/30 bg-[#12193B] hover:bg-slate-800 text-xs text-emerald-200"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV</span>
          </button>
          <button
            type="button"
            onClick={() =>
              downloadSuiteFile(
                `max-expenses-${getTodayDateString()}.json`,
                JSON.stringify(state, null, 2),
                'application/json;charset=utf-8',
              )
            }
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-cyan-500/30 bg-[#12193B] hover:bg-slate-800 text-xs text-cyan-200"
          >
            <FileJson className="w-3.5 h-3.5" />
            <span>JSON</span>
          </button>
        </div>
      </div>

      {/* Period Selector */}
      <div className="flex gap-1.5">
        {(['daily', 'weekly', 'monthly', 'all'] as const).map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => setPeriod(p)}
            className={`px-3 py-1 rounded-lg text-xs font-semibold capitalize border ${
              period === p
                ? 'bg-cyan-500/25 border-cyan-400/50 text-white'
                : 'bg-[#0D1330] border-slate-800 text-slate-400 hover:text-white'
            }`}
          >
            {p}
          </button>
        ))}
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-slate-800 bg-[#0D1330] p-3.5">
          <div className="text-[11px] text-slate-400 flex items-center gap-1">
            <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
            <span>Income</span>
          </div>
          <div className="text-xl font-bold text-emerald-300 mt-1">{fmt(summary.totalIncome)}</div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#0D1330] p-3.5">
          <div className="text-[11px] text-slate-400 flex items-center gap-1">
            <TrendingDown className="w-3.5 h-3.5 text-rose-400" />
            <span>Expenses</span>
          </div>
          <div className="text-xl font-bold text-rose-300 mt-1">{fmt(summary.totalExpense)}</div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#0D1330] p-3.5">
          <div className="text-[11px] text-slate-400 flex items-center gap-1">
            <Wallet className="w-3.5 h-3.5 text-cyan-400" />
            <span>Net Balance</span>
          </div>
          <div className={`text-xl font-bold mt-1 ${summary.balance >= 0 ? 'text-cyan-300' : 'text-rose-300'}`}>
            {fmt(summary.balance)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#0D1330] p-3.5">
          <div className="text-[11px] text-slate-400">Monthly Budget Left</div>
          <div
            className={`text-xl font-bold mt-1 ${
              summary.totalBudgetRemaining >= 0 ? 'text-violet-300' : 'text-rose-300'
            }`}
          >
            {fmt(summary.totalBudgetRemaining)}
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5">of {fmt(summary.totalBudget)} total</div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Add / Edit Transaction */}
        <div className="lg:col-span-5 rounded-xl border border-slate-800 bg-[#0D1330] p-4 space-y-3">
          <h3 className="text-sm font-bold text-white">
            {editingId ? 'Edit Transaction' : 'Add Transaction'}
          </h3>
          <div className="grid grid-cols-2 gap-1.5">
            {(['expense', 'income'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTxType(t)}
                className={`py-1.5 rounded-lg text-xs font-semibold capitalize border ${
                  txType === t
                    ? t === 'income'
                      ? 'bg-emerald-500/25 border-emerald-400/50 text-emerald-200'
                      : 'bg-rose-500/25 border-rose-400/50 text-rose-200'
                    : 'bg-[#080D21] border-slate-800 text-slate-400'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="number"
              min={0.01}
              step="0.01"
              value={txAmount}
              onChange={(e) => setTxAmount(e.target.value)}
              placeholder={`Amount (${state.currency})`}
              className="rounded-lg border border-slate-700 bg-[#080D21] px-3 py-2 text-xs text-white"
            />
            <input
              type="date"
              value={txDate}
              onChange={(e) => setTxDate(e.target.value)}
              className="rounded-lg border border-slate-700 bg-[#080D21] px-2 py-2 text-xs text-white"
            />
          </div>
          <select
            value={txCategory}
            onChange={(e) => setTxCategory(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-[#080D21] px-3 py-2 text-xs text-white"
          >
            {EXPENSE_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={txDesc}
            onChange={(e) => setTxDesc(e.target.value)}
            placeholder="Description (e.g. Groceries)"
            className="w-full rounded-lg border border-slate-700 bg-[#080D21] px-3 py-2 text-xs text-white"
          />
          {formError && <p className="text-xs text-rose-300">{formError}</p>}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleSaveTransaction}
              className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-lg bg-gradient-to-r from-cyan-500 to-violet-600 text-xs font-bold text-white"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{editingId ? 'Update' : 'Save Transaction'}</span>
            </button>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="px-3 py-2 rounded-lg border border-slate-700 text-xs text-slate-300"
              >
                Cancel
              </button>
            )}
          </div>

          {/* Monthly Budget Setup */}
          <div className="pt-3 border-t border-slate-800 space-y-2">
            <h4 className="text-xs font-bold text-violet-200">Set Monthly Category Budget</h4>
            <div className="flex gap-2">
              <select
                value={budgetCat}
                onChange={(e) => setBudgetCat(e.target.value)}
                className="flex-1 min-w-0 rounded-lg border border-slate-700 bg-[#080D21] px-2 py-1.5 text-xs text-white"
              >
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <input
                type="number"
                min={0}
                value={budgetAmount}
                onChange={(e) => setBudgetAmount(e.target.value)}
                placeholder="Limit (0=rm)"
                className="w-24 rounded-lg border border-slate-700 bg-[#080D21] px-2 py-1.5 text-xs text-white"
              />
              <button
                type="button"
                onClick={handleSaveBudget}
                className="px-3 py-1.5 rounded-lg bg-violet-500/25 border border-violet-400/40 text-xs font-semibold text-violet-100"
              >
                Set
              </button>
            </div>
          </div>
        </div>

        {/* Charts & Budget Progress */}
        <div className="lg:col-span-7 space-y-4">
          <div className="rounded-xl border border-slate-800 bg-[#0D1330] p-4 space-y-3">
            <h3 className="text-sm font-bold text-white">Spending Analytics ({period})</h3>
            <div className="space-y-1">
              <div className="flex justify-between text-[11px] text-slate-400">
                <span>Income ({incomeBarPct}%)</span>
                <span>Expenses ({100 - incomeBarPct}%)</span>
              </div>
              <div className="h-3 rounded-full bg-rose-500/50 overflow-hidden">
                <div
                  className="h-full bg-emerald-400 transition-all"
                  style={{ width: `${incomeBarPct}%` }}
                />
              </div>
            </div>

            {summary.categoryChart.length === 0 ? (
              <p className="text-xs text-slate-500 pt-2">No expenses recorded in this period.</p>
            ) : (
              <div className="space-y-2 pt-2">
                {summary.categoryChart.map((row) => (
                  <div key={row.category} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="text-slate-200">{row.category}</span>
                      <span className="font-mono text-cyan-200">
                        {fmt(row.amount)} ({row.percent}%)
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-violet-500 to-cyan-400"
                        style={{ width: `${Math.max(4, Math.round((row.amount / maxChartVal) * 100))}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-slate-800 bg-[#0D1330] p-4 space-y-2.5">
            <h3 className="text-sm font-bold text-white">Monthly Budgets & Remaining</h3>
            {summary.budgetRows.length === 0 ? (
              <p className="text-xs text-slate-500">No category budgets set yet.</p>
            ) : (
              summary.budgetRows.map((b) => (
                <div key={b.category} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-200 font-medium">{b.category}</span>
                    <span className={b.overBudget ? 'text-rose-300 font-semibold' : 'text-emerald-300'}>
                      {fmt(b.spent)} / {fmt(b.limit)} ({b.overBudget ? `Over by ${fmt(Math.abs(b.remaining))}` : `${fmt(b.remaining)} left`})
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${b.overBudget ? 'bg-rose-500' : 'bg-emerald-400'}`}
                      style={{ width: `${b.percent}%` }}
                    />
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Transaction History */}
      <div className="rounded-xl border border-slate-800 bg-[#0D1330] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-white">
            Transaction History ({visibleTransactions.length})
          </h3>
          <div className="flex gap-1.5 flex-wrap">
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as 'all' | TransactionType)}
              className="rounded-lg border border-slate-700 bg-[#080D21] px-2 py-1 text-xs text-white"
            >
              <option value="all">All types</option>
              <option value="income">Income</option>
              <option value="expense">Expense</option>
            </select>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="rounded-lg border border-slate-700 bg-[#080D21] px-2 py-1 text-xs text-white"
            >
              <option value="All">All categories</option>
              {EXPENSE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="space-y-2">
          {visibleTransactions.length === 0 ? (
            <p className="text-xs text-slate-500 text-center py-4">No transactions found.</p>
          ) : (
            visibleTransactions.map((tx) => (
              <div
                key={tx.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-[#080D21] px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-white truncate">{tx.description}</div>
                  <div className="text-[11px] text-slate-400">
                    {tx.category} · {tx.date}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className={`font-mono font-bold ${tx.type === 'income' ? 'text-emerald-300' : 'text-rose-300'}`}>
                    {tx.type === 'income' ? '+' : '-'}
                    {fmt(tx.amount)}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleStartEdit(tx)}
                    className="p-1 text-slate-400 hover:text-cyan-300"
                    aria-label="Edit transaction"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onChange({
                        ...state,
                        transactions: state.transactions.filter((t) => t.id !== tx.id),
                      })
                    }
                    className="p-1 text-slate-400 hover:text-rose-300"
                    aria-label="Delete transaction"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
