import { ChevronDown, LogOut, UserRound } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { User } from '../lib/api';
import { useDismiss } from '../lib/useDismiss';
import { Button } from './Button';

const MotionLink = motion.create(Link);

function initials(name: string): string {
  const words = name.split(/\s+/).filter(Boolean);
  const kept = words.length > 1 ? [words[0], words[words.length - 1]] : words;
  return kept.map((word) => word[0].toUpperCase()).join('');
}

/** Pastille du compte, qui ouvre le nom, l'e-mail, le profil et la déconnexion. */
export function AccountMenu({ user, onLogout }: { user: User; onLogout: () => void }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useDismiss(open, useCallback(() => setOpen(false), []), root, trigger);

  return (
    <div className="account" ref={root}>
      <motion.button
        ref={trigger}
        type="button"
        className="account-trigger"
        whileTap={{ scale: 0.94 }}
        aria-expanded={open}
        aria-label={`Mon compte, ${user.name}`}
        onClick={() => setOpen(!open)}
      >
        <span className="avatar">{initials(user.name)}</span>
        <span className="account-name">{user.name}</span>
        <motion.span className="account-chevron" animate={{ rotate: open ? 180 : 0 }}>
          <ChevronDown size={18} aria-hidden="true" />
        </motion.span>
      </motion.button>
      <AnimatePresence>
        {open && (
          <motion.div
            className="account-menu"
            initial={{ opacity: 0, y: -8, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.97 }}
            transition={{ duration: 0.15, ease: 'easeOut' }}
          >
            <p>
              <strong>{user.name}</strong>
              <small>{user.email}</small>
            </p>
            <MotionLink
              to="/profil"
              className="button button-quiet"
              whileTap={{ scale: 0.96 }}
              onClick={() => setOpen(false)}
            >
              <span className="button-content">
                <UserRound size={18} aria-hidden="true" /> Mon profil
              </span>
            </MotionLink>
            <Button variant="quiet" onClick={onLogout}>
              <LogOut size={18} aria-hidden="true" /> Se déconnecter
            </Button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
