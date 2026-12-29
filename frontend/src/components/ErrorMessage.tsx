import { CircleAlert } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';

export function ErrorMessage({ message }: { message: string | null | undefined }) {
  return (
    <div role="alert">
      <AnimatePresence mode="wait">
        {message && (
          <motion.p
            key={message}
            className="error"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
          >
            <CircleAlert size={18} aria-hidden="true" /> {message}
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}
