import { motion } from 'motion/react';
import { type FormEvent, useState } from 'react';
import { Button } from '../../components/Button';
import { ErrorMessage } from '../../components/ErrorMessage';
import { Logo } from '../../components/Logo';
import { PasswordField } from '../../components/PasswordField';
import { type Admin, adminApi } from '../../lib/adminApi';

export function AdminLoginPage({ onLogin }: { onLogin: (admin: Admin) => void }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError(null);
    try {
      onLogin(
        await adminApi.login({
          identifier: String(form.get('email')),
          password: String(form.get('password')),
        }),
      );
    } catch (cause) {
      setError((cause as Error).message);
      setBusy(false);
    }
  };

  return (
    <main className="admin-login">
      <motion.div
        className="auth-card"
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: 'easeOut' }}
      >
        <Logo />
        <h1>Administration</h1>
        <form onSubmit={submit}>
          <label>
            Adresse e-mail
            <input name="email" type="email" autoComplete="username" maxLength={190} required autoFocus />
          </label>
          <PasswordField name="password" label="Mot de passe" autoComplete="current-password" />
          <ErrorMessage message={error} />
          <Button type="submit" disabled={busy}>
            Se connecter
          </Button>
        </form>
      </motion.div>
    </main>
  );
}
