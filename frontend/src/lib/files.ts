const MAX_SIZE = 25 * 1024 * 1024;

export const keyOf = (file: File) => `${file.name}-${file.size}-${file.lastModified}`;

/** Ajoute des fichiers à une sélection, sans doublon. `error` dit ce qui a été écarté. */
export function addFiles(
  files: File[],
  added: FileList | null,
  max: number,
): { files: File[]; error: string | null } {
  const incoming = [...(added ?? [])].filter(
    (file) => !files.some((existing) => keyOf(existing) === keyOf(file)),
  );
  const accepted = incoming.filter((file) => file.size > 0 && file.size <= MAX_SIZE);
  if (accepted.length < incoming.length) {
    return {
      files: merge(files, accepted, max),
      error: 'Un fichier vide ou de plus de 25 Mo a été ignoré.',
    };
  }
  const tooMany = max > 1 && files.length + accepted.length > max;
  return {
    files: merge(files, accepted, max),
    error: tooMany ? `${max} fichiers au maximum : les derniers ont été ignorés.` : null,
  };
}

/** Un seul fichier possible : le nouveau remplace l'ancien. */
const merge = (files: File[], accepted: File[], max: number) =>
  max === 1 ? (accepted.length > 0 ? accepted.slice(0, 1) : files) : [...files, ...accepted].slice(0, max);
