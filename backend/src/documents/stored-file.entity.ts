import { Column, Entity, ManyToOne, PrimaryGeneratedColumn, type Relation } from 'typeorm';
import { DocumentRequest } from './document-request.entity.js';

export type FileKind = 'template' | 'source' | 'output';

@Entity('files')
export class StoredFile {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  requestId: string;

  @ManyToOne(() => DocumentRequest, (request) => request.files, { onDelete: 'CASCADE' })
  request: Relation<DocumentRequest>;

  /** Message auquel l'utilisateur a joint ce fichier ; vide s'il vient de la demande de départ. */
  @Column({ type: 'char', length: 36, nullable: true })
  messageId: string | null;

  @Column({ type: 'enum', enum: ['template', 'source', 'output'] })
  kind: FileKind;

  @Column({ length: 255 })
  name: string;

  @Column({ length: 150 })
  mimeType: string;

  @Column('int', { unsigned: true })
  size: number;

  /** Nom sur le disque, dans UPLOAD_DIR. Jamais envoyé au navigateur. */
  @Column({ length: 100, select: false })
  storageKey: string;
}
