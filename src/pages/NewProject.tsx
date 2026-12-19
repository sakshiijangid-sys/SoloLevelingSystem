import { projectWrite } from '../lib/firestoreSchemas';
import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { collection, addDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '../firebase';
import { getFriendlyFirestoreError } from '../lib/firestoreUtils';
import { motion } from 'motion/react';
import { ChevronLeft, Zap, Target, Calendar, Info, AlertCircle } from 'lucide-react';

function getLocalDateString(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export default function NewProject() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [formData, setFormData] = useState({
    name: '',
    description: '',
    startDate: getLocalDateString(),
    targetDate: '',
    goal: '',
  });

  const handleFieldChange = (field: keyof typeof formData, value: string) => {
    setError('');
    setFormData(prev => {
      const next = { ...prev, [field]: value };
      if (field === 'startDate' && next.targetDate && next.targetDate < value) {
        next.targetDate = value;
      }
      return next;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!user) {
      setError('Please sign in to start a new quest.');
      return;
    }

    const parsed = projectWrite.safeParse({
      name: formData.name.trim(),
      description: formData.description.trim(),
      goal: formData.goal.trim(),
      startDate: formData.startDate,
      targetDate: formData.targetDate,
      userId: user.uid,
      progress: 0,
      xp: 0,
      level: 1,
      status: 'active',
      createdAt: serverTimestamp(),
    });

    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || 'Please check the quest details and try again.');
      return;
    }

    setLoading(true);
    try {
      await addDoc(collection(db, 'projects'), parsed.data);
      navigate('/');
    } catch (err) {
      setError(getFriendlyFirestoreError(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-white dark:bg-black text-gray-900 dark:text-white pt-20 sm:pt-24 pb-8 sm:pb-12 px-4 sm:px-6 transition-colors duration-300">
      <div className="max-w-3xl mx-auto space-y-6 sm:space-y-8">
        <button 
          type="button"
          onClick={() => navigate(-1)}
          className="flex items-center gap-2 text-purple-600 dark:text-purple-400 hover:text-purple-800 dark:hover:text-white transition-colors font-bold uppercase tracking-widest text-[10px] sm:text-xs"
        >
          <ChevronLeft className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          Back to Dashboard
        </button>

        <div className="space-y-1 sm:space-y-2">
          <h1 className="text-sm sm:text-base md:text-xl font-normal font-heading uppercase tracking-wide bg-gradient-to-r from-gray-900 via-purple-600 to-purple-500 dark:from-white dark:to-purple-500 bg-clip-text text-transparent leading-relaxed">
            Start a New Quest
          </h1>
          <p className="text-gray-600 dark:text-gray-400 font-sans text-xs sm:text-sm tracking-wide">
            Enter the details for your new quest.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5 sm:space-y-6 bg-white dark:bg-gray-900/40 border border-gray-200 dark:border-purple-500/20 p-5 sm:p-8 rounded-2xl sm:rounded-3xl backdrop-blur-sm shadow-xl dark:shadow-[0_0_30px_rgba(168,85,247,0.1)] transition-colors">
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs sm:text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="space-y-3 sm:space-y-4">
            <div className="space-y-1.5 sm:space-y-2">
              <label htmlFor="quest-name" className="text-[10px] sm:text-xs font-bold text-purple-600 dark:text-purple-400 uppercase tracking-widest flex items-center gap-2">
                <Zap className="w-2.5 h-2.5 sm:w-3 sm:h-3" /> Quest Name
              </label>
              <input
                id="quest-name"
                required
                maxLength={100}
                type="text"
                placeholder="e.g., Master React.js"
                className="w-full bg-gray-50 dark:bg-black/50 border border-gray-200 dark:border-purple-500/30 rounded-lg sm:rounded-xl px-3 sm:px-4 py-2 sm:py-3 text-sm sm:text-base text-gray-900 dark:text-white focus:border-purple-500 focus:ring-1 focus:ring-purple-500 outline-none transition-all"
                value={formData.name}
                onChange={(e) => handleFieldChange('name', e.target.value)}
              />
            </div>

            <div className="space-y-1.5 sm:space-y-2">
              <label htmlFor="quest-description" className="text-[10px] sm:text-xs font-bold text-purple-600 dark:text-purple-400 uppercase tracking-widest flex items-center gap-2">
                <Info className="w-2.5 h-2.5 sm:w-3 sm:h-3" /> Description
              </label>
              <textarea
                id="quest-description"
                rows={3}
                maxLength={2000}
                placeholder="Write a short description..."
                className="w-full bg-gray-50 dark:bg-black/50 border border-gray-200 dark:border-purple-500/30 rounded-lg sm:rounded-xl px-3 sm:px-4 py-2 sm:py-3 text-sm sm:text-base text-gray-900 dark:text-white focus:border-purple-500 focus:ring-1 focus:ring-purple-500 outline-none transition-all"
                value={formData.description}
                onChange={(e) => handleFieldChange('description', e.target.value)}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6">
              <div className="space-y-1.5 sm:space-y-2">
                <label htmlFor="quest-start-date" className="text-[10px] sm:text-xs font-bold text-purple-600 dark:text-purple-400 uppercase tracking-widest flex items-center gap-2">
                  <Calendar className="w-2.5 h-2.5 sm:w-3 sm:h-3" /> Start Date
                </label>
                <input
                  id="quest-start-date"
                  required
                  type="date"
                  className="w-full bg-gray-50 dark:bg-black/50 border border-gray-200 dark:border-purple-500/30 rounded-lg sm:rounded-xl px-3 sm:px-4 py-2 sm:py-3 text-sm sm:text-base text-gray-900 dark:text-white focus:border-purple-500 focus:ring-1 focus:ring-purple-500 outline-none transition-all"
                  value={formData.startDate}
                  onChange={(e) => handleFieldChange('startDate', e.target.value)}
                />
              </div>
              <div className="space-y-1.5 sm:space-y-2">
                <label htmlFor="quest-target-date" className="text-[10px] sm:text-xs font-bold text-purple-600 dark:text-purple-400 uppercase tracking-widest flex items-center gap-2">
                  <Calendar className="w-2.5 h-2.5 sm:w-3 sm:h-3" /> Target Date
                </label>
                <input
                  id="quest-target-date"
                  required
                  type="date"
                  min={formData.startDate || undefined}
                  className="w-full bg-gray-50 dark:bg-black/50 border border-gray-200 dark:border-purple-500/30 rounded-lg sm:rounded-xl px-3 sm:px-4 py-2 sm:py-3 text-sm sm:text-base text-gray-900 dark:text-white focus:border-purple-500 focus:ring-1 focus:ring-purple-500 outline-none transition-all"
                  value={formData.targetDate}
                  onChange={(e) => handleFieldChange('targetDate', e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-1.5 sm:space-y-2">
              <label htmlFor="quest-goal" className="text-[10px] sm:text-xs font-bold text-purple-600 dark:text-purple-400 uppercase tracking-widest flex items-center gap-2">
                <Target className="w-2.5 h-2.5 sm:w-3 sm:h-3" /> Main Quest
              </label>
              <input
                id="quest-goal"
                required
                maxLength={500}
                type="text"
                placeholder="e.g., Land a Senior Developer job"
                className="w-full bg-gray-50 dark:bg-black/50 border border-gray-200 dark:border-purple-500/30 rounded-lg sm:rounded-xl px-3 sm:px-4 py-2 sm:py-3 text-sm sm:text-base text-gray-900 dark:text-white focus:border-purple-500 focus:ring-1 focus:ring-purple-500 outline-none transition-all"
                value={formData.goal}
                onChange={(e) => handleFieldChange('goal', e.target.value)}
              />
            </div>
          </div>

          <motion.button
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
            disabled={loading}
            type="submit"
            className="w-full bg-purple-600 hover:bg-purple-700 text-white py-3 sm:py-4 rounded-lg sm:rounded-xl font-black text-sm uppercase tracking-widest shadow-[0_0_20px_rgba(168,85,247,0.3)] hover:shadow-[0_0_30px_rgba(168,85,247,0.5)] transition-all disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading ? 'SAVING...' : 'START QUEST'}
          </motion.button>
        </form>
      </div>
    </div>
  );
}
