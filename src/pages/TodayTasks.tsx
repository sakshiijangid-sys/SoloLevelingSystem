import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { format } from 'date-fns';
import { collectionGroup, onSnapshot, query, where } from 'firebase/firestore';
import { ArrowLeft, ArrowUpRight, CheckCircle2, Circle, Search, Loader2, Calendar, Bell } from 'lucide-react';
import { db } from '../firebase';
import { useAuth } from '../contexts/AuthContext';
import type { DailyTask } from '../types';

type TaskFilter = 'all' | 'pending' | 'completed';

export default function TodayTasks() {
  const { user } = useAuth();
  const [tasks, setTasks] = useState<DailyTask[]>();
  const [error, setError] = useState(false);
  const [filter, setFilter] = useState<TaskFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    if (!user) return;
    const today = format(new Date(), 'yyyy-MM-dd');
    const ownTasks = query(collectionGroup(db, 'dailyTasks'), where('userId', '==', user.uid));
    return onSnapshot(
      ownTasks,
      (snapshot) => {
        setError(false);
        setTasks(
          snapshot.docs
            .map((doc) => ({ id: doc.id, ...doc.data() }) as DailyTask)
            .filter((task) => task.date === today)
        );
      },
      () => setError(true)
    );
  }, [user?.uid]);

  const counts = useMemo(() => {
    const list = tasks || [];
    const completed = list.filter((t) => t.completed).length;
    return {
      all: list.length,
      completed,
      pending: list.length - completed,
      percent: list.length > 0 ? Math.round((completed / list.length) * 100) : 0,
    };
  }, [tasks]);

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return (tasks || []).filter((task) => {
      if (filter === 'pending' && task.completed) return false;
      if (filter === 'completed' && !task.completed) return false;
      if (q && !task.text.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [tasks, filter, searchQuery]);

  return (
    <main className="min-h-screen bg-white dark:bg-black text-gray-900 dark:text-white pt-24 sm:pt-28 pb-16 px-4 sm:px-6 transition-colors duration-300">
      <div className="mx-auto max-w-2xl space-y-6">
        <div className="space-y-2 border-b border-gray-200 dark:border-zinc-800 pb-5">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-mono uppercase tracking-wider text-purple-600 dark:text-purple-400 hover:underline min-h-[32px]"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Dashboard
          </Link>
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
            <h1 className="text-xl sm:text-2xl font-heading text-gray-900 dark:text-white">
              Today's Tasks
            </h1>
            <div className="flex flex-wrap items-center gap-3">
              <p className="inline-flex items-center gap-1.5 text-xs font-mono text-gray-500 dark:text-gray-400">
                <Calendar className="w-3.5 h-3.5" />
                {format(new Date(), 'MMMM d, yyyy')}
              </p>
              <Link
                to="/account"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-purple-600 dark:text-purple-400 hover:underline min-h-[32px]"
              >
                <Bell className="w-3.5 h-3.5" />
                Reminder Alerts
              </Link>
            </div>
          </div>

          {tasks && tasks.length > 0 && (
            <div className="pt-3 space-y-1.5">
              <div className="flex items-center justify-between text-xs font-mono text-gray-600 dark:text-gray-400">
                <span>
                  {counts.completed} of {counts.all} completed
                </span>
                <span>{counts.percent}%</span>
              </div>
              <div className="w-full h-2 rounded-full bg-gray-100 dark:bg-zinc-900 overflow-hidden">
                <div
                  className="h-full bg-purple-600 dark:bg-purple-500 transition-all duration-300"
                  style={{ width: `${counts.percent}%` }}
                />
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <div
            role="tablist"
            aria-label="Filter tasks"
            className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-gray-100 dark:bg-zinc-900 border border-gray-200 dark:border-zinc-800 shrink-0"
          >
            {(['all', 'pending', 'completed'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={filter === tab}
                onClick={() => setFilter(tab)}
                className={`min-h-[40px] px-3 rounded-lg text-xs font-semibold capitalize transition-colors whitespace-nowrap cursor-pointer ${
                  filter === tab
                    ? 'bg-white dark:bg-zinc-800 text-gray-900 dark:text-white shadow-xs'
                    : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white'
                }`}
              >
                {tab} ({counts[tab]})
              </button>
            ))}
          </div>

          <div className="relative flex-1">
            <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search today's tasks..."
              className="w-full min-h-[48px] pl-10 pr-4 py-2 rounded-xl bg-gray-50 dark:bg-zinc-900 border border-gray-200 dark:border-zinc-800 text-sm text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-purple-500"
            />
          </div>
        </div>

        {error ? (
          <div
            role="alert"
            className="p-4 rounded-2xl border border-red-500/25 bg-red-500/10 text-red-700 dark:text-red-300 text-sm"
          >
            Tasks could not be loaded. Refresh the page or check your connection.
          </div>
        ) : !tasks ? (
          <div role="status" className="py-12 flex items-center justify-center gap-2 text-sm text-gray-500 dark:text-gray-400">
            <Loader2 className="w-4 h-4 animate-spin text-purple-500" />
            Loading tasks...
          </div>
        ) : filteredTasks.length === 0 ? (
          <div className="py-12 px-4 text-center rounded-2xl border border-dashed border-gray-200 dark:border-zinc-800 bg-gray-50/50 dark:bg-zinc-950/40 space-y-2">
            <p className="text-sm font-medium text-gray-600 dark:text-gray-400">
              {tasks.length === 0
                ? 'No tasks scheduled for today.'
                : 'No tasks match your current filter.'}
            </p>
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-purple-600 dark:text-purple-400 hover:underline min-h-[40px]"
            >
              Open Quests Dashboard
              <ArrowUpRight className="w-4 h-4" />
            </Link>
          </div>
        ) : (
          <ul className="space-y-2.5">
            {filteredTasks.map((task) => (
              <li key={`${task.projectId}/${task.id}`}>
                <Link
                  to={`/project/${task.projectId}`}
                  className="group flex items-center justify-between gap-3 p-4 rounded-2xl border border-gray-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 hover:border-purple-500/50 transition-colors min-h-[56px]"
                >
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    {task.completed ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0 mt-0.5" />
                    ) : (
                      <Circle className="w-5 h-5 text-gray-400 dark:text-zinc-600 shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0 flex-1">
                      <p
                        className={`text-sm sm:text-base font-medium break-words ${
                          task.completed
                            ? 'line-through text-gray-400 dark:text-zinc-500'
                            : 'text-gray-900 dark:text-white'
                        }`}
                      >
                        {task.text}
                      </p>
                      <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                        {task.completed ? 'Completed' : 'Pending'}
                      </p>
                    </div>
                  </div>
                  <ArrowUpRight className="w-4 h-4 text-gray-400 group-hover:text-purple-500 shrink-0 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </main>
  );
}
