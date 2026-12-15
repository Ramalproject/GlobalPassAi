import { Body, Controller, Delete, Get, HttpCode, Ip, Param, ParseUUIDPipe, Post, Put, Res, StreamableFile, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { env } from '../config/env';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { Allow, Caller, Public, type Principal } from '../common/principal';
import { AskIssuerDto, IssuerAnswerDto, IssuerDto, RecordCheckDto, ShareReportDto } from './dto';
import { VerificationService } from './verification.service';

const Id = () => Param('id', new ParseUUIDPipe({ version: '4' }));
const docKey = () => Param('docKey');
/** Sends a stored file to the browser so that it can only be displayed, never run as a page. */
const serve = (res: Response, f: { fileName: string; mime: string }): void => {
  res.set({ 'Content-Type': f.mime, 'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(f.fileName)}`, 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox", 'Cache-Control': 'private, no-store' });
};

@ApiTags('Document verification') @ApiBearerAuth()
@Controller({ path: 'cases/:id/verification', version: '1' })
export class CaseVerificationController {
  constructor(private readonly verification: VerificationService) {}

  @Get() @Allow({ roles: ['admin', 'superadmin', 'lawyer'], scopes: ['cases:read'] })
  @ApiOperation({ summary: 'Verification report of an application', description: 'For each uploaded document: the file and its SHA-256, the way it is verified, the automatic checks, the verdict and what proves it. For The Global Pass and the lawyer.' })
  report(@Caller() p: Principal, @Id() id: string) { return this.verification.report(p, id); }

  @Post('share') @HttpCode(200) @Allow({ roles: ['admin', 'superadmin'] })
  @ApiOperation({ summary: 'Create the QR link of the report', description: 'Whoever holds the link can read the report without signing in, and open the documents if includeFiles is true. Replaces any earlier link of this application.' })
  share(@Caller() p: Principal, @Id() id: string, @Body() dto: ShareReportDto) { return this.verification.share(p, id, dto); }

  @Delete('share') @Allow({ roles: ['admin', 'superadmin'] })
  @ApiOperation({ summary: 'Switch the QR link off' })
  revokeShare(@Caller() p: Principal, @Id() id: string) { return this.verification.revokeShare(p, id); }

  @Put(':docKey/evidence') @Allow({ roles: ['admin', 'superadmin'] })
  @UseInterceptors(FileInterceptor('file', { limits: { files: 1, fileSize: env().MAX_UPLOAD_MB * 1024 * 1024 } }))
  @ApiOperation({ summary: 'Attach evidence to a verdict', description: 'PDF, JPEG, PNG or WebP: the issuer’s reply or a screenshot of the official check.' })
  evidence(@Caller() p: Principal, @Id() id: string, @docKey() key: string, @UploadedFile() file: Express.Multer.File) { return this.verification.attachEvidence(p, id, key, file); }

  @Get(':docKey/evidence') @Allow({ roles: ['admin', 'superadmin', 'lawyer'], scopes: ['cases:read'] })
  async openEvidence(@Caller() p: Principal, @Id() id: string, @docKey() key: string, @Res({ passthrough: true }) res: Response): Promise<StreamableFile> {
    const f = await this.verification.openEvidence(p, id, key);
    serve(res, f);
    return new StreamableFile(f.stream);
  }

  @Post(':docKey') @HttpCode(200) @Allow({ roles: ['admin', 'superadmin'] })
  @ApiOperation({ summary: 'Record the verdict on a document', description: 'Verified or rejected, with a reference that proves it. The verdict is bound to the exact file: a replaced file needs a new check.' })
  record(@Caller() p: Principal, @Id() id: string, @docKey() key: string, @Body() dto: RecordCheckDto) { return this.verification.record(p, id, key, dto); }

  @Post(':docKey/ask') @HttpCode(200) @Throttle({ default: { limit: 10, ttl: 60_000 } }) @Allow({ roles: ['client', 'agent', 'admin', 'superadmin'] })
  @ApiOperation({ summary: 'Ask the issuer to confirm a document by email', description: 'Sent at once when the address is in the portal’s issuer directory. Otherwise it waits for staff to confirm the address.' })
  ask(@Caller() p: Principal, @Id() id: string, @docKey() key: string, @Body() dto: AskIssuerDto) { return this.verification.ask(p, id, key, dto); }
}

@ApiTags('Document verification') @ApiBearerAuth()
@Controller({ path: 'verification', version: '1' })
export class VerificationController {
  constructor(private readonly verification: VerificationService) {}

  @Get('queue') @Allow({ roles: ['admin', 'superadmin'] })
  @ApiOperation({ summary: 'Applications with documents waiting to be verified' })
  queue(@Caller() p: Principal) { return this.verification.queue(p); }

  @Get('waiting')
  @ApiOperation({ summary: 'Number of documents waiting to be verified' })
  waiting(@Caller() p: Principal) { return this.verification.waiting(p); }

  @Get('issuers') @Allow({ roles: ['admin', 'superadmin'] })
  @ApiOperation({ summary: 'The Global Pass’s directory of confirmed issuer addresses' })
  issuers(@Caller() p: Principal) { return this.verification.listIssuers(p); }

  @Post('issuers') @Allow({ roles: ['admin', 'superadmin'] })
  addIssuer(@Caller() p: Principal, @Body() dto: IssuerDto) { return this.verification.addIssuer(p, dto); }

  @Delete('issuers/:id') @Allow({ roles: ['admin', 'superadmin'] })
  removeIssuer(@Caller() p: Principal, @Id() id: string) { return this.verification.removeIssuer(p, id); }

  @Post('requests/:id/send') @HttpCode(200) @Throttle({ default: { limit: 20, ttl: 60_000 } }) @Allow({ roles: ['admin', 'superadmin'] })
  @ApiOperation({ summary: 'Send a waiting request', description: 'Use after confirming independently that the address belongs to the issuer.' })
  send(@Caller() p: Principal, @Id() id: string, @Body() body: { remember?: boolean }) { return this.verification.send(p, id, body?.remember === true); }

  @Post('requests/:id/cancel') @HttpCode(200) @Allow({ roles: ['admin', 'superadmin'] })
  cancel(@Caller() p: Principal, @Id() id: string) { return this.verification.cancel(p, id); }
}

/** The issuer's side. No account: the one-time link in the email is the only credential, so these routes are tightly rate limited. */
@ApiTags('Document verification')
@Controller({ path: 'verify', version: '1' })
export class IssuerController {
  constructor(private readonly verification: VerificationService) {}

  @Public() @Throttle({ default: { limit: 20, ttl: 60_000 } }) @Get(':token')
  @ApiOperation({ summary: 'What an issuer is asked to confirm' })
  lookup(@Param('token') token: string) { return this.verification.lookup(token); }

  @Public() @Throttle({ default: { limit: 20, ttl: 60_000 } }) @Get(':token/file')
  async file(@Param('token') token: string, @Res({ passthrough: true }) res: Response): Promise<StreamableFile> {
    const { row, stream } = await this.verification.file(token);
    res.set({ 'Content-Type': row.mime, 'Content-Disposition': `inline; filename="document"`, 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox", 'Cache-Control': 'private, no-store' });
    return new StreamableFile(stream);
  }

  @Public() @Throttle({ default: { limit: 5, ttl: 60_000 } }) @Post(':token') @HttpCode(200)
  @ApiOperation({ summary: 'The issuer’s answer', description: 'Works once.' })
  answer(@Param('token') token: string, @Body() dto: IssuerAnswerDto, @Ip() ip: string) { return this.verification.answer(token, dto, ip); }
}

/** What the QR code opens. No account: the code is the credential. Rate limited, counted, and switched off by The Global Pass at any time. */
@ApiTags('Document verification')
@Controller({ path: 'report', version: '1' })
export class SharedReportController {
  constructor(private readonly verification: VerificationService) {}

  @Public() @Throttle({ default: { limit: 30, ttl: 60_000 } }) @Get(':token')
  @ApiOperation({ summary: 'The verification report behind a QR code' })
  report(@Param('token') token: string) { return this.verification.sharedReport(token); }

  @Public() @Throttle({ default: { limit: 60, ttl: 60_000 } }) @Get(':token/:kind/:docKey')
  @ApiOperation({ summary: 'A document or its evidence', description: 'kind is "document" or "evidence". Only for a code created with the documents included.' })
  async file(@Param('token') token: string, @Param('kind') kind: string, @docKey() key: string, @Res({ passthrough: true }) res: Response): Promise<StreamableFile> {
    const f = await this.verification.sharedFile(token, kind === 'evidence' ? 'evidence' : 'document', key);
    serve(res, f);
    return new StreamableFile(f.stream);
  }
}
