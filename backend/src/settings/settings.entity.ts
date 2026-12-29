import { Column, Entity, PrimaryColumn } from 'typeorm';

/** Réglages du site, modifiables par l'administrateur. Une seule ligne, n° 1. */
@Entity('settings')
export class Settings {
  @PrimaryColumn('int')
  id: number;

  @Column({ default: true })
  signupsOpen: boolean;

  @Column({ default: true })
  documentsOpen: boolean;

  /** Demandes par compte et par 24 h. Vide : MAX_DOCUMENTS_PER_DAY. */
  @Column({ type: 'int', nullable: true })
  dailyLimit: number | null;

  /** Coordonnées affichées sur la page de connexion. */
  @Column({ type: 'varchar', length: 190, nullable: true })
  contactEmail: string | null;

  /** Sert aussi au bouton WhatsApp. */
  @Column({ type: 'varchar', length: 30, nullable: true })
  contactPhone: string | null;

  @Column({ type: 'varchar', length: 30, nullable: true })
  contactPhone2: string | null;
}
