/** Logo sur une ligne. `onDark` : symbole sur un carré blanc et « Ask » en blanc, pour les barres foncées. */
export function Logo({ onDark = false }: { onDark?: boolean }) {
  return (
    <span className={onDark ? 'logo logo-dark' : 'logo'} role="img" aria-label="AskPilot">
      <img className="logo-symbol" src="/logo-symbole.webp" alt="" width={270} height={176} />
      <img
        className="logo-name"
        src={onDark ? '/logo-nom-clair.webp' : '/logo-nom.webp'}
        alt=""
        width={509}
        height={96}
      />
    </span>
  );
}
