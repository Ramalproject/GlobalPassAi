import { Transform } from 'class-transformer';
import { Equals, IsBoolean, IsEmail, IsIn, IsInt, IsOptional, IsString, Length, Max, Min } from 'class-validator';

const KINDS = ['bank', 'ca', 'employer', 'school', 'other'] as const;
const trim = ({ value }: { value: unknown }): unknown => (typeof value === 'string' ? value.trim() : value);
const lower = ({ value }: { value: unknown }): unknown => (typeof value === 'string' ? value.trim().toLowerCase() : value);

export class RecordCheckDto {
  @IsIn(['verified', 'rejected']) result: 'verified' | 'rejected';
  /** What proves it: a confirmation number, the name of the person spoken to, the date of the online check. */
  @Transform(trim) @IsString() @Length(3, 255) reference: string;
  @IsOptional() @Transform(trim) @IsString() @Length(0, 500) note?: string;
}

export class IssuerDto {
  @IsIn(KINDS) kind: (typeof KINDS)[number];
  @Transform(trim) @IsString() @Length(2, 160) name: string;
  @Transform(lower) @IsEmail() @Length(5, 254) email: string;
}

export class AskIssuerDto extends IssuerDto {
  /** Account number ending, UDIN, employee number: what lets the issuer find the record. */
  @IsOptional() @Transform(trim) @IsString() @Length(0, 120) reference?: string;
  /** The client's permission to show this document to its issuer. */
  @Equals(true) consent: boolean;
}

export class IssuerAnswerDto {
  @IsIn(['confirm', 'deny']) answer: 'confirm' | 'deny';
  @Transform(trim) @IsString() @Length(2, 160) name: string;
  @Transform(trim) @IsString() @Length(2, 160) title: string;
  @IsOptional() @Transform(trim) @IsString() @Length(0, 500) note?: string;
}

export class ShareReportDto {
  /** Let the person who scans the code open the documents and the evidence, not only read the report. */
  @IsBoolean() includeFiles: boolean;
  /** The client has agreed that the report, and the documents if included, are shown to whoever holds the code. */
  @Equals(true) consent: boolean;
  @IsOptional() @IsInt() @Min(1) @Max(365) days?: number;
}
