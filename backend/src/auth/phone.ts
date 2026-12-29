import { getCountries, parsePhoneNumberFromString } from 'libphonenumber-js/min';

/**
 * Numéros internationaux possibles pour une saisie avec ou sans indicatif.
 * Sans indicatif, « 0700000001 » peut être +2250700000001 comme +33700000001.
 */
export function possiblePhones(input: string): string[] {
  if (input.startsWith('+')) return [parsePhoneNumberFromString(input)?.number ?? input];
  const phones = getCountries()
    .map((country) => parsePhoneNumberFromString(input, country))
    .filter((phone) => phone?.isPossible())
    .map((phone) => phone!.number as string);
  return [...new Set(phones)];
}
