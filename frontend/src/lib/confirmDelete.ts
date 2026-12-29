interface Confirmation {
  title: string;
  text: string;
  confirmLabel: string;
  action: () => Promise<unknown>;
  danger?: boolean;
}

const LOOK = { heightAuto: false, buttonsStyling: false } as const;

/** Affiche une erreur dans une fenêtre SweetAlert2 ; se termine à sa fermeture. */
export async function showError(title: string, text: string): Promise<void> {
  const { default: Swal } = await import('sweetalert2');
  await Swal.fire({
    ...LOOK,
    icon: 'error',
    title,
    text,
    confirmButtonText: 'Réessayer',
    returnFocus: false,
    customClass: { popup: 'alert', confirmButton: 'button button-primary' },
  });
}

/**
 * Demande confirmation dans une fenêtre SweetAlert2, puis lance `action`.
 * Une erreur s'affiche dans la fenêtre, qui reste ouverte pour réessayer. Renvoie vrai si c'est fait.
 */
export async function confirmAction({
  title,
  text,
  confirmLabel,
  action,
  danger = true,
}: Confirmation): Promise<boolean> {
  const { default: Swal } = await import('sweetalert2');
  const { isConfirmed } = await Swal.fire({
    ...LOOK,
    icon: 'warning',
    title,
    text,
    showCancelButton: true,
    confirmButtonText: confirmLabel,
    cancelButtonText: 'Annuler',
    reverseButtons: true,
    focusCancel: true,
    customClass: {
      popup: 'alert',
      confirmButton: `button ${danger ? 'button-danger' : 'button-primary'}`,
      cancelButton: 'button button-quiet',
    },
    showLoaderOnConfirm: true,
    allowOutsideClick: () => !Swal.isLoading(),
    preConfirm: async () => {
      try {
        await action();
        return true;
      } catch (cause) {
        Swal.showValidationMessage((cause as Error).message);
        return false;
      }
    },
  });
  return isConfirmed;
}

export const confirmDelete = (title: string, remove: () => Promise<void>): Promise<boolean> =>
  confirmAction({
    title: 'Supprimer ce document ?',
    text: `« ${title} » et tous ses fichiers seront supprimés définitivement.`,
    confirmLabel: 'Oui, supprimer',
    action: remove,
  });
