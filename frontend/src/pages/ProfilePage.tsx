import { Check } from 'lucide-react';
import { motion } from 'motion/react';
import { type FormEvent, useState } from 'react';
import { Button } from '../components/Button';
import { ErrorMessage } from '../components/ErrorMessage';
import { IdentityFields } from '../components/IdentityFields';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { toInternational } from '../lib/phone';

export function ProfilePage() {
  const { user, setUser } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  if (!user) return null;

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const field = (name: string) => String(form.get(name) ?? '');
    setSaved(false);
    const phone = toInternational(field('phone'), field('country'));
    if (!phone) {
      setError("Ce numéro n'est pas valide pour le pays choisi.");
      event.currentTarget.querySelector<HTMLInputElement>('#phone')?.focus();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      setUser(
        await api.updateProfile({
          lastName: field('lastName'),
          firstName: field('firstName'),
          phone,
          email: field('email'),
        }),
      );
      setSaved(true);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page profile">
      <h1>Mon profil</h1>
      <form className="profile-card" onSubmit={submit} onChange={() => setSaved(false)}>
        <div className="fields">
          <IdentityFields user={user} />
        </div>
        <ErrorMessage message={error} />
        <div className="profile-actions">
          <Button type="submit" disabled={busy}>
            Enregistrer
          </Button>
          <span role="status">
            {saved && (
              <motion.span
                className="saved"
                initial={{ opacity: 0, x: -8 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.2 }}
              >
                <Check size={18} aria-hidden="true" /> Modifications enregistrées
              </motion.span>
            )}
          </span>
        </div>
      </form>
    </div>
  );
}
