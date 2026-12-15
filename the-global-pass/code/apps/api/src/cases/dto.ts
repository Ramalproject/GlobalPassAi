import { CASE_STATUSES, COUNTRY_IDS, type CaseStatus, type CountryId } from '@firmli/visa-core';
import { Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsObject, IsOptional, IsString, IsUUID, Length, Max, MaxLength, Min } from 'class-validator';

export class CreateCaseDto {
  /** Service id from the catalogue, for example "study". */
  @IsString() @Length(1, 64) serviceId: string;
  /** Required for staff and integrations. A client always creates a case for themselves. */
  @IsOptional() @IsUUID() clientId?: string;
  /** Your own reference for this case, for example the lead id in your CRM. */
  @IsOptional() @IsString() @MaxLength(128) externalRef?: string;
}

export class ListCasesDto {
  @IsOptional() @IsIn(CASE_STATUSES) status?: CaseStatus;
  @IsOptional() @IsIn(COUNTRY_IDS) countryId?: CountryId;
  @IsOptional() @IsUUID() clientId?: string;
  @IsOptional() @IsString() @MaxLength(128) externalRef?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number = 1;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize?: number = 25;
}

export class SignConsentDto {
  /** Full name typed by the client as their signature. */
  @IsString() @Length(2, 160) signedName: string;
  /** Must be true: the client accepts every statement returned by GET /cases/{id}. */
  @IsBoolean() accepted: boolean;
}

export class SaveAnswersDto {
  /** Field key to value. Send an empty string to clear an answer. */
  @IsObject() answers: Record<string, string>;
}

export class SkipFormDto {
  @IsBoolean() skipped: boolean;
}

export class CreateRequestDto {
  @IsIn(['question', 'consent']) kind: 'question' | 'consent';
  /** Required for a consent request: what the consent is for. */
  @IsOptional() @IsString() @Length(2, 200) title?: string;
  /** The question, or the exact statement the client agrees to. */
  @IsString() @Length(2, 4000) text: string;
}

export class ReplyDto {
  @IsString() @Length(1, 4000) reply: string;
}

export class GrantDto {
  @IsString() @Length(2, 160) signedName: string;
  @IsBoolean() accepted: boolean;
}
