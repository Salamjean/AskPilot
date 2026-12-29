import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/** Message envoyé depuis le formulaire de contact, lu dans l'administration. */
@Entity('contact_messages')
export class ContactMessage {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ length: 100 })
  name: string;

  /** Adresse e-mail ou téléphone, pour répondre. */
  @Column({ length: 190 })
  replyTo: string;

  @Column('text')
  content: string;

  @Index('IDX_CONTACT_READ')
  @Column({ default: false })
  isRead: boolean;

  @CreateDateColumn()
  createdAt: Date;
}
