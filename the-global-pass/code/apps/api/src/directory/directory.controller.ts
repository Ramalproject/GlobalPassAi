import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { Allow, Caller, type Principal } from '../common/principal';
import { DirectoryService } from './directory.service';
import { AddStudentDto, CreateApiKeyDto, CreateOAuthClientDto, CreateUserDto, UpdateUserDto, UpsertLawyerDto, UpsertSsoDto } from './dto';

const Id = () => Param('id', new ParseUUIDPipe({ version: '4' }));
const STAFF = ['superadmin', 'admin'] as const;

@ApiTags('Users') @ApiBearerAuth() @ApiSecurity('api-key') @ApiSecurity('oauth2')
@Controller({ path: 'users', version: '1' })
export class UsersController {
  constructor(private readonly dir: DirectoryService) {}

  @Get() @Allow({ roles: [...STAFF] })
  @ApiQuery({ name: 'role', required: false, enum: ['superadmin', 'admin', 'lawyer', 'client', 'agent'] })
  @ApiOperation({ summary: 'People of The Global Pass' })
  list(@Caller() p: Principal, @Query('role') role?: string) { return this.dir.listUsers(p, ['superadmin', 'admin', 'lawyer', 'client', 'agent'].includes(role ?? '') ? role : undefined); }

  @Post() @Allow({ roles: [...STAFF], scopes: ['clients:write'] })
  @ApiOperation({ summary: 'Add a person', description: 'Staff can add admins, lawyers and clients. API keys and OAuth clients can add clients only.' })
  create(@Caller() p: Principal, @Body() dto: CreateUserDto) { return this.dir.createUser(p, dto); }

  @Patch(':id') @Allow({ roles: [...STAFF] })
  @ApiOperation({ summary: 'Rename or disable a person', description: 'Disabling ends every open session of that person.' })
  update(@Caller() p: Principal, @Id() id: string, @Body() dto: UpdateUserDto) { return this.dir.updateUser(p, id, dto); }
}

@ApiTags('Agents') @ApiBearerAuth()
@Controller({ path: 'agent', version: '1' })
export class AgentController {
  constructor(private readonly dir: DirectoryService) {}

  @Get('students') @Allow({ roles: ['agent'] })
  @ApiOperation({ summary: 'The students this agent added' })
  students(@Caller() p: Principal) { return this.dir.listStudents(p); }

  @Post('students') @Allow({ roles: ['agent'] })
  @ApiOperation({ summary: 'Add a student', description: 'The student belongs to this agent: the agent sees their applications and the agent processing fee applies.' })
  addStudent(@Caller() p: Principal, @Body() dto: AddStudentDto) { return this.dir.addStudent(p, dto); }
}

@ApiTags('Agents') @ApiBearerAuth()
@Controller({ path: 'agents', version: '1' })
export class AgentsController {
  constructor(private readonly dir: DirectoryService) {}

  @Get() @Allow({ roles: [...STAFF] })
  @ApiOperation({ summary: 'Every agent with company, contact details, students and applications', description: 'For the super admin and admins.' })
  list(@Caller() p: Principal) { return this.dir.listAgents(p); }
}

@ApiTags('Lawyers') @ApiBearerAuth()
@Controller({ path: 'lawyers', version: '1' })
export class LawyersController {
  constructor(private readonly dir: DirectoryService) {}

  @Get() @Allow({ roles: [...STAFF, 'lawyer'] })
  @ApiQuery({ name: 'countryId', required: false, example: 'CA' })
  @ApiOperation({ summary: 'Lawyers by country', description: 'Staff get every lawyer with contact details and case counts. A lawyer gets their own profile only.' })
  list(@Caller() p: Principal, @Query('countryId') countryId?: string) { return this.dir.listLawyers(p, /^[A-Z]{2}$/.test(countryId ?? '') ? countryId : undefined); }

  @Put() @Allow({ roles: [...STAFF] })
  @ApiOperation({ summary: 'Create or update a lawyer profile', description: 'A lawyer acts for one country. Cases are only ever assigned to a lawyer of their own country.' })
  upsert(@Caller() p: Principal, @Body() dto: UpsertLawyerDto) { return this.dir.upsertLawyer(p, dto); }

  @Delete(':id') @HttpCode(204) @Allow({ roles: [...STAFF] })
  @ApiOperation({ summary: 'Deactivate a lawyer' })
  remove(@Caller() p: Principal, @Id() id: string) { return this.dir.removeLawyer(p, id); }
}

@ApiTags('Agency') @ApiBearerAuth()
@Controller({ path: 'tenant', version: '1' })
export class TenantController {
  constructor(private readonly dir: DirectoryService) {}

  @Get() @Allow({ roles: [...STAFF] })
  @ApiOperation({ summary: 'The Global Pass and its single sign-on connection' })
  get(@Caller() p: Principal) { return this.dir.tenant(p); }

  @Put('sso') @Allow({ roles: ['superadmin'] })
  @ApiOperation({ summary: 'Connect an OpenID Connect identity provider', description: 'Register this redirect URI with the provider: {API_URL}/v1/auth/sso/{tenant slug}/callback' })
  upsertSso(@Caller() p: Principal, @Body() dto: UpsertSsoDto) { return this.dir.upsertSso(p, dto); }

  @Delete('sso') @HttpCode(204) @Allow({ roles: ['superadmin'] })
  @ApiOperation({ summary: 'Remove the single sign-on connection' })
  removeSso(@Caller() p: Principal) { return this.dir.removeSso(p); }
}

@ApiTags('Integrations') @ApiBearerAuth()
@Controller({ path: 'integrations', version: '1' })
export class IntegrationsController {
  constructor(private readonly dir: DirectoryService) {}

  @Get('api-keys') @Allow({ roles: [...STAFF] })
  @ApiOperation({ summary: 'API keys (secrets are never shown again)' })
  keys(@Caller() p: Principal) { return this.dir.listApiKeys(p); }

  @Post('api-keys') @Allow({ roles: [...STAFF] })
  @ApiOperation({ summary: 'Create an API key', description: 'The response contains the key once. Send it as the X-API-Key header.' })
  createKey(@Caller() p: Principal, @Body() dto: CreateApiKeyDto) { return this.dir.createApiKey(p, dto); }

  @Delete('api-keys/:id') @HttpCode(204) @Allow({ roles: [...STAFF] })
  @ApiOperation({ summary: 'Revoke an API key' })
  revokeKey(@Caller() p: Principal, @Id() id: string) { return this.dir.revokeApiKey(p, id); }

  @Get('oauth-clients') @Allow({ roles: [...STAFF] })
  @ApiOperation({ summary: 'OAuth 2.0 clients' })
  clients(@Caller() p: Principal) { return this.dir.listOAuthClients(p); }

  @Post('oauth-clients') @Allow({ roles: [...STAFF] })
  @ApiOperation({ summary: 'Create an OAuth 2.0 client', description: 'The response contains the client secret once. Exchange it at POST /v1/oauth/token.' })
  createClient(@Caller() p: Principal, @Body() dto: CreateOAuthClientDto) { return this.dir.createOAuthClient(p, dto); }

  @Delete('oauth-clients/:id') @HttpCode(204) @Allow({ roles: [...STAFF] })
  @ApiOperation({ summary: 'Revoke an OAuth 2.0 client' })
  revokeClient(@Caller() p: Principal, @Id() id: string) { return this.dir.revokeOAuthClient(p, id); }
}
