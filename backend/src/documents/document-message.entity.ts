import {
  Column,
  CreateDateColumn,
  Entity,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
} from 'typeorm';
import { DocumentRequest } from './document-request.entity.js';
import type { OutputFormat } from './formats.js';

/** « error » : une amélioration a échoué, la version précédente est conservée. */
export type MessageRole = 'user' | 'assistant' | 'error';

/** Échange avec l'IA après la première livraison, pour améliorer le document. */
@Entity('document_messages')
export class DocumentMessage {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  requestId: string;

  @ManyToOne(() => DocumentRequest, (request) => request.messages, { onDelete: 'CASCADE' })
  request: Relation<DocumentRequest>;

  @Column({ type: 'enum', enum: ['user', 'assistant', 'error'] })
  role: MessageRole;

  @Column('text')
  content: string;

  /** Types à ajouter au document. Vide pour un message ordinaire. */
  @Column({ type: 'json', nullable: true })
  addedFormats: OutputFormat[] | null;

  @CreateDateColumn()
  createdAt: Date;
}
