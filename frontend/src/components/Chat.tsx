import { Paperclip, SendHorizontal, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { type DragEvent, type FormEvent, type KeyboardEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import type { Doc, Message } from '../lib/api';
import { addFiles, keyOf } from '../lib/files';
import { isRunning } from '../lib/format';
import { ErrorMessage } from './ErrorMessage';
import { FileList } from './FileList';
import { Sheet } from './Sheet';

const MAX_FILES = 10;

interface Props {
  doc: Doc;
  onSend: (content: string, files: File[]) => Promise<void>;
  /** Pièces jointes de la demande de départ. */
  children?: ReactNode;
}

/** Conversation avec l'IA : la demande de départ, sa réponse, puis les améliorations. */
export function Chat({ doc, onSend, children }: Props) {
  const [text, setText] = useState('');
  const [attached, setAttached] = useState<File[]>([]);
  const [over, setOver] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const messages = doc.messages ?? [];
  const working = isRunning(doc);
  const blocked = working || sending || (!text.trim() && attached.length === 0);

  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [messages.length, working]);

  const send = async () => {
    if (blocked) return;
    setSending(true);
    setError(null);
    try {
      await onSend(text.trim() || defaultText(attached.length), attached);
      setText('');
      setAttached([]);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setSending(false);
    }
  };

  const attach = (list: globalThis.FileList | null) => {
    if (!list?.length) return;
    const result = addFiles(attached, list, MAX_FILES);
    setAttached(result.files);
    setError(result.error);
  };
  const dragOver = (event: DragEvent) => {
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    setOver(true);
  };
  const drop = (event: DragEvent) => {
    event.preventDefault();
    setOver(false);
    attach(event.dataTransfer.files);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void send();
  };
  const sendOnEnter = (event: KeyboardEvent) => {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    void send();
  };

  return (
    <section
      className="chat"
      aria-label="Conversation avec l'IA"
      onDragOver={dragOver}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false);
      }}
      onDrop={drop}
    >
      <div className="chat-list" ref={list} role="log">
        <Bubble role="user">
          {doc.instructions}
          {children}
        </Bubble>
        {doc.summary && <Bubble role="assistant">{doc.summary}</Bubble>}
        {messages.map((message) => (
          <Bubble key={message.id} role={message.role}>
            {message.content}
            <FileList files={doc.files.filter((file) => file.messageId === message.id)} />
          </Bubble>
        ))}
        {working && (
          <Bubble role="assistant">
            <span className="typing">
              {[0, 1, 2].map((dot) => (
                <motion.span
                  key={dot}
                  animate={{ y: [0, -5, 0] }}
                  transition={{ duration: 0.8, delay: dot * 0.15, repeat: Infinity }}
                />
              ))}
            </span>
            L'IA travaille sur votre message. Cela peut prendre quelques minutes.
          </Bubble>
        )}
      </div>
      <ErrorMessage message={error} />
      <AnimatePresence>
        {over && (
          <motion.p
            className="chat-drop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.12 }}
          >
            <Paperclip size={26} aria-hidden="true" /> Déposez vos fichiers ici
          </motion.p>
        )}
      </AnimatePresence>
      <form className="chat-form" onSubmit={submit}>
        {attached.length > 0 && (
          <ul className="chat-files" aria-label="Fichiers à joindre">
            <AnimatePresence>
              {attached.map((file) => (
                <motion.li
                  key={keyOf(file)}
                  layout
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.9 }}
                  transition={{ duration: 0.15 }}
                >
                  <Sheet name={file.name} />
                  <span title={file.name}>{file.name}</span>
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={`Retirer ${file.name}`}
                    disabled={sending}
                    onClick={() => setAttached(attached.filter((other) => other !== file))}
                  >
                    <X size={15} aria-hidden="true" />
                  </button>
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
        )}
        <motion.button
          type="button"
          className="chat-attach"
          aria-label="Joindre des fichiers"
          title="Joindre des fichiers (10 au maximum, 25 Mo chacun)"
          disabled={sending}
          whileTap={{ scale: 0.85 }}
          onClick={() => picker.current?.click()}
        >
          <Paperclip size={20} aria-hidden="true" />
        </motion.button>
        <input
          ref={picker}
          type="file"
          hidden
          multiple
          onChange={(event) => {
            attach(event.target.files);
            event.target.value = '';
          }}
        />
        <textarea
          aria-label="Votre message"
          placeholder="Que faut-il améliorer ?"
          rows={2}
          maxLength={4000}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={sendOnEnter}
        />
        <motion.button
          type="submit"
          className="chat-send"
          aria-label="Envoyer"
          disabled={blocked}
          whileTap={{ scale: 0.85 }}
        >
          <SendHorizontal size={20} aria-hidden="true" />
        </motion.button>
      </form>
    </section>
  );
}

/** Texte envoyé quand on joint des fichiers sans rien écrire. */
const defaultText = (count: number) =>
  count > 1 ? 'Prends en compte ces fichiers.' : 'Prends en compte ce fichier.';

function Bubble({ role, children }: { role: Message['role']; children: ReactNode }) {
  return (
    <motion.div
      className={`bubble bubble-${role}`}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
    >
      {children}
    </motion.div>
  );
}
