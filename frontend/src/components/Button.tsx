import { type HTMLMotionProps, motion } from 'motion/react';
import { type PointerEvent, type ReactNode, useState } from 'react';

interface Props extends HTMLMotionProps<'button'> {
  variant?: 'primary' | 'quiet' | 'danger';
  children: ReactNode;
}

/** Bouton avec enfoncement et onde plate partant du point cliqué. */
export function Button({ variant = 'primary', className = '', children, ...props }: Props) {
  const [waves, setWaves] = useState<{ id: number; x: number; y: number }[]>([]);

  const addWave = (event: PointerEvent<HTMLButtonElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const wave = { id: event.timeStamp, x: event.clientX - box.left, y: event.clientY - box.top };
    setWaves((current) => [...current, wave]);
  };

  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.96 }}
      transition={{ type: 'spring', stiffness: 600, damping: 22 }}
      className={`button button-${variant} ${className}`}
      onPointerDown={addWave}
      {...props}
    >
      {waves.map(({ id, x, y }) => (
        <span
          key={id}
          className="wave"
          style={{ left: x, top: y }}
          onAnimationEnd={() => setWaves((current) => current.filter((wave) => wave.id !== id))}
        />
      ))}
      <span className="button-content">{children}</span>
    </motion.button>
  );
}
