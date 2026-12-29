/**
 * Demande confirmation dans une fenêtre SweetAlert2, puis lance `remove`.
 * Une erreur s'affiche dans la fenêtre, qui reste ouverte pour réessayer. Renvoie vrai si c'est supprimé.
 */
export async function confirmDelete(title: string, remove: () => Promise<void>): Promise<boolean> {
  const { default: Swal } = await import('sweetalert2');
  const { isConfirmed } = await Swal.fire({
    icon: 'warning',
    title: 'Supprimer ce document ?',
    text: `« ${title} » et tous ses fichiers seront supprimés définitivement.`,
    showCancelButton: true,
    confirmButtonText: 'Oui, supprimer',
    cancelButtonText: 'Annuler',
    reverseButtons: true,
    focusCancel: true,
    heightAuto: false,
    buttonsStyling: false,
    customClass: {
      popup: 'alert',
      confirmButton: 'button button-danger',
      cancelButton: 'button button-quiet',
    },
    showLoaderOnConfirm: true,
    allowOutsideClick: () => !Swal.isLoading(),
    preConfirm: async () => {
      try {
        await remove();
        return true;
      } catch (cause) {
        Swal.showValidationMessage((cause as Error).message);
        return false;
      }
    },
  });
  return isConfirmed;
}
