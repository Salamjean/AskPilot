import { type KeyboardEvent, useState } from 'react';
import type { Stats } from '../../lib/adminApi';

interface Props {
  title: string;
  /** Singulier, pluriel. */
  unit: [string, string];
  days: Stats['days'];
  value: 'documents' | 'signups';
}

const shortDay = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const longDay = new Intl.DateTimeFormat('fr-FR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC',
});

/** Une barre par jour. Le jour survolé, touché ou choisi au clavier s'affiche en clair au-dessus. */
export function DayChart({ title, unit, days, value }: Props) {
  const [chosen, setChosen] = useState<number | null>(null);
  const total = days.reduce((sum, day) => sum + day[value], 0);
  const top = niceMaximum(Math.max(...days.map((day) => day[value])));
  const day = chosen === null ? undefined : days[chosen];
  const count = day ? day[value] : total;

  const move = (event: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    setChosen((current) =>
      Math.min(days.length - 1, Math.max(0, (current ?? (step > 0 ? -1 : days.length)) + step)),
    );
  };

  return (
    <section className="panel chart">
      <h2>{title}</h2>
      <p className="chart-value" aria-live="polite">
        <strong>{count.toLocaleString('fr-FR')}</strong> {unit[count > 1 ? 1 : 0]}{' '}
        {day ? longDay.format(new Date(day.day)) : `sur ${days.length} jours`}
      </p>
      <div className="chart-plot">
        <span className="chart-scale" aria-hidden="true">
          <span>{top}</span>
          <span>{top / 2}</span>
          <span>0</span>
        </span>
        <div
          className="chart-bars"
          role="group"
          tabIndex={0}
          aria-label={`${title}, un jour par barre. Flèches gauche et droite pour lire chaque jour.`}
          onKeyDown={move}
          onBlur={() => setChosen(null)}
          onPointerLeave={() => setChosen(null)}
        >
          {days.map((item, index) => (
            <span
              key={item.day}
              className="chart-day"
              data-chosen={index === chosen}
              onPointerEnter={() => setChosen(index)}
              onPointerDown={() => setChosen(index)}
            >
              <span style={{ height: `${(item[value] / top) * 100}%` }} />
            </span>
          ))}
        </div>
      </div>
      <p className="chart-dates" aria-hidden="true">
        <span>{shortDay.format(new Date(days[0].day))}</span>
        <span>{shortDay.format(new Date(days[Math.floor(days.length / 2)].day))}</span>
        <span>{shortDay.format(new Date(days[days.length - 1].day))}</span>
      </p>
    </section>
  );
}

/** Haut de l'axe : un nombre rond et pair, pour que sa moitié soit entière. */
function niceMaximum(value: number): number {
  const power = 10 ** Math.floor(Math.log10(Math.max(value, 1)));
  const steps = power === 1 ? [2, 4, 6, 8, 10] : [1, 2, 4, 6, 8, 10];
  return steps.map((step) => step * power).find((step) => step >= value) ?? power * 10;
}
