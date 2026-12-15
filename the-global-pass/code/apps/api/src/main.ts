import 'reflect-metadata';
import { Logger, ValidationPipe, VersioningType } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { env } from './config/env';
import { buildOpenApi } from './openapi';

async function bootstrap(): Promise<void> {
  const cfg = env(); // fails fast on a bad configuration, before anything listens
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bufferLogs: true, rawBody: true }); // rawBody: payment webhooks are verified on the exact bytes that were signed

  app.set('trust proxy', 1); // one proxy hop (load balancer), so rate limits and audit logs see the real address
  app.disable('x-powered-by');
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'same-site' } }));
  app.enableCors({
    origin: cfg.CORS_ORIGINS.split(',').map((o) => o.trim()).filter(Boolean),
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['Authorization', 'Content-Type', 'X-API-Key', 'X-Request-Id'],
    exposedHeaders: ['X-Request-Id'],
    maxAge: 600,
  });
  app.useBodyParser('json', { limit: '256kb' });
  app.useBodyParser('urlencoded', { limit: '64kb', extended: false });
  app.enableVersioning({ type: VersioningType.URI });
  // Unknown properties are rejected, so a typo or an injected field never reaches a service.
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true, transformOptions: { enableImplicitConversion: false } }));
  app.enableShutdownHooks();

  if (cfg.SWAGGER_ENABLED === 'true') {
    SwaggerModule.setup('docs', app, buildOpenApi(app), { jsonDocumentUrl: 'docs/openapi.json', swaggerOptions: { persistAuthorization: true } });
  }

  await app.listen(cfg.API_PORT);
  new Logger('Bootstrap').log(`API on ${cfg.API_URL}  docs on ${cfg.API_URL}/docs`);
}

void bootstrap();
