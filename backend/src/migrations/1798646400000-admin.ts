import type { MigrationInterface, QueryRunner } from 'typeorm';

/** Administration : rôle, suspension et limite des comptes, réglages du site. */
export class Admin1798646400000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`ALTER TABLE \`users\`
      ADD \`isAdmin\` tinyint NOT NULL DEFAULT 0,
      ADD \`blocked\` tinyint NOT NULL DEFAULT 0,
      ADD \`dailyLimit\` int NULL,
      ADD \`lastLoginAt\` datetime NULL`);
    await runner.query(`CREATE TABLE \`settings\` (
      \`id\` int NOT NULL,
      \`signupsOpen\` tinyint NOT NULL DEFAULT 1,
      \`documentsOpen\` tinyint NOT NULL DEFAULT 1,
      \`dailyLimit\` int NULL,
      \`contactEmail\` varchar(190) NULL,
      \`contactPhone\` varchar(30) NULL,
      \`contactPhone2\` varchar(30) NULL,
      PRIMARY KEY (\`id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await runner.query(`CREATE TABLE \`contact_messages\` (
      \`id\` varchar(36) NOT NULL,
      \`name\` varchar(100) NOT NULL,
      \`replyTo\` varchar(190) NOT NULL,
      \`content\` text NOT NULL,
      \`isRead\` tinyint NOT NULL DEFAULT 0,
      \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
      PRIMARY KEY (\`id\`),
      KEY \`IDX_CONTACT_READ\` (\`isRead\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query('DROP TABLE `contact_messages`');
    await runner.query('DROP TABLE `settings`');
    await runner.query(
      'ALTER TABLE `users` DROP `isAdmin`, DROP `blocked`, DROP `dailyLimit`, DROP `lastLoginAt`',
    );
  }
}
