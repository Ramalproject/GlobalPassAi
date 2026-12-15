import { COUNTRY_IDS, NATIONALITY_CODES, SCOPES, type CountryId, type Scope } from '@firmli/visa-core';
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsBoolean, IsEmail, IsFQDN, IsIn, IsInt, IsISO8601, IsOptional, Matches, IsString, IsUrl, Length, Max, MaxLength, Min, MinLength } from 'class-validator';

const AREAS = ['study', 'work', 'live', 'visit', 'family', 'other'] as const;

export class CreateUserDto {
  @IsString() @Length(2, 160) name: string;
  @IsEmail() @MaxLength(254) email: string;
  /** The super admin is created only at installation. */
  @IsIn(['admin', 'lawyer', 'client', 'agent']) role: 'admin' | 'lawyer' | 'client' | 'agent';
  /** Company name, for an agent. */
  @IsOptional() @IsString() @Length(2, 160) company?: string;
  /** Initial password, at least 12 characters. Omit for people who will only use single sign-on. */
  @IsOptional() @IsString() @MinLength(12) @MaxLength(128) password?: string;
}

export class AddStudentDto {
  @IsString() @Length(2, 160) name: string;
  @IsEmail() @MaxLength(254) email: string;
  @Matches(/^\+?[0-9 ()-]{6,24}$/, { message: 'Enter a mobile number with digits only, for example +91 98765 43210.' }) phone: string;
  @IsIn(NATIONALITY_CODES, { message: 'Choose the nationality from the list.' }) nationality: string;
  /** First password of the student, at least 12 characters. The student uses it to sign in and sign the consent. */
  @IsString() @MinLength(12) @MaxLength(128) password: string;
}

export class UpdateUserDto {
  @IsOptional() @IsString() @Length(2, 160) name?: string;
  @IsOptional() @IsIn(['active', 'disabled']) status?: 'active' | 'disabled';
}

export class UpsertLawyerDto {
  /** A user of this portal whose role is "lawyer". */
  @IsString() @Length(36, 36) userId: string;
  @IsIn(COUNTRY_IDS) countryId: CountryId;
  /** Index of the licensed role in GET /catalog/countries -> agents.roles. Only roles that may file are accepted. */
  @IsInt() @Min(0) @Max(10) roleIndex: number;
  /** Required whenever the regulator issues a number for that role. */
  @IsOptional() @IsString() @MaxLength(64) licenceNumber?: string;
  @IsArray() @ArrayMinSize(1) @ArrayUnique() @IsIn(AREAS, { each: true }) practiceAreas: string[];
  @IsOptional() @IsBoolean() active?: boolean;
}

export class UpsertSsoDto {
  /** Issuer URL of the OpenID Connect provider, exactly as in its discovery document. */
  @IsUrl({ protocols: ['https'], require_protocol: true }) @MaxLength(255) issuer: string;
  @IsString() @Length(1, 255) clientId: string;
  @IsString() @Length(1, 512) clientSecret: string;
  /** Email domains allowed to sign in. At least one, so nobody outside The Global Pass can be provisioned. */
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(20) @IsFQDN({}, { each: true }) allowedDomains: string[];
  /** Role given to a person who signs in for the first time. */
  @IsIn(['admin', 'lawyer', 'client']) defaultRole: 'admin' | 'lawyer' | 'client';
  @IsOptional() @IsBoolean() enabled?: boolean;
}

export class CreateApiKeyDto {
  @IsString() @Length(2, 120) name: string;
  @IsArray() @ArrayMinSize(1) @ArrayUnique() @IsIn(SCOPES, { each: true }) scopes: Scope[];
  /** Optional expiry date. Keys without one work until revoked. */
  @IsOptional() @IsISO8601() expiresAt?: string;
}

export class CreateOAuthClientDto {
  @IsString() @Length(2, 120) name: string;
  @IsArray() @ArrayMinSize(1) @ArrayUnique() @IsIn(SCOPES, { each: true }) scopes: Scope[];
}
