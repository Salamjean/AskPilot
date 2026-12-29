import { Check, FilePenLine, Gauge, Mail, Minus, Phone, Plus, UserPlus } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { type FormEvent, type ReactNode, useEffect, useState } from 'react';
import { Button } from '../../components/Button';
import { ContactLinks } from '../../components/ContactPanel';
import { ErrorMessage } from '../../components/ErrorMessage';
import { adminApi, type SiteSettings } from '../../lib/adminApi';
import { useAdminData } from '../../lib/useAdminData';

const MAX_LIMIT = 10_000;

export function SettingsPage() {
  const { data, error } = useAdminData(adminApi.settings);
  const [saved, setSaved] = useState<SiteSettings | null>(null);
  const [settings, setSettings] = useState<SiteSettings | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle');
  useEffect(() => {
    setSaved(data);
    setSettings(data);
  }, [data]);
  useEffect(() => {
    if (state !== 'saved') return;
    const timer = setTimeout(() => setState('idle'), 2500);
    return () => clearTimeout(timer);
  }, [state]);

  const change = (changes: Partial<SiteSettings>) => {
    setSettings((current) => current && { ...current, ...changes });
    setState('idle');
  };
  const cancel = () => {
    setSettings(saved);
    setSaveError(null);
  };
  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!settings) return;
    setState('saving');
    setSaveError(null);
    try {
      const result = await adminApi.updateSettings(settings);
      setSaved(result);
      setSettings(result);
      setState('saved');
    } catch (cause) {
      setSaveError((cause as Error).message);
      setState('idle');
    }
  };

  const changed =
    !!settings &&
    !!saved &&
    (Object.keys(settings) as (keyof SiteSettings)[]).some(
      // Un champ de contact vidé vaut null.
      (key) => (settings[key] === '' ? null : settings[key]) !== (saved[key] === '' ? null : saved[key]),
    );

  return (
    <div className="page admin">
      <div className="admin-head">
        <h1>Réglages du site</h1>
      </div>
      <ErrorMessage message={error?.message} />
      {settings && (
        <form className="admin-settings" onSubmit={save}>
          <fieldset className="admin-settings" disabled={state === 'saving'}>
            <div className="setting-cards">
              <SwitchCard
                icon={<UserPlus size={22} />}
                label="Inscriptions"
                hint="Permet aux visiteurs de créer un compte."
                states={['Ouvertes', 'Fermées']}
                checked={settings.signupsOpen}
                onChange={(signupsOpen) => change({ signupsOpen })}
              />
              <SwitchCard
                icon={<FilePenLine size={22} />}
                label="Rédaction de documents"
                hint="Permet d'envoyer des demandes à l'IA. Les documents existants restent toujours accessibles."
                states={['Ouverte', 'Fermée']}
                checked={settings.documentsOpen}
                onChange={(documentsOpen) => change({ documentsOpen })}
              />
              <LimitCard
                value={settings.dailyLimit}
                onChange={(dailyLimit) => change({ dailyLimit })}
              />
            </div>
            <section className="panel setting-contact">
              <div className="setting-fields">
                <div className="setting-title">
                  <span className="setting-icon" aria-hidden="true">
                    <Phone size={22} />
                  </span>
                  <div>
                    <h2>Coordonnées de contact</h2>
                    <small>Laissez un champ vide pour ne pas l'afficher.</small>
                  </div>
                </div>
                <ContactInput
                  icon={<Mail size={18} />}
                  label="Adresse e-mail"
                  type="email"
                  maxLength={190}
                  value={settings.contactEmail}
                  onChange={(contactEmail) => change({ contactEmail })}
                />
                <ContactInput
                  icon={<Phone size={18} />}
                  label="Téléphone et WhatsApp"
                  hint="Avec l'indicatif, par exemple +225."
                  type="tel"
                  maxLength={30}
                  value={settings.contactPhone}
                  onChange={(contactPhone) => change({ contactPhone })}
                />
                <ContactInput
                  icon={<Phone size={18} />}
                  label="Deuxième téléphone"
                  type="tel"
                  maxLength={30}
                  value={settings.contactPhone2}
                  onChange={(contactPhone2) => change({ contactPhone2 })}
                />
              </div>
              <div className="setting-preview">
                <h2>Ce que voient les visiteurs</h2>
                {settings.contactEmail || settings.contactPhone || settings.contactPhone2 ? (
                  <div className="site-panel">
                    <ContactLinks
                      contact={{
                        email: settings.contactEmail,
                        phone: settings.contactPhone,
                        phone2: settings.contactPhone2,
                      }}
                    />
                  </div>
                ) : (
                  <p className="muted">Seulement le formulaire de contact.</p>
                )}
                <small>Dans « Contact », sur la page de connexion.</small>
              </div>
            </section>
          </fieldset>
          <AnimatePresence>
            {(changed || state !== 'idle') && (
              <motion.div
                className="save-bar"
                initial={{ opacity: 0, y: 24 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 24 }}
                transition={{ duration: 0.2, ease: 'easeOut' }}
              >
                <ErrorMessage message={saveError} />
                {state === 'saved' ? (
                  <p role="status">
                    <Check size={20} aria-hidden="true" /> Réglages enregistrés
                  </p>
                ) : (
                  <>
                    <p role="status">Modifications non enregistrées</p>
                    <Button variant="quiet" onClick={cancel} disabled={state === 'saving'}>
                      Annuler
                    </Button>
                    <Button type="submit" disabled={state === 'saving'}>
                      Enregistrer
                    </Button>
                  </>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </form>
      )}
    </div>
  );
}

interface SwitchCardProps {
  icon: ReactNode;
  label: string;
  hint: string;
  /** Texte affiché quand c'est activé, puis désactivé. */
  states: [string, string];
  checked: boolean;
  onChange: (checked: boolean) => void;
}

function SwitchCard({ icon, label, hint, states, checked, onChange }: SwitchCardProps) {
  return (
    <motion.label
      className={`panel setting ${checked ? '' : 'setting-off'}`}
      whileTap={{ scale: 0.98 }}
    >
      <span className="setting-top">
        <span className="setting-icon" aria-hidden="true">
          {icon}
        </span>
        <input
          type="checkbox"
          role="switch"
          className="visually-hidden"
          aria-label={label}
          checked={checked}
          onChange={(event) => onChange(event.target.checked)}
        />
        <span className="switch-track" data-on={checked}>
          <motion.span layout transition={{ type: 'spring', stiffness: 600, damping: 34 }} />
        </span>
      </span>
      <strong>{label}</strong>
      <small>{hint}</small>
      <span className="setting-state" data-on={checked}>
        {states[checked ? 0 : 1]}
      </span>
    </motion.label>
  );
}

function LimitCard({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  const step = (by: number) =>
    onChange(Math.min(MAX_LIMIT, Math.max(0, (Number.isNaN(value) ? 0 : value) + by)));
  return (
    <div className="panel setting">
      <span className="setting-top">
        <span className="setting-icon" aria-hidden="true">
          <Gauge size={22} />
        </span>
        <span className="stepper">
          <button type="button" aria-label="Diminuer" disabled={value <= 0} onClick={() => step(-1)}>
            <Minus size={18} aria-hidden="true" />
          </button>
          <input
            type="number"
            aria-label="Demandes par compte et par 24 h"
            min={0}
            max={MAX_LIMIT}
            step={1}
            required
            value={Number.isNaN(value) ? '' : value}
            onChange={(event) => onChange(event.target.valueAsNumber)}
          />
          <button
            type="button"
            aria-label="Augmenter"
            disabled={value >= MAX_LIMIT}
            onClick={() => step(1)}
          >
            <Plus size={18} aria-hidden="true" />
          </button>
        </span>
      </span>
      <strong>Demandes par compte</strong>
      <small>Nouveaux documents et améliorations. Un compte peut avoir sa propre limite.</small>
      <span className="setting-state">Par période de 24 h</span>
    </div>
  );
}

interface ContactInputProps {
  icon: ReactNode;
  label: string;
  hint?: string;
  type: 'email' | 'tel';
  maxLength: number;
  value: string | null;
  onChange: (value: string) => void;
}

function ContactInput({ icon, label, hint, value, onChange, ...input }: ContactInputProps) {
  return (
    <label>
      {label}
      <span className="setting-input">
        {icon}
        <input {...input} value={value ?? ''} onChange={(event) => onChange(event.target.value)} />
      </span>
      {hint && <small>{hint}</small>}
    </label>
  );
}
