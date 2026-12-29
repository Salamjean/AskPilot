import { ChevronDown } from 'lucide-react';
import { useState } from 'react';
import { COUNTRIES, fromInternational } from '../lib/phone';

/** Numéro de téléphone précédé du choix de l'indicatif du pays. */
export function ContactField({ phone = null }: { phone?: string | null }) {
  const [initial] = useState(() => fromInternational(phone));
  const [country, setCountry] = useState<string>(initial.country);
  const prefix = COUNTRIES.find(({ code }) => code === country)?.prefix;
  return (
    <div className="contact">
      <label htmlFor="phone">Contact</label>
      <div className="contact-field">
        <div className="contact-prefix">
          {/* Le select, transparent, couvre l'indicatif : seule la liste ouverte montre les noms. */}
          <select
            name="country"
            aria-label="Pays et indicatif"
            autoComplete="off"
            value={country}
            onChange={(event) => setCountry(event.target.value)}
          >
            {COUNTRIES.map(({ code, name, prefix }) => (
              <option key={code} value={code}>
                {name} ({prefix})
              </option>
            ))}
          </select>
          <span aria-hidden="true">
            {prefix}
            <ChevronDown size={16} />
          </span>
        </div>
        <input
          id="phone"
          name="phone"
          type="tel"
          autoComplete="tel-national"
          defaultValue={initial.number}
          maxLength={25}
          required
        />
      </div>
    </div>
  );
}
