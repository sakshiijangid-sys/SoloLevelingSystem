import { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Flame, X, Check, ArrowRight } from 'lucide-react';
import { useDailyBonus, calculateDailyBonusXP } from '../contexts/DailyBonusContext';
import { useAuth } from '../contexts/AuthContext';
import { cn } from '../lib/utils';
import { playDailyBonusSound } from '../lib/soundEffects';

export default function DailyBonusModal() {
  const { user } = useAuth();
  const { bonusStatus, showModal, setShowModal, claimBonus } = useDailyBonus();

  const streak = bonusStatus.streak || 1;
  const activeDayIndex = (streak - 1) % 7;
  const [selectedDayIndex, setSelectedDayIndex] = useState<number>(activeDayIndex);

  useEffect(() => {
    setSelectedDayIndex((streak - 1) % 7);
  }, [streak, showModal]);

  useEffect(() => {
    if (showModal && user?.uid) {
      playDailyBonusSound();
    }
  }, [showModal, user?.uid]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && showModal) {
        setShowModal(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showModal, setShowModal]);

  const streakDays = useMemo(() => {
    return Array.from({ length: 7 }).map((_, idx) => {
      const dayNum = idx + 1;
      const xpValue = calculateDailyBonusXP(dayNum);
      const isClaimed = idx < activeDayIndex;
      const isCurrentToday = idx === activeDayIndex;
      const isUpcoming = idx > activeDayIndex;
      const isMilestone = dayNum === 7;

      return {
        day: dayNum,
        xp: xpValue,
        isClaimed,
        isCurrentToday,
        isUpcoming,
        isMilestone,
      };
    });
  }, [activeDayIndex]);

  if (!user || !user.uid) {
    return null;
  }

  const todayXP = bonusStatus.todayBonusXP || calculateDailyBonusXP(streak);
  const selectedDay = streakDays[selectedDayIndex] || streakDays[activeDayIndex];

  return (
    <AnimatePresence>
      {showModal && (
        <div
          id="solo-daily-bonus-overlay"
          className="fixed inset-0 z-[110] flex items-center justify-center p-4 sm:p-6 overflow-y-auto"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={() => setShowModal(false)}
            className="fixed inset-0 bg-black/75 backdrop-blur-sm"
          />

          <motion.div
            initial={{ scale: 0.95, opacity: 0, y: 12 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.96, opacity: 0, y: 8 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-20 w-full max-w-md my-auto"
          >
            <div className="relative bg-white dark:bg-zinc-950 border border-gray-200 dark:border-zinc-800/80 rounded-2xl p-5 sm:p-6 text-gray-900 dark:text-white shadow-2xl overflow-hidden">
              <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-purple-500/80 via-indigo-500/40 to-transparent" />

              <div className="flex items-center justify-between gap-4 mb-5">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-purple-500 animate-pulse" />
                  <span className="text-[11px] font-mono font-semibold uppercase tracking-widest text-gray-500 dark:text-zinc-400">
                    Daily Bonus
                  </span>
                </div>
                <button
                  id="btn-close-daily-bonus"
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-gray-500 dark:text-zinc-400 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-zinc-800/60 transition-colors cursor-pointer"
                  aria-label="Close daily bonus modal"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex flex-wrap items-baseline justify-between gap-3 mb-5">
                <div>
                  <div className="text-4xl sm:text-5xl font-black tracking-tight font-mono text-gray-900 dark:text-white">
                    +{selectedDay.isCurrentToday ? todayXP : selectedDay.xp}
                    <span className="text-xl sm:text-2xl font-bold text-purple-600 dark:text-purple-400 ml-1.5 font-sans">XP</span>
                  </div>
                  <p className="text-xs text-gray-500 dark:text-zinc-400 mt-1">
                    {selectedDay.isCurrentToday
                      ? "Today's reward added to your hunter profile."
                      : selectedDay.isClaimed
                        ? `Day ${selectedDay.day} reward already claimed.`
                        : `Day ${selectedDay.day} upcoming streak reward.`}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-amber-500/10 border border-amber-500/25 text-xs font-mono text-amber-600 dark:text-amber-400 shrink-0">
                  <Flame className="w-3.5 h-3.5 shrink-0" />
                  <span className="font-bold">
                    {streak} {streak === 1 ? 'day' : 'days'}
                  </span>
                </div>
              </div>

              <div className="space-y-2 mb-6">
                <div className="flex items-center justify-between text-[10px] font-mono text-gray-500 dark:text-zinc-400 uppercase tracking-wider">
                  <span>7-Day Streak</span>
                  <span>Day {activeDayIndex + 1} of 7</span>
                </div>

                <div className="grid grid-cols-4 sm:grid-cols-7 gap-1.5">
                  {streakDays.map((d, idx) => (
                    <button
                      key={d.day}
                      type="button"
                      onClick={() => setSelectedDayIndex(idx)}
                      aria-pressed={selectedDayIndex === idx}
                      className={cn(
                        'flex flex-col items-center justify-between py-2 px-1 rounded-xl border text-center transition-colors min-h-[58px] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500',
                        selectedDayIndex === idx
                          ? 'ring-2 ring-purple-500/60'
                          : '',
                        d.isCurrentToday
                          ? 'bg-purple-500/15 dark:bg-purple-950/40 border-purple-500/80 text-purple-900 dark:text-white'
                          : d.isClaimed
                            ? 'bg-gray-100 dark:bg-zinc-900/60 border-gray-200 dark:border-zinc-800 text-gray-500 dark:text-zinc-400'
                            : 'bg-gray-50 dark:bg-zinc-900/20 border-gray-200 dark:border-zinc-800/40 text-gray-500 dark:text-zinc-500'
                      )}
                    >
                      <span className="text-[9px] font-mono font-medium">D{d.day}</span>
                      {d.isClaimed ? (
                        <Check className="w-3.5 h-3.5 text-emerald-500" />
                      ) : (
                        <span
                          className={cn(
                            'text-[10px] font-mono font-bold',
                            d.isCurrentToday ? 'text-purple-700 dark:text-purple-300' : 'text-gray-500 dark:text-zinc-500'
                          )}
                        >
                          +{d.xp}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </div>

              <button
                id="btn-claim-daily-bonus"
                type="button"
                onClick={claimBonus}
                className="w-full min-h-[44px] py-2.5 px-4 bg-purple-600 hover:bg-purple-700 active:bg-purple-800 text-white font-semibold text-sm rounded-xl transition-colors flex items-center justify-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500"
              >
                <span>Continue</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
