import { Eye, EyeOff } from 'lucide-react';
import { motion } from 'motion/react';
import { type FormEvent, useState } from 'react';
import { Link } from 'react-router-dom';
import { AboutCard } from '../components/AboutCard';
import { Button } from '../components/Button';
import { ErrorMessage } from '../components/ErrorMessage';
import { EmailField, IdentityFields } from '../components/IdentityFields';
import { Logo } from '../components/Logo';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { toInternational } from '../lib/phone';

type Mode = 'login' | 'register';
type Method = 'phone' | 'email';

const METHODS: { value: Method; label: string }[] = [
  { value: 'phone', label: 'Téléphone' },
  { value: 'email', label: 'E-mail' },
];

export function AuthPage({ mode }: { mode: Mode }) {
  const registering = mode === 'register';
  return (
    <main className={registering ? 'auth auth-register' : 'auth'}>
      <motion.picture
        className="auth-photo"
        initial={{ scale: 1.06 }}
        animate={{ scale: 1 }}
        transition={{ duration: 1.6, ease: 'easeOut' }}
      >
        <source media="(max-width: 760px)" srcSet="/connexion-mobile.webp" />
        <img src="/connexion.webp" alt="" fetchPriority="high" />
      </motion.picture>
      <motion.div
        className="auth-card"
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: 'easeOut' }}
      >
        <Logo />
        <h1>{registering ? 'Créer un compte' : 'Connexion'}</h1>
        <AuthForm key={mode} mode={mode} />
        <p className="auth-switch">
          {registering ? 'Déjà un compte ? ' : 'Pas encore de compte ? '}
          <Link to={registering ? '/connexion' : '/inscription'}>
            {registering ? 'Se connecter' : 'Créer un compte'}
          </Link>
        </p>
      </motion.div>
      <AboutCard />
    </main>
  );
}

function AuthForm({ mode }: { mode: Mode }) {
  const { setUser } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [method, setMethod] = useState<Method>('phone');
  const registering = mode === 'register';

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const field = (name: string) => String(form.get(name) ?? '');
    const phone = registering ? toInternational(field('phone'), field('country')) : null;
    if (registering && !phone) {
      setError("Ce numéro n'est pas valide pour le pays choisi.");
      event.currentTarget.querySelector<HTMLInputElement>('#phone')?.focus();
      return;
    }
    if (registering && field('password') !== field('confirmation')) {
      setError('Les deux mots de passe ne sont pas identiques.');
      event.currentTarget.querySelector<HTMLInputElement>('#confirmation')?.focus();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      setUser(
        phone
          ? await api.register({
              lastName: field('lastName'),
              firstName: field('firstName'),
              phone,
              email: field('email'),
              password: field('password'),
            })
          : await api.login({ identifier: field(method), password: field('password') }),
      );
    } catch (cause) {
      setError((cause as Error).message);
      setBusy(false);
    }
  };

  return (
    <motion.form
      onSubmit={submit}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.2 }}
    >
      {registering ? (
        <div className="fields">
          <IdentityFields />
          <PasswordField
            name="password"
            label="Mot de passe"
            autoComplete="new-password"
            minLength={8}
            hint="8 caractères au minimum"
          />
          <PasswordField
            name="confirmation"
            label="Confirmer le mot de passe"
            autoComplete="new-password"
          />
        </div>
      ) : (
        <>
          <MethodToggle
            value={method}
            onChange={(next) => {
              setMethod(next);
              setError(null);
            }}
          />
          <motion.div
            key={method}
            initial={{ opacity: 0, x: method === 'phone' ? -12 : 12 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
          >
            {method === 'phone' ? <PhoneField /> : <EmailField />}
          </motion.div>
          <PasswordField name="password" label="Mot de passe" autoComplete="current-password" />
        </>
      )}
      <ErrorMessage message={error} />
      <Button type="submit" disabled={busy}>
        {registering ? 'Créer mon compte' : 'Se connecter'}
      </Button>
    </motion.form>
  );
}

function MethodToggle({ value, onChange }: { value: Method; onChange: (value: Method) => void }) {
  return (
    <fieldset className="toggle">
      <legend className="visually-hidden">Se connecter avec</legend>
      {METHODS.map((method) => (
        <motion.label key={method.value} whileTap={{ scale: 0.96 }}>
          <input
            type="radio"
            name="method"
            className="visually-hidden"
            checked={value === method.value}
            onChange={() => onChange(method.value)}
          />
          {value === method.value && (
            <motion.span
              layoutId="method-marker"
              className="toggle-marker"
              transition={{ type: 'spring', stiffness: 450, damping: 34 }}
            />
          )}
          <span>{method.label}</span>
        </motion.label>
      ))}
    </fieldset>
  );
}

function PhoneField() {
  return (
    <label>
      Numéro de téléphone
      <input
        name="phone"
        type="tel"
        autoComplete="tel"
        placeholder="07 00 00 00 00"
        pattern="\s*\+?[\d\s.\(\)\-]{4,24}"
        title="Votre numéro de téléphone, avec ou sans indicatif"
        required
      />
    </label>
  );
}

interface PasswordFieldProps {
  name: string;
  label: string;
  autoComplete: string;
  minLength?: number;
  hint?: string;
}

function PasswordField({ name, label, autoComplete, minLength, hint }: PasswordFieldProps) {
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
