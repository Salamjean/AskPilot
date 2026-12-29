import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity('users')
export class User {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  // Colonne « name » conservée : la renommer effacerait les noms déjà enregistrés.
  @Column({ name: 'name', length: 100 })
  lastName: string;

  // Vides pour les comptes créés avant l'ajout de ces informations.
  @Column({ type: 'varchar', length: 100, nullable: true })
  firstName: string | null;

  /** Format international sans espace, par exemple +2250700000000. */
  @Column({ type: 'varchar', length: 16, nullable: true, unique: true })
  phone: string | null;

  @Column({ length: 190, unique: true })
  email: string;

  @Column({ length: 100, select: false })
  passwordHash: string;

  @CreateDateColumn()
  createdAt: Date;
}
