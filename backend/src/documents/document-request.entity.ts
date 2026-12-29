import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  type Relation,
} from 'typeorm';
import { DocumentMessage } from './document-message.entity.js';
import { User } from '../users/user.entity.js';
import type { OutputFormat } from './formats.js';
import { StoredFile } from './stored-file.entity.js';

export type RequestStatus = 'pending' | 'processing' | 'completed' | 'failed';

/** Une demande de l'utilisateur : ses consignes, ses fichiers et le résultat produit. */
@Entity('document_requests')
@Index(['userId', 'createdAt'])
export class DocumentRequest {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  user: Relation<User>;

  @Column({ length: 150 })
  title: string;

  @Column('text')
  instructions: string;

  @Column('json')
  formats: OutputFormat[];

  @Index()
  @Column({ type: 'enum', enum: ['pending', 'processing', 'completed', 'failed'], default: 'pending' })
  status: RequestStatus;

  /** Message de l'IA à la livraison : ce qui a été fait, ce qui reste à compléter. */
  @Column({ type: 'text', nullable: true })
  summary: string | null;

  @Column({ type: 'text', nullable: true })
  error: string | null;

  /** Contenu rédigé par l'IA, repris à la prochaine amélioration. Jamais envoyé au navigateur. */
  @Column({ type: 'json', nullable: true, select: false })
  draft: unknown;

  @OneToMany(() => StoredFile, (file) => file.request)
  files: Relation<StoredFile[]>;

  @OneToMany(() => DocumentMessage, (message) => message.request)
  messages: Relation<DocumentMessage[]>;

  @CreateDateColumn()
  createdAt: Date;

  @Column({ type: 'datetime', nullable: true })
  finishedAt: Date | null;
}
