import { Eye, EyeOff } from 'lucide-react';
import { motion } from 'motion/react';
import { useState } from 'react';

interface Props {
  name: string;
  label: string;
  autoComplete: string;
  minLength?: number;
  hint?: string;
}

export function PasswordField({ name, label, autoComplete, minLength, hint }: Props) {
  const [visible, setVisible] = useState(false);
  const hintId = hint && `${name}-hint`;
  return (
    <div className="password">
      <label htmlFor={name}>{label}</label>
      <div className="password-field">
        <input
          id={name}
          name={name}
          type={visible ? 'text' : 'password'}
          autoComplete={autoComplete}
          aria-describedby={hintId}
          required
          minLength={minLength}
          maxLength={72}
        />
        <motion.button
          type="button"
          className="icon-button"
          whileTap={{ scale: 0.8 }}
          aria-label={visible ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
          onClick={() => setVisible(!visible)}
        >
          {visible ? <EyeOff size={19} aria-hidden="true" /> : <Eye size={19} aria-hidden="true" />}
        </motion.button>
      </div>
      {hint && <small id={hintId}>{hint}</small>}
    </div>
  );
}
