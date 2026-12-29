import { ArrowRight } from 'lucide-react';
import { motion } from 'motion/react';
import { type FormEvent, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../components/Button';
import { ErrorMessage } from '../components/ErrorMessage';
import { FilePicker } from '../components/FilePicker';
import { FormatPicker } from '../components/FormatPicker';
import { api } from '../lib/api';

export function NewDocumentPage() {
  const navigate = useNavigate();
  const [title, setTitle] = useState('');
  const [instructions, setInstructions] = useState('');
  const [formats, setFormats] = useState<string[]>(['docx']);
  const [template, setTemplate] = useState<File[]>([]);
  const [sources, setSources] = useState<File[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (formats.length === 0) return setError('Choisissez au moins un type.');

    const form = new FormData();
    form.set('title', title);
    form.set('instructions', instructions);
    form.set('formats', formats.join(','));
    template.forEach((file) => form.append('template', file));
    sources.forEach((file) => form.append('sources', file));

    setBusy(true);
    setError(null);
    try {
      const created = await api.createDocument(form);
      navigate(`/documents/${created.id}`);
    } catch (cause) {
      setError((cause as Error).message);
      setBusy(false);
    }
  };

  return (
    <form className="page new-document" onSubmit={submit}>
      <div className="new-document-head">
        <h1>Quel document voulez-vous ?</h1>
        <Button type="submit" disabled={busy}>
          {busy ? 'Envoi des fichiers…' : submitLabel(formats.length)}
          {!busy && <ArrowRight size={18} aria-hidden="true" />}
        </Button>
      </div>
      <ErrorMessage message={error} />

      <div className="columns">
        <motion.section className="panel" {...appear(0)}>
          <label>
            Titre
            <input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="Facture mars, client Koné"
              required
              maxLength={150}
            />
          </label>
          <label className="grow">
            Informations à mettre dans le document
            <textarea
              value={instructions}
              onChange={(event) => setInstructions(event.target.value)}
              placeholder="Noms, dates, montants, sections, ton souhaité… Plus c'est précis, plus le document sera juste."
              required
              maxLength={15000}
              rows={6}
            />
          </label>
        </motion.section>

        <motion.section className="panel" {...appear(1)}>
          <fieldset>
            <legend>
              Modèle <span className="optional">facultatif</span>
            </legend>
            <FilePicker
              label="Ajouter un exemple à imiter"
              hint="Un seul fichier, tous types, 25 Mo max"
              files={template}
              max={1}
              onChange={setTemplate}
              onError={setError}
            />
          </fieldset>
          <fieldset>
            <legend>
              Fichiers de données <span className="optional">facultatif</span>
            </legend>
            <FilePicker
              label="Ajouter des fichiers à exploiter"
              hint="10 au maximum, tous types, 25 Mo chacun"
              files={sources}
              max={10}
              onChange={setSources}
              onError={setError}
            />
          </fieldset>
        </motion.section>
      </div>

      <motion.section className="panel" {...appear(2)}>
        <fieldset>
          <legend>Types à produire</legend>
          <FormatPicker selected={formats} onChange={setFormats} />
        </fieldset>
      </motion.section>
    </form>
  );
}

/** Les cartes apparaissent l'une après l'autre. */
const appear = (order: number) => ({
  initial: { opacity: 0, y: 14 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.3, delay: order * 0.06, ease: 'easeOut' as const },
});

const submitLabel = (count: number) =>
  count > 1 ? `Produire les ${count} fichiers` : 'Produire le document';
