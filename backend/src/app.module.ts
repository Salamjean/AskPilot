import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AdminModule } from './admin/admin.module.js';
import { AuthModule } from './auth/auth.module.js';
import { ContactModule } from './contact/contact.module.js';
import { DocumentsModule } from './documents/documents.module.js';
import { Initial1798560000000 } from './migrations/1798560000000-initial.js';
import { Admin1798646400000 } from './migrations/1798646400000-admin.js';
import { SettingsModule } from './settings/settings.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: (env) => {
        if (!env.JWT_SECRET || env.JWT_SECRET.length < 32) {
          throw new Error('JWT_SECRET doit contenir au moins 32 caractères (voir .env.example).');
        }
        return env;
      },
    }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'mysql' as const,
        host: config.get<string>('DB_HOST', '127.0.0.1'),
        port: Number(config.get('DB_PORT', 3306)),
        username: config.get<string>('DB_USER', 'root'),
        password: config.get<string>('DB_PASSWORD', ''),
        database: config.get<string>('DB_NAME', 'askpilot_db'),
        charset: 'utf8mb4',
        autoLoadEntities: true,
        synchronize: config.get('DB_SYNCHRONIZE') === 'true',
        // Sans synchronisation automatique, les migrations manquantes s'appliquent au démarrage.
        migrations: [Initial1798560000000, Admin1798646400000],
        migrationsRun: config.get('DB_SYNCHRONIZE') !== 'true',
      }),
    }),
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => [
        { ttl: 60_000, limit: Number(config.get('MAX_REQUESTS_PER_MINUTE', 10)) },
      ],
    }),
    SettingsModule,
    AuthModule,
    DocumentsModule,
    ContactModule,
    AdminModule,
  ],
})
export class AppModule {}
