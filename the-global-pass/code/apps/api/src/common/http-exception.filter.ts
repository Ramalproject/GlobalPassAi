import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import type { Response } from 'express';
import type { AuthedRequest } from './principal';

/**
 * One error shape for every failure: { statusCode, error, message, requestId, details? }.
 * `details` carries the machine-readable extras of a validation failure, such as the list of missing answers.
 * Unexpected errors are logged with their stack and answered with a generic 500, so internals never leak.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Http');

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const req = http.getRequest<AuthedRequest>();
    const res = http.getResponse<Response>();
    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let error = 'Internal Server Error';
    let message: string | string[] = 'Something went wrong. Quote the request id when you contact support.';
    let details: Record<string, unknown> | undefined;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();
      error = typeof body === 'object' && body && 'error' in body ? String((body as { error: unknown }).error) : exception.name;
      message = typeof body === 'string' ? body : ((body as { message?: string | string[] }).message ?? exception.message);
      if (typeof body === 'object' && body) {
        const { statusCode: _s, error: _e, message: _m, ...rest } = body as Record<string, unknown>;
        if (Object.keys(rest).length) details = rest;
      }
    } else if ((exception as { name?: string })?.name === 'SequelizeUniqueConstraintError') {
      status = HttpStatus.CONFLICT;
      error = 'Conflict';
      message = 'A record with these details already exists.';
    } else {
      this.logger.error(`${req.method} ${req.originalUrl} [${req.requestId}]`, exception instanceof Error ? exception.stack : String(exception));
    }
    res.status(status).json({ statusCode: status, error, message, requestId: req.requestId, ...(details ? { details } : {}) });
  }
}
