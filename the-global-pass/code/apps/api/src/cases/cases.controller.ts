import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Ip, Param, ParseUUIDPipe, Post, Put, Query, Res, StreamableFile, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiOperation, ApiProduces, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { Allow, Caller, type Principal } from '../common/principal';
import { env } from '../config/env';
import { CasesService } from './cases.service';
import { DocumentsService } from './documents.service';
import { CreateCaseDto, CreateRequestDto, GrantDto, ListCasesDto, ReplyDto, SaveAnswersDto, SignConsentDto, SkipFormDto } from './dto';
import { FormsService } from './forms.service';
import { MessagesService } from './messages.service';

const Id = () => Param('id', new ParseUUIDPipe({ version: '4' }));
/** Form codes and document keys are catalogue identifiers, not free text. */
const CODE = /^[A-Za-z0-9 ()._-]{1,64}$/;
const code = (v: string): string => {
  if (!CODE.test(v)) throw new BadRequestException('Invalid identifier');
  return v;
};

@ApiTags('Cases') @ApiBearerAuth() @ApiSecurity('api-key') @ApiSecurity('oauth2')
@Controller({ path: 'cases', version: '1' })
export class CasesController {
  constructor(private readonly cases: CasesService) {}

  @Get() @Allow({ scopes: ['cases:read'] })
  @ApiOperation({ summary: 'List cases', description: 'Clients see their own cases, lawyers the cases of their country, staff and integrations every case of The Global Pass.' })
  list(@Caller() p: Principal, @Query() q: ListCasesDto) { return this.cases.list(p, q); }

  @Post() @Allow({ scopes: ['cases:write'] })
  @ApiOperation({ summary: 'Start an application for a service' })
  create(@Caller() p: Principal, @Body() dto: CreateCaseDto) { return this.cases.create(p, dto); }

  @Get(':id') @Allow({ scopes: ['cases:read'] })
  @ApiOperation({ summary: 'One case with its checklist, forms, consent, lawyer, steps and compliance rules' })
  get(@Caller() p: Principal, @Id() id: string) { return this.cases.view(p, id); }

  @Get(':id/timeline') @Allow({ scopes: ['cases:read'] })
  @ApiOperation({ summary: 'Dated activity log of a case, newest first' })
  timeline(@Caller() p: Principal, @Id() id: string) { return this.cases.timeline(p, id); }

  @Post(':id/submit') @HttpCode(200) @Allow({ roles: ['client', 'agent', 'admin', 'superadmin'], scopes: ['cases:write'] })
  @ApiOperation({ summary: 'Submit the application', description: 'Needs every required document, every client form saved or marked not applicable, a signed consent and, when the service has a fee, a completed payment. Assigns the lawyer of the case’s country.' })
  submit(@Caller() p: Principal, @Id() id: string) { return this.cases.submit(p, id); }

  @Post(':id/request-changes') @HttpCode(200) @Allow({ roles: ['lawyer', 'admin', 'superadmin'], scopes: ['cases:write'] })
  @ApiOperation({ summary: 'Send the case back to the client' })
  requestChanges(@Caller() p: Principal, @Id() id: string) { return this.cases.requestChanges(p, id); }

  @Post(':id/file') @HttpCode(200) @Allow({ roles: ['lawyer', 'admin', 'superadmin'] })
  @ApiOperation({ summary: 'Approve the case and record it as filed with the authority' })
  file(@Caller() p: Principal, @Id() id: string) { return this.cases.file(p, id); }

  @Put(':id/consent') @Allow({ roles: ['client'] })
  @ApiOperation({ summary: 'Sign the consent' })
  sign(@Caller() p: Principal, @Id() id: string, @Body() dto: SignConsentDto, @Ip() ip: string) { return this.cases.signConsent(p, id, dto, ip); }

  @Delete(':id/consent') @Allow({ roles: ['client'] })
  @ApiOperation({ summary: 'Withdraw the consent before submission' })
  withdraw(@Caller() p: Principal, @Id() id: string) { return this.cases.withdrawConsent(p, id); }
}

@ApiTags('Documents') @ApiBearerAuth() @ApiSecurity('api-key') @ApiSecurity('oauth2')
@Controller({ path: 'cases/:id/documents', version: '1' })
export class DocumentsController {
  constructor(private readonly documents: DocumentsService) {}

  @Put(':docKey') @Allow({ roles: ['client', 'agent', 'admin', 'superadmin'], scopes: ['documents:write'] })
  @UseInterceptors(FileInterceptor('file', { limits: { files: 1, fileSize: env().MAX_UPLOAD_MB * 1024 * 1024 } }))
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', required: ['file'], properties: { file: { type: 'string', format: 'binary' } } } })
  @ApiOperation({ summary: 'Upload or replace a checklist document', description: 'PDF, JPEG, PNG or WebP. The file type is checked from its content.' })
  upload(@Caller() p: Principal, @Id() id: string, @Param('docKey') docKey: string, @UploadedFile() file: Express.Multer.File) {
    return this.documents.upload(p, id, code(docKey), file);
  }

  @Post(':docKey/read') @HttpCode(200) @Throttle({ default: { limit: 10, ttl: 60_000 } }) @Allow({ roles: ['client', 'agent', 'admin', 'superadmin'], scopes: ['documents:write'] })
  @ApiOperation({ summary: 'Read the document again and fill the forms', description: 'Values are stored unconfirmed. Answers the client has confirmed are never changed. Needs DOCUMENT_READER to be on.' })
  read(@Caller() p: Principal, @Id() id: string, @Param('docKey') docKey: string) { return this.documents.read(p, id, code(docKey)); }

  @Get(':docKey/file') @Allow({ scopes: ['documents:read'] })
  @ApiProduces('application/octet-stream')
  @ApiOperation({ summary: 'Download a document' })
  async download(@Caller() p: Principal, @Id() id: string, @Param('docKey') docKey: string, @Query('inline') inline: string | undefined, @Res({ passthrough: true }) res: Response): Promise<StreamableFile> {
    const { row, stream } = await this.documents.open(p, id, code(docKey));
    res.set({
      'Content-Type': row.mime,
      'Content-Length': String(row.size),
      'Content-Disposition': `${inline === '1' ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(row.fileName)}`,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-store',
      'Content-Security-Policy': "default-src 'none'; sandbox",
    });
    return new StreamableFile(stream);
  }

  @Delete(':docKey') @Allow({ roles: ['client', 'agent', 'admin', 'superadmin'], scopes: ['documents:write'] })
  @ApiOperation({ summary: 'Remove a document' })
  remove(@Caller() p: Principal, @Id() id: string, @Param('docKey') docKey: string) { return this.documents.remove(p, id, code(docKey)); }
}

@ApiTags('Forms') @ApiBearerAuth() @ApiSecurity('api-key') @ApiSecurity('oauth2')
@Controller({ path: 'cases/:id/forms', version: '1' })
export class FormsController {
  constructor(private readonly forms: FormsService) {}

  @Get(':code') @Allow({ scopes: ['cases:read'] })
  @ApiOperation({ summary: 'One form: sections, fields, current answers and completion' })
  get(@Caller() p: Principal, @Id() id: string, @Param('code') c: string) { return this.forms.get(p, id, code(c)); }

  @Put(':code/answers') @Allow({ roles: ['client', 'agent', 'admin', 'superadmin'], scopes: ['cases:write'] })
  @ApiOperation({ summary: 'Store answers', description: 'Partial updates are fine. Personal answers are reused on every form; application-specific answers stay on this case.' })
  answers(@Caller() p: Principal, @Id() id: string, @Param('code') c: string, @Body() dto: SaveAnswersDto) { return this.forms.saveAnswers(p, id, code(c), dto.answers); }

  @Post(':code/save') @HttpCode(200) @Allow({ roles: ['client', 'agent', 'admin', 'superadmin'], scopes: ['cases:write'] })
  @ApiOperation({ summary: 'Save the form', description: 'Fails with 422 and the list of missing answers if a required answer is empty.' })
  save(@Caller() p: Principal, @Id() id: string, @Param('code') c: string) { return this.forms.save(p, id, code(c)); }

  @Put(':code/skip') @Allow({ roles: ['client', 'agent', 'admin', 'superadmin'], scopes: ['cases:write'] })
  @ApiOperation({ summary: 'Mark a conditional form as not applicable, or undo that' })
  skip(@Caller() p: Principal, @Id() id: string, @Param('code') c: string, @Body() dto: SkipFormDto) { return this.forms.skip(p, id, code(c), dto.skipped); }
}

@ApiTags('Messages') @ApiBearerAuth() @ApiSecurity('api-key') @ApiSecurity('oauth2')
@Controller({ path: 'cases/:id/messages', version: '1' })
export class MessagesController {
  constructor(private readonly messages: MessagesService) {}

  @Get() @Allow({ scopes: ['messages:read'] })
  @ApiOperation({ summary: 'Questions and consent requests on a case, with read state for the caller' })
  list(@Caller() p: Principal, @Id() id: string) { return this.messages.list(p, id); }

  @Post() @Allow({ scopes: ['messages:write'] })
  @ApiOperation({ summary: 'Ask a question or, from the lawyer side, request a consent' })
  create(@Caller() p: Principal, @Id() id: string, @Body() dto: CreateRequestDto) { return this.messages.create(p, id, dto); }

  @Post('read') @HttpCode(200) @Allow({ scopes: ['messages:read'] })
  @ApiOperation({ summary: 'Mark everything addressed to the caller as read' })
  read(@Caller() p: Principal, @Id() id: string) { return this.messages.markRead(p, id); }

  @Post(':messageId/reply') @HttpCode(200) @Allow({ scopes: ['messages:write'] })
  @ApiOperation({ summary: 'Answer a question from the other side' })
  reply(@Caller() p: Principal, @Id() id: string, @Param('messageId', new ParseUUIDPipe({ version: '4' })) mid: string, @Body() dto: ReplyDto) { return this.messages.reply(p, id, mid, dto.reply); }

  @Post(':messageId/grant') @HttpCode(200) @Allow({ roles: ['client'] })
  @ApiOperation({ summary: 'Give a requested consent' })
  grant(@Caller() p: Principal, @Id() id: string, @Param('messageId', new ParseUUIDPipe({ version: '4' })) mid: string, @Body() dto: GrantDto) {
    if (!dto.accepted) throw new BadRequestException('Tick the consent to give it, or decline it.');
    return this.messages.decide(p, id, mid, true, dto.signedName);
  }

  @Post(':messageId/decline') @HttpCode(200) @Allow({ roles: ['client'] })
  @ApiOperation({ summary: 'Decline a requested consent' })
  decline(@Caller() p: Principal, @Id() id: string, @Param('messageId', new ParseUUIDPipe({ version: '4' })) mid: string) { return this.messages.decide(p, id, mid, false); }
}
