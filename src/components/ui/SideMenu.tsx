import React from 'react';
import { Menu, X, Sparkles, Mic2 } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import { Button } from './Button';
import { useVoiceCVStore } from '../../store/useVoiceCVStore';

interface SideMenuProps {
  isOpen: boolean;
  setIsOpen: (open: boolean) => void;
  user?: { name: string } | null;
  onLogout?: () => void;
}

export function SideMenu({ isOpen, setIsOpen, user, onLogout }: SideMenuProps) {
  const navigate = useLocation();
  const store = useVoiceCVStore();
  const assets = store.assets;

  const navLinks = [
    { label: 'Record', href: '/record', icon: 'Sparkles' },
    { label: 'Import', href: '/import' },
    { label: 'ATS Optimizer', href: '/ats-optimizer' },
    { label: 'Cover Letter', href: '/cover-letter' },
    { label: 'Career Path', href: '/career-path' },
    { label: 'Profiles', href: '/profiles' },
    { label: 'Vault', href: '/vault' },
    { label: 'Themes', href: '/themes' },
    { label: 'Settings', href: '/settings' },
  ];

  const userProfile = assets?.name ? `${assets.name.split(' ')[0]}` : 'User';

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.aside
          className="fixed inset-0 z-[99] bg-black/80 flex flex-col items-center pt-20"
          aria-label="Side navigation"
          initial={{ opacity: 0, x: -20 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -20 }}
          transition={{ type: "spring", damping: 20, stiffness: 150 }}
        >
          <div className="flex flex-col gap-4 w-full max-w-md px-4 py-8">
            {/* Close button */}
            <motion.button
              onClick={() => setIsOpen(false)}
              aria-label="Close side menu"
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.8 }}
              className="absolute top-4 right-4 rounded-full bg-[var(--surface)] p-2 text-[var(--muted)] hover:text-[var(--text)] transition-colors"
            >
              <X size={24} />
            </motion.button>

            {/* Logo */}
            <motion.div
              initial={{ opacity: 0, y: -20 }}
              animate={{ opacity: 1, y: 0 }}
              className="text-center mb-8"
            >
              <Mic2 size={40} className="text-[var(--accent)] mb-3" />
              <h2 className="font-display font-bold text-2xl text-[var(--text)]">VoiceCV</h2>
              <p className="text-[var(--muted)] text-sm">Career Engine</p>
            </motion.div>

            {/* Navigation links with staggered animation */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ type: "spring", damping: 15, stiffness: 120 }}
              className="space-y-2"
            >
              {navLinks.map((link, idx) => (
                <motion.div
                  key={link.href}
                  whileHover={{ backgroundColor: 'var(--accent-soft)' }}
                  whileTap={{ scale: 0.98 }}
                  className="rounded-xl"
                >
                  <Link
                    to={link.href}
                    className={`block rounded-xl px-4 py-3 text-sm font-bold transition-colors ${
                      navigate.pathname === link.href
                        ? 'bg-[var(--accent-soft)] text-[var(--text)]'
                        : 'text-[var(--muted)] hover:bg-[var(--surface)] hover:text-[var(--text)]'
                    }`}
                    aria-current={navigate.pathname === link.href ? 'page' : undefined}
                  >
                    <Sparkles size={12} className="mr-2 align-middle" />
                    {link.label}
                  </Link>
                </motion.div>
              ))}
            </motion.div>

            {/* Staggered user profile section */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ type: "spring", damping: 15, stiffness: 120 }}
              className="pt-6 border-t border-[var(--border)] flex flex-col gap-3"
            >
              <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[var(--muted)]">Profile</p>
              <p className="font-medium text-[var(--text)]">{userProfile}</p>

              {onLogout ? (
                <motion.div
                  initial={{ opacity: 0, y: -10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                >
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={onLogout}
                    className="w-full rounded-lg py-2"
                  >
                    Log out
                  </Button>
                </motion.div>
              ) : null}
            </motion.div>
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
