import { NATIONALITY_CODES } from '@firmli/visa-core';
import { IsEmail, IsIn, IsOptional, IsString, Length, Matches, MaxLength, MinLength } from 'class-validator';

const SLUG = /^[a-z0-9](?:[a-z0-9-]{1,61}[a-z0-9])$/;

export class RegisterTenantDto {
  /** Agency name shown to its clients. */
  @IsString() @Length(2, 160) tenantName: string;
  /** Short address of The Global Pass, lowercase letters, digits and hyphens. */
  @Matches(SLUG, { message: 'tenantSlug must be 3-63 lowercase letters, digits or hyphens' }) tenantSlug: string;
  @IsString() @Length(2, 160) name: string;
  @IsEmail() @MaxLength(254) email: string;
  /** At least 12 characters. */
  @IsString() @MinLength(12) @MaxLength(128) password: string;
}

export class SignupDto {
  /** The Global Pass's slug the person is joining. Can be left out when this installation serves a single agency. */
  @IsOptional() @Matches(SLUG) tenant?: string;
  /** A student (client) is active at once. A lawyer or an agent has to be approved by the super admin or an admin first. */
  @IsIn(['client', 'lawyer', 'agent']) role: 'client' | 'lawyer' | 'agent';
  /** Company name. Required for an agent. */
  @IsOptional() @IsString() @Length(2, 160) company?: string;
  @IsString() @Length(2, 160) name: string;
  @IsEmail() @MaxLength(254) email: string;
  /** At least 12 characters. */
  @IsString() @MinLength(12) @MaxLength(128) password: string;
  /** Mobile number: digits with an optional +, spaces or hyphens. Required for a student. */
  @IsOptional() @Matches(/^\+?[0-9 ()-]{6,24}$/, { message: 'Enter a mobile number with digits only, for example +91 98765 43210.' }) phone?: string;
  /** ISO country code of the person's nationality, for example IN. Required for a student. */
  @IsOptional() @IsIn(NATIONALITY_CODES, { message: 'Choose your nationality from the list.' }) nationality?: string;
}

export class LoginDto {
  /** The Global Pass's slug. Can be left out when this installation serves a single agency. */
  @IsOptional() @Matches(SLUG) tenant?: string;
  @IsEmail() @MaxLength(254) email: string;
  @IsString() @MinLength(1) @MaxLength(128) password: string;
}

export class RefreshDto {
  @IsString() @Length(20, 200) refreshToken: string;
}

export class OAuthTokenDto {
  @IsIn(['client_credentials']) grant_type: 'client_credentials';
  /** Omit when the client authenticates with HTTP Basic. */
  @IsOptional() @IsString() @MaxLength(64) client_id?: string;
  @IsOptional() @IsString() @MaxLength(200) client_secret?: string;
  /** Space-separated subset of the client's scopes. Omit for all of them. */
  @IsOptional() @IsString() @MaxLength(400) scope?: string;
}

export class TokenPairDto {
  accessToken: string;
  refreshToken: string;
  tokenType: 'Bearer';
  /** Seconds until the access token expires. */
  expiresIn: number;
}

export class OAuthTokenResponseDto {
  access_token: string;
  token_type: 'Bearer';
  expires_in: number;
  scope: string;
}
