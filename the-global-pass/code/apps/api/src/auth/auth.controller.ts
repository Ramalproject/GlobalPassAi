import { Body, Controller, Get, Headers, HttpCode, Ip, Param, Post, Query, Res } from '@nestjs/common';
import { ApiBasicAuth, ApiBearerAuth, ApiConsumes, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { Caller, type Principal, Public } from '../common/principal';
import { AuthService } from './auth.service';
import { LoginDto, OAuthTokenDto, OAuthTokenResponseDto, RefreshDto, RegisterTenantDto, SignupDto, TokenPairDto } from './dto';
import { SsoService } from './sso.service';
import { TokenService } from './token.service';

/** Ten attempts a minute per address on anything that takes a secret. */
const STRICT = { default: { limit: 10, ttl: 60_000 } };

@ApiTags('Auth')
@Controller({ path: 'auth', version: '1' })
export class AuthController {
  constructor(private readonly auth: AuthService, private readonly sso: SsoService, private readonly tokens: TokenService) {}

  @Public() @Throttle(STRICT) @Post('register')
  @ApiOperation({ summary: 'First installation only: create the company and its super admin', description: 'Refused once the portal is set up.' })
  @ApiOkResponse({ type: TokenPairDto })
  register(@Body() dto: RegisterTenantDto, @Ip() ip: string) {
    return this.auth.registerTenant(dto, ip);
  }

  @Public() @Throttle(STRICT) @Post('signup')
  @ApiOperation({ summary: 'Register as a student, an agent or a lawyer', description: 'A student receives a token pair. A lawyer receives { "pending": true } and can sign in after The Global Pass approves the account.' })
  signup(@Body() dto: SignupDto, @Ip() ip: string) {
    return this.auth.signup(dto, ip);
  }

  @Public() @Throttle(STRICT) @Post('login') @HttpCode(200)
  @ApiOperation({ summary: 'Sign in with email and password' })
  @ApiOkResponse({ type: TokenPairDto })
  login(@Body() dto: LoginDto, @Ip() ip: string, @Headers('user-agent') userAgent?: string) {
    return this.auth.login(dto, { ip, userAgent: userAgent ?? null });
  }

  @Public() @Throttle(STRICT) @Post('refresh') @HttpCode(200)
  @ApiOperation({ summary: 'Rotate a refresh token', description: 'Each refresh token works once. Reusing one revokes the whole session.' })
  @ApiOkResponse({ type: TokenPairDto })
  refresh(@Body() dto: RefreshDto, @Headers('user-agent') userAgent?: string) {
    return this.auth.refresh(dto.refreshToken, userAgent ?? null);
  }

  @Public() @Post('logout') @HttpCode(204)
  @ApiOperation({ summary: 'End the session that owns this refresh token' })
  async logout(@Body() dto: RefreshDto): Promise<void> {
    await this.tokens.revoke(dto.refreshToken);
  }

  @Get('me') @ApiBearerAuth()
  @ApiOperation({ summary: 'The signed-in user, their agency and, for lawyers, their country' })
  me(@Caller() p: Principal) {
    return this.auth.me(p.id, p.tenantId);
  }

  @Public() @Throttle(STRICT) @Get('sso/:tenant/start')
  @ApiOperation({ summary: 'Start single sign-on', description: 'Redirects the browser to the portal’s identity provider (OpenID Connect, code flow with PKCE).' })
  async ssoStart(@Param('tenant') tenant: string, @Query('redirect') redirect: string | undefined, @Res() res: Response): Promise<void> {
    res.redirect(302, await this.sso.start(tenant, redirect));
  }

  @Public() @Throttle(STRICT) @Get('sso/:tenant/callback')
  @ApiOperation({ summary: 'Single sign-on callback', description: 'Called by the identity provider. Redirects to the web app with a single-use code valid for 60 seconds.' })
  async ssoCallback(@Param('tenant') tenant: string, @Query('code') code: string | undefined, @Query('state') state: string | undefined, @Ip() ip: string, @Res() res: Response): Promise<void> {
    res.redirect(302, await this.sso.callback(tenant, code, state, ip));
  }
}

@ApiTags('OAuth 2.0')
@Controller({ path: 'oauth', version: '1' })
export class OAuthController {
  constructor(private readonly auth: AuthService) {}

  @Public() @Throttle(STRICT) @Post('token') @HttpCode(200)
  @ApiBasicAuth() @ApiConsumes('application/x-www-form-urlencoded', 'application/json')
  @ApiOperation({ summary: 'Client credentials grant', description: 'For server-to-server calls from another CRM. Authenticate with HTTP Basic or with client_id and client_secret in the body.' })
  @ApiOkResponse({ type: OAuthTokenResponseDto })
  token(@Body() dto: OAuthTokenDto, @Headers('authorization') authorization: string | undefined, @Ip() ip: string, @Res({ passthrough: true }) res: Response) {
    res.setHeader('Cache-Control', 'no-store');
    return this.auth.clientCredentials(dto, authorization, ip);
  }
}
