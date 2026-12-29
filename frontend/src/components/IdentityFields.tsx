import type { User } from '../lib/api';
import { ContactField } from './ContactField';

/** Nom, prénoms, contact et e-mail : création du compte et profil. */
export function IdentityFields({ user }: { user?: User }) {
  return (
    <>
      <label>
        Nom
        <input
          name="lastName"
          autoComplete="family-name"
          defaultValue={user?.lastName}
          required
          maxLength={100}
        />
      </label>
      <label>
        Prénoms
        <input
          name="firstName"
          autoComplete="given-name"
          defaultValue={user?.firstName ?? ''}
          required
          maxLength={100}
        />
      </label>
      <ContactField phone={user?.phone} />
      <EmailField email={user?.email} />
    </>
  );
}

export function EmailField({ email }: { email?: string }) {
  return (
    <label>
      Adresse e-mail
      <input
        name="email"
        type="email"
        autoComplete="email"
        defaultValue={email}
        required
        maxLength={190}
      />
    </label>
  );
}
