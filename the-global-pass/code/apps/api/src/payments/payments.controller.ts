import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query, type RawBodyRequest, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiExcludeEndpoint, ApiOperation, ApiQuery, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { Allow, Caller, isStaff, type Principal, Public } from '../common/principal';
import { RecordPaymentDto, SetFeeDto } from './dto';
import { FeesService } from './fees.service';
import { PaymentsService } from './payments.service';

const Id = () => Param('id', new ParseUUIDPipe({ version: '4' }));
const viaAgent = (p: Principal): boolean => p.kind === 'user' && p.role === 'agent';
/** An agent is quoted the agent fee. Only staff see both fees side by side. */
const forCaller = <T extends { agentProcessing: number | null }>(p: Principal, f: T): T => (isStaff(p) ? f : { ...f, agentProcessing: null });

@ApiTags('Fees') @ApiBearerAuth() @ApiSecurity('api-key') @ApiSecurity('oauth2')
@Controller({ path: 'fees', version: '1' })
export class FeesController {
  constructor(private readonly fees: FeesService) {}

  @Get() @Allow({ scopes: ['catalog:read'] })
  @ApiQuery({ name: 'countryId', required: false, example: 'CA' })
  @ApiOperation({ summary: 'Fees of every service for this portal', description: 'Amounts are integers in minor units (cents). "source" says whether The Global Pass set the fee or the catalogue figure applies.' })
  list(@Caller() p: Principal, @Query('countryId') countryId?: string) { return this.fees.list(p.tenantId, countryId?.slice(0, 2), viaAgent(p)).then((all) => all.map((f) => forCaller(p, f))); }

  @Get(':serviceId') @Allow({ scopes: ['catalog:read'] })
  @ApiOperation({ summary: 'Fees of one service' })
  one(@Caller() p: Principal, @Param('serviceId') serviceId: string) { return this.fees.one(p.tenantId, serviceId.slice(0, 64), viaAgent(p)).then((f) => forCaller(p, f)); }

  @Put(':serviceId') @Allow({ roles: ['superadmin', 'admin'] })
  @ApiOperation({ summary: 'Set the government fee and the processing fee of a service' })
  set(@Caller() p: Principal, @Param('serviceId') serviceId: string, @Body() dto: SetFeeDto) { return this.fees.set(p, serviceId.slice(0, 64), dto); }

  @Delete(':serviceId') @Allow({ roles: ['superadmin', 'admin'] })
  @ApiOperation({ summary: 'Remove The Global Pass fee, so the catalogue figure applies again' })
  reset(@Caller() p: Principal, @Param('serviceId') serviceId: string) { return this.fees.reset(p, serviceId.slice(0, 64)); }
}

@ApiTags('Payments') @ApiBearerAuth() @ApiSecurity('api-key') @ApiSecurity('oauth2')
@Controller({ path: 'cases/:id/payment', version: '1' })
export class CasePaymentController {
  constructor(private readonly payments: PaymentsService) {}

  @Get() @Allow({ scopes: ['cases:read'] })
  @ApiOperation({ summary: 'Fees and payment state of a case' })
  get(@Caller() p: Principal, @Id() id: string) { return this.payments.state(p, id); }

  @Post('checkout') @HttpCode(200) @Throttle({ default: { limit: 10, ttl: 60_000 } }) @Allow({ roles: ['client', 'agent', 'admin', 'superadmin'] })
  @ApiOperation({ summary: 'Start a payment', description: 'Returns the address of the payment provider’s hosted page. Needs every document, form and the consent to be complete. The amount is taken from the portal’s fees.' })
  checkout(@Caller() p: Principal, @Id() id: string) { return this.payments.checkout(p, id); }

  @Post('confirm') @HttpCode(200) @Throttle({ default: { limit: 20, ttl: 60_000 } }) @Allow({ scopes: ['cases:read'] })
  @ApiOperation({ summary: 'Check an open payment with the provider', description: 'Called when the client returns from the payment page. The provider is asked directly; nothing from the browser is trusted.' })
  confirm(@Caller() p: Principal, @Id() id: string) { return this.payments.confirm(p, id); }

  @Post('record') @HttpCode(200) @Allow({ roles: ['admin', 'superadmin'] })
  @ApiOperation({ summary: 'Record fees received outside the gateway', description: 'For cash or bank transfer. Written to the audit log.' })
  record(@Caller() p: Principal, @Id() id: string, @Body() dto: RecordPaymentDto) { return this.payments.recordManual(p, id, dto.note); }
}

@Controller({ path: 'payments/webhook', version: '1' })
export class PaymentWebhookController {
  constructor(private readonly payments: PaymentsService) {}

  /** Called by the payment provider. Authenticated by the signature over the raw request body. */
  @Public() @Post(':provider') @HttpCode(200) @ApiExcludeEndpoint()
  receive(@Param('provider') provider: string, @Req() req: RawBodyRequest<Request>) { return this.payments.webhook(provider, req.rawBody, req.headers); }
}
