import { Global, Module } from '@nestjs/common';
import { SequelizeModule } from '@nestjs/sequelize';
import { env } from '../config/env';
import { MODELS } from './models';

/** One connection pool for the whole app. Schema changes go through SQL migrations, never `sync`. */
@Global()
@Module({
  imports: [
    SequelizeModule.forRootAsync({
      useFactory: () => ({
        dialect: 'mysql' as const,
        uri: env().DATABASE_URL,
        models: MODELS,
        synchronize: false,
        logging: false,
        pool: { max: 20, min: 2, idle: 10_000, acquire: 20_000 },
        dialectOptions: { decimalNumbers: true },
        timezone: '+00:00',
      }),
    }),
    SequelizeModule.forFeature(MODELS),
  ],
  exports: [SequelizeModule],
})
export class DatabaseModule {}
