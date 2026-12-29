/** Prend la couleur du texte : encre sur fond clair, blanc dans la barre de navigation. */
export function Logo() {
  return (
    <span className="logo">
      <svg viewBox="0 0 32 32" width="28" height="28" aria-hidden="true">
        <path fill="currentColor" d="M6 2h14l7 7v21H6z" />
        <path fill="var(--marker)" d="M20 2l7 7h-7zM11 15h11v4H11z" />
        <path className="logo-line" d="M11 22h7v2h-7z" />
      </svg>
      AskPilot
    </span>
  );
}
