import { Controller, Get, MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { InjectConnection } from '@nestjs/sequelize';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import type { NextFunction, Response } from 'express';
import { randomUUID } from 'node:crypto';
import { Sequelize } from 'sequelize-typescript';
import { AuthModule } from './auth/auth.module';
import { MailModule } from './mail/mail.module';
import { CasesModule } from './cases/cases.module';
import { CatalogController } from './catalog/catalog.controller';
import { AllExceptionsFilter } from './common/http-exception.filter';
import { type AuthedRequest, Public } from './common/principal';
import { DatabaseModule } from './database/database.module';
import { AgentController, AgentsController, IntegrationsController, LawyersController, TenantController, UsersController } from './directory/directory.controller';
import { DirectoryService } from './directory/directory.service';


@ApiTags('Health')
@Controller({ path: 'health', version: '1' })
class HealthController {
  constructor(@InjectConnection() private readonly db: Sequelize) {}

  @Public() @Get()
  @ApiOperation({ summary: 'Liveness and database check' })
  async check() {
    await this.db.query('SELECT 1');
    return { status: 'ok' };
  }
}

/** Gives every request an id that appears in the response header, in error bodies and in the logs. */
function requestId(req: AuthedRequest, res: Response, next: NextFunction): void {
  const incoming = req.headers['x-request-id'];
  req.requestId = typeof incoming === 'string' && /^[\w-]{8,64}$/.test(incoming) ? incoming : randomUUID();
  res.setHeader('X-Request-Id', req.requestId);
  next();
}

@Module({
  imports: [
    DatabaseModule,
    // Default budget for every route; secret-taking routes set a stricter one. Behind a load balancer, use a shared store (Redis).
    ThrottlerModule.forRoot({ throttlers: [{ ttl: 60_000, limit: 300 }] }),
    MailModule,
    AuthModule,
    CasesModule,
  ],
  controllers: [HealthController, CatalogController, UsersController, AgentController, AgentsController, LawyersController, TenantController, IntegrationsController],
  providers: [
    DirectoryService,
    // Order matters: the rate limit runs before authentication, so a flood of bad credentials is cut off cheaply.
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(requestId).forRoutes('*');
  }
}
