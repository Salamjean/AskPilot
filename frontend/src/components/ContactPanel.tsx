import { Check, Mail, MessageCircle, Phone } from 'lucide-react';
import { motion } from 'motion/react';
import { type FormEvent, useEffect, useState } from 'react';
import { api, type Contact, type ContactMessage } from '../lib/api';
import { whatsappUrl } from '../lib/phone';
import { Button } from './Button';
import { ErrorMessage } from './ErrorMessage';

export const EMPTY_MESSAGE: ContactMessage = { name: '', replyTo: '', content: '' };

interface Props {
  /** Gardé par la barre : fermer le panneau par erreur n'efface pas le message. */
  draft: ContactMessage;
  onDraft: (draft: ContactMessage) => void;
}

export function ContactPanel({ draft, onDraft }: Props) {
  const [contact, setContact] = useState<Contact | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle');

  useEffect(() => {
    // Sans coordonnées, le formulaire reste utilisable.
    api.contact().then(setContact, () => {});
  }, []);

  const change = (changes: Partial<ContactMessage>) => onDraft({ ...draft, ...changes });
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setState('sending');
    setError(null);
    try {
      await api.sendContact(draft);
      onDraft(EMPTY_MESSAGE);
      setState('sent');
    } catch (cause) {
      setError((cause as Error).message);
      setState('idle');
    }
  };

  return (
    <>
      <h2>Nous contacter</h2>
      {contact && <ContactLinks contact={contact} />}
      {state === 'sent' ? (
        <motion.p
          className="contact-sent"
          role="status"
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
        >
          <Check size={20} aria-hidden="true" /> Message envoyé. Nous vous répondrons bientôt.
        </motion.p>
      ) : (
        <form onSubmit={submit}>
          <label>
            Nom
            <input
              autoComplete="name"
              maxLength={100}
              required
              value={draft.name}
              onChange={(event) => change({ name: event.target.value })}
            />
          </label>
          <label>
            E-mail ou téléphone
            <input
              maxLength={190}
              required
              value={draft.replyTo}
              onChange={(event) => change({ replyTo: event.target.value })}
            />
          </label>
          <label className="contact-message">
            Message
            <textarea
              rows={3}
              maxLength={3000}
              required
              value={draft.content}
              onChange={(event) => change({ content: event.target.value })}
            />
          </label>
          <ErrorMessage message={error} />
          <Button type="submit" disabled={state === 'sending'}>
            Envoyer
          </Button>
        </form>
      )}
    </>
  );
}

/** Bouton WhatsApp, téléphones et e-mail ; ce qui est vide n'apparaît pas. */
export function ContactLinks({ contact }: { contact: Contact }) {
  return (
    <>
      {contact.phone && (
        <motion.a
          className="contact-whatsapp"
          href={whatsappUrl(contact.phone)}
          target="_blank"
          rel="noreferrer"
          whileTap={{ scale: 0.96 }}
        >
          <MessageCircle size={20} aria-hidden="true" /> Écrire sur WhatsApp
        </motion.a>
      )}
      <div className="contact-links">
        {[contact.phone, contact.phone2].map(
          (phone) =>
            phone && (
              <a key={phone} href={`tel:${phone.replace(/[^\d+]/g, '')}`}>
                <Phone size={17} aria-hidden="true" /> {phone}
              </a>
            ),
        )}
        {contact.email && (
          <a href={`mailto:${contact.email}`} className="contact-email">
            <Mail size={17} aria-hidden="true" /> {contact.email}
          </a>
        )}
      </div>
    </>
  );
}
