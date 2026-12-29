import {
  type CountryCode,
  getCountries,
  getCountryCallingCode,
  parsePhoneNumberFromString,
} from 'libphonenumber-js/min';

/** Pays présélectionné à la création du compte. */
export const DEFAULT_COUNTRY: CountryCode = 'CI';

const names = new Intl.DisplayNames('fr', { type: 'region' });

export const COUNTRIES = getCountries()
  .map((code) => ({
    code,
    // Certains navigateurs n'ont pas de nom pour EH.
    name: code === 'EH' ? 'Sahara occidental' : (names.of(code) ?? code),
    prefix: `+${getCountryCallingCode(code)}`,
  }))
  .sort((a, b) => a.name.localeCompare(b.name, 'fr'));

/** Numéro au format international (+2250700000000), ou null s'il est impossible dans ce pays. */
export function toInternational(number: string, country: string): string | null {
  const phone = parsePhoneNumberFromString(
    number.trim().replace(/^00/, '+'),
    country as CountryCode,
  );
  return phone?.isPossible() ? phone.number : null;
}

/** Ouvre une discussion WhatsApp avec ce numéro international. */
export const whatsappUrl = (phone: string) => `https://wa.me/${phone.replace(/\D/g, '')}`;

/** Pays et numéro local d'un numéro enregistré, pour remplir le formulaire. */
export function fromInternational(number: string | null) {
  const phone = number ? parsePhoneNumberFromString(number) : undefined;
  return {
    country: phone?.country ?? phone?.getPossibleCountries()[0] ?? DEFAULT_COUNTRY,
    number: phone?.formatNational() ?? '',
  };
}
