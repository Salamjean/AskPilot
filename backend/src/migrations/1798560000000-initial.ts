import type { MigrationInterface, QueryRunner } from 'typeorm';

/** Tables de départ. En production, elles sont créées ici et jamais modifiées automatiquement. */
export class Initial1798560000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    const options = 'ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci';
    await runner.query(`CREATE TABLE \`users\` (
      \`id\` varchar(36) NOT NULL,
      \`name\` varchar(100) NOT NULL,
      \`firstName\` varchar(100) NULL,
      \`phone\` varchar(16) NULL,
      \`email\` varchar(190) NOT NULL,
      \`passwordHash\` varchar(100) NOT NULL,
      \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`IDX_97672ac88f789774dd47f7c8be\` (\`email\`),
      UNIQUE KEY \`IDX_a000cca60bcf04454e72769949\` (\`phone\`)
    ) ${options}`);
    await runner.query(`CREATE TABLE \`document_requests\` (
      \`id\` varchar(36) NOT NULL,
      \`userId\` varchar(255) NOT NULL,
      \`title\` varchar(150) NOT NULL,
      \`instructions\` text NOT NULL,
      \`formats\` json NOT NULL,
      \`status\` enum('pending','processing','completed','failed') NOT NULL DEFAULT 'pending',
      \`summary\` text NULL,
      \`error\` text NULL,
      \`draft\` json NULL,
      \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
      \`finishedAt\` datetime NULL,
      PRIMARY KEY (\`id\`),
      KEY \`IDX_0e1ab4d2a1b23fa58c013e5210\` (\`status\`),
      KEY \`IDX_ab9663f2859f41a0a0c7163814\` (\`userId\`, \`createdAt\`),
      CONSTRAINT \`FK_ab6e4f3e7ac0f59aaf622b28abe\` FOREIGN KEY (\`userId\`)
        REFERENCES \`users\` (\`id\`) ON DELETE CASCADE
    ) ${options}`);
    await runner.query(`CREATE TABLE \`document_messages\` (
      \`id\` varchar(36) NOT NULL,
      \`requestId\` varchar(255) NOT NULL,
      \`role\` enum('user','assistant','error') NOT NULL,
      \`content\` text NOT NULL,
      \`addedFormats\` json NULL,
      \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
      PRIMARY KEY (\`id\`),
      CONSTRAINT \`FK_9c03d257fdb70b8b788371cbf1f\` FOREIGN KEY (\`requestId\`)
        REFERENCES \`document_requests\` (\`id\`) ON DELETE CASCADE
    ) ${options}`);
    await runner.query(`CREATE TABLE \`files\` (
      \`id\` varchar(36) NOT NULL,
      \`requestId\` varchar(255) NOT NULL,
      \`messageId\` char(36) NULL,
      \`kind\` enum('template','source','output') NOT NULL,
      \`name\` varchar(255) NOT NULL,
      \`mimeType\` varchar(150) NOT NULL,
      \`size\` int unsigned NOT NULL,
      \`storageKey\` varchar(100) NOT NULL,
      PRIMARY KEY (\`id\`),
      CONSTRAINT \`FK_7346f187718981d4b022d2861cd\` FOREIGN KEY (\`requestId\`)
        REFERENCES \`document_requests\` (\`id\`) ON DELETE CASCADE
    ) ${options}`);
  }

  async down(runner: QueryRunner): Promise<void> {
    for (const table of ['files', 'document_messages', 'document_requests', 'users']) {
      await runner.query(`DROP TABLE \`${table}\``);
    }
  }
}
