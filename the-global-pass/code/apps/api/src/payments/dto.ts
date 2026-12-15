import { CURRENCIES, type Currency } from '@firmli/visa-core';
import { IsIn, IsNumber, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

/** Largest fee accepted, in major units. Keeps every amount inside a 32-bit integer of cents. */
const MAX_FEE = 1_000_000;

export class SetFeeDto {
  @IsIn(CURRENCIES) currency: Currency;
  /** Fee charged by the authority, in major units, for example 185 or 185.50. */
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(MAX_FEE) governmentAmount: number;
  /** The Global Pass's own processing fee, in major units. */
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(MAX_FEE) processingAmount: number;
  /** Processing fee for applications that come through an agent. Leave out or send null to charge agents the same fee. */
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(MAX_FEE) agentProcessingAmount?: number | null;
}

export class RecordPaymentDto {
  /** How the money was received, for example "Bank transfer, receipt 1042". */
  @IsOptional() @IsString() @MaxLength(200) note?: string;
}
