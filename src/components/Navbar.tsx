import { useState, useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { LogOut, LogIn, User, Menu, X, CheckSquare, ShieldCheck, LayoutGrid } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import ProfileModal from './ProfileModal';
import ThemeToggle from './ThemeToggle';

export default function Navbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  useEffect(() => {
    setIsMobileMenuOpen(false);
  }, [location.pathname]);

  const handleLogout = async () => {
    try {
      setIsMobileMenuOpen(false);
      await logout();
      navigate('/login');
    } catch (error) {
      console.error('Failed to logout:', error);
    }
  };

  const navLinkClass = (path: string) =>
    `inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors min-h-[40px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500 ${
      location.pathname === path
        ? 'bg-purple-500/10 text-purple-600 dark:text-purple-400'
        : 'text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-zinc-900 hover:text-gray-900 dark:hover:text-white'
    }`;

  return (
    <>
      <nav className="fixed top-0 left-0 right-0 z-50 bg-white/85 dark:bg-black/85 backdrop-blur-md border-b border-gray-200 dark:border-purple-500/30 px-3 sm:px-6 py-2.5 sm:py-3 transition-all duration-300">
        <div className="max-w-7xl mx-auto flex justify-between items-center gap-3">
          <Link
            to="/"
            className="flex items-center gap-2 min-w-0 shrink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500 rounded-lg py-1"
          >
            <span className="text-[8.5px] min-[420px]:text-[9.5px] sm:text-xs md:text-sm font-normal font-heading bg-gradient-to-r from-gray-900 to-purple-600 dark:from-white dark:to-purple-400 bg-clip-text text-transparent tracking-tight whitespace-nowrap">
              SOLO LEVELING SYSTEM
            </span>
          </Link>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {user ? (
              <>
                <div className="hidden md:flex items-center gap-1">
                  <Link to="/" className={navLinkClass('/')}>
                    <LayoutGrid className="w-3.5 h-3.5" />
                    Quests
                  </Link>
                  <Link to="/today" className={navLinkClass('/today')}>
                    <CheckSquare className="w-3.5 h-3.5" />
                    Today
                  </Link>
                  <Link to="/account" className={navLinkClass('/account')}>
                    <ShieldCheck className="w-3.5 h-3.5" />
                    Account
                  </Link>
                </div>

                <ThemeToggle />

                <button
                  type="button"
                  onClick={() => setIsProfileModalOpen(true)}
                  aria-label="Open profile"
                  className="relative group min-w-[40px] min-h-[40px] flex items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500 cursor-pointer"
                >
                  <div className="absolute -inset-0.5 bg-gradient-to-r from-purple-600 to-blue-600 rounded-full blur opacity-0 group-hover:opacity-75 transition duration-300" />
                  {user.photoURL ? (
                    <img
                      src={user.photoURL}
                      alt="Profile"
                      className="relative w-8 h-8 rounded-full border border-purple-500/50 object-cover"
                    />
                  ) : (
                    <div className="relative w-8 h-8 rounded-full border border-purple-500/50 bg-gray-100 dark:bg-zinc-900 flex items-center justify-center">
                      <User className="w-4 h-4 text-gray-600 dark:text-gray-300" />
                    </div>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleLogout}
                  aria-label="Sign out"
                  title="Sign out"
                  className="hidden md:flex min-w-[40px] min-h-[40px] items-center justify-center rounded-lg text-gray-500 dark:text-gray-400 hover:text-red-500 hover:bg-red-500/10 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500"
                >
                  <LogOut className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => setIsMobileMenuOpen((prev) => !prev)}
                  aria-label={isMobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
                  aria-expanded={isMobileMenuOpen}
                  className="md:hidden min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl border border-gray-200 dark:border-zinc-800 text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-zinc-900 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500"
                >
                  {isMobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
                </button>
              </>
            ) : (
              <div className="flex items-center gap-2 sm:gap-3">
                <ThemeToggle />
                <Link
                  to="/login"
                  className="min-h-[40px] bg-purple-600 hover:bg-purple-700 text-white px-4 sm:px-5 py-2 rounded-full text-xs sm:text-sm font-medium transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500"
                >
                  <LogIn className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                  Sign In
                </Link>
              </div>
            )}
          </div>
        </div>

        <AnimatePresence>
          {user && isMobileMenuOpen && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.18 }}
              className="md:hidden overflow-hidden border-t border-gray-200 dark:border-zinc-800 mt-2.5 pt-2.5"
            >
              <div className="flex flex-col gap-1 pb-1">
                <Link
                  to="/"
                  className={`min-h-[44px] px-3 py-2.5 rounded-xl text-sm font-medium flex items-center gap-2.5 ${
                    location.pathname === '/'
                      ? 'bg-purple-500/10 text-purple-600 dark:text-purple-400'
                      : 'text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-zinc-900'
                  }`}
                >
                  <LayoutGrid className="w-4 h-4" />
                  Quests
                </Link>
                <Link
                  to="/today"
                  className={`min-h-[44px] px-3 py-2.5 rounded-xl text-sm font-medium flex items-center gap-2.5 ${
                    location.pathname === '/today'
                      ? 'bg-purple-500/10 text-purple-600 dark:text-purple-400'
                      : 'text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-zinc-900'
                  }`}
                >
                  <CheckSquare className="w-4 h-4" />
                  Today's Tasks
                </Link>
                <Link
                  to="/account"
                  className={`min-h-[44px] px-3 py-2.5 rounded-xl text-sm font-medium flex items-center gap-2.5 ${
                    location.pathname === '/account'
                      ? 'bg-purple-500/10 text-purple-600 dark:text-purple-400'
                      : 'text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-zinc-900'
                  }`}
                >
                  <ShieldCheck className="w-4 h-4" />
                  Account Security
                </Link>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="min-h-[44px] px-3 py-2.5 rounded-xl text-sm font-medium flex items-center gap-2.5 text-red-600 dark:text-red-400 hover:bg-red-500/10 text-left cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  Sign Out
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </nav>

      <ProfileModal
        isOpen={isProfileModalOpen}
        onClose={() => setIsProfileModalOpen(false)}
      />
    </>
  );
}
