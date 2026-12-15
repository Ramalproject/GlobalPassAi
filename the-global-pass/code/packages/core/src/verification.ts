import { catalog } from './catalog';
import { normaliseDate } from './reading';

/**
 * Document verification: how each kind of document is checked before a lawyer sees the application,
 * and the checks software can run by itself. Software cannot prove a document is genuine. It can show
 * that a document is internally consistent, and it can record that a person confirmed it at the source.
 */

export interface VerifyMethod { id: string; title: string; how: string; url?: string }

const M = (id: string, title: string, how: string, url?: string): VerifyMethod => ({ id, title, how, ...(url ? { url } : {}) });

export const VERIFY_METHODS: Record<string, VerifyMethod> = {
  passport: M('passport', 'Passport check', 'Compare the photo page with the original or a live video call. The portal checks the machine-readable lines at the bottom of the page: their check digits, and that they match the printed number and dates.'),
  aadhaar: M('aadhaar', 'Aadhaar secure QR code', 'Scan the secure QR code on the Aadhaar with the UIDAI app or check the number on myAadhaar. The code is digitally signed by UIDAI, so the name, date of birth and photo it shows must match the card. For the PAN card, confirm the number with the client\'s DigiLocker copy.', 'https://myaadhaar.uidai.gov.in/verifyAadhaar'),
  digilocker: M('digilocker', 'DigiLocker QR code', 'If the document was issued through DigiLocker, scan its QR code on the DigiLocker verification page. Otherwise confirm it with the issuing office.', 'https://verify.digilocker.gov.in/'),
  ielts: M('ielts', 'Language test result', 'Look the Test Report Form number up in the IELTS Results Service and compare name, date and scores. Access is given to recognised organisations and referral partners. For other tests, use the test provider\'s own score verification.', 'https://ielts.org/organisations/ielts-for-organisations/verifying-ielts-results'),
  ca_loa: M('ca_loa', 'Letter of acceptance (Canada)', 'Confirm the letter with the school\'s admissions office, using contact details from the school\'s own website, and check the school is a designated learning institution. After filing, IRCC asks the school itself to verify the letter.', 'https://www.canada.ca/en/immigration-refugees-citizenship/services/study-canada/educational-institutions/loa-verification.html'),
  au_coe: M('au_coe', 'Confirmation of enrolment (Australia)', 'Check the provider and the course on the CRICOS register, then confirm the enrolment with the provider.', 'https://cricos.education.gov.au/'),
  au_status: M('au_status', 'Australian visa (VEVO)', 'Check the visa and its conditions in VEVO with the passport details, with the holder\'s permission, or ask the holder to email the VEVO result.', 'https://immi.homeaffairs.gov.au/visas/already-have-a-visa/check-visa-details-and-conditions/check-conditions-online'),
  uk_status: M('uk_status', 'UK immigration status (share code)', 'Ask the client for a share code and check it on GOV.UK with their date of birth. A share code is valid for 90 days.', 'https://www.gov.uk/check-immigration-status'),
  uk_sponsor: M('uk_sponsor', 'UK sponsor document', 'Confirm the reference with the sponsor (university or employer), using contact details from the sponsor\'s own website, and check the sponsor is on the Home Office register of licensed sponsors.'),
  us_sevis: M('us_sevis', 'SEVIS record and I-901 fee', 'Check the I-901 payment on FMJfee.com with the SEVIS ID, last name and date of birth, and compare the SEVIS ID with the I-20 or DS-2019.', 'https://www.fmjfee.com'),
  us_school: M('us_school', 'US school document', 'Confirm the document with the school\'s designated school official or the programme sponsor, using contact details from their own website.'),
  de_degree: M('de_degree', 'Degree recognition (Germany)', 'Look the university and the degree up in the anabin database. Applicants with Indian degrees also need the APS certificate, which is itself the result of a verification.', 'https://anabin.kmk.org/db/institutionen'),
  bank: M('bank', 'Financial document', 'Confirm the statement or letter with the bank: by its verification code or QR code if it has one, otherwise with the branch, using contact details from the bank\'s own website. Check the balance history for sudden large deposits. A chartered accountant\'s report from India carries an 18-digit UDIN: check it with Verify UDIN on the ICAI portal, and confirm the report with the accountant.', 'https://udin.icai.org'),
  employer: M('employer', 'Employment document', 'Call or email the employer through contact details found independently (company website or registry), and confirm the role, dates and salary.'),
  education: M('education', 'Education document', 'Confirm the certificate with the institution\'s registrar or its online verification service, or through DigiLocker if it was issued there.', 'https://verify.digilocker.gov.in/'),
  civil: M('civil', 'Civil record', 'Check the registration number with the issuing registry, or the QR code if the certificate has one. Check the names and dates against the passport.'),
  government: M('government', 'Government letter or permit', 'Compare the application or permit number with the client\'s online account at the authority, opened by the client on a call or screen share.'),
  host: M('host', 'Host or sponsor document', 'Speak to the host or sponsor directly and confirm identity, status and the support they describe. Check their documents with the method for that document type.'),
  issuer: M('issuer', 'Confirm with the issuer', 'Confirm the document with the organisation that issued it, using contact details you find yourself, never those printed on the document.'),
  visual: M('visual', 'Visual check', 'Check that the file is complete, legible, recent and is what the checklist asks for.'),
};

const BY_DOC: Record<string, string> = {
  passport: 'passport', personal_docs: 'aadhaar', national_id: 'digilocker', second_id: 'digilocker', two_ids: 'digilocker',
  langtest: 'ielts', french: 'ielts', us_tests: 'ielts',
  loa: 'ca_loa', new_loa: 'ca_loa', child_loa: 'ca_loa', enrol: 'ca_loa', pal: 'ca_loa', caq: 'ca_loa',
  coe: 'au_coe', cur_visa: 'government', evisa: 'uk_status', cas: 'uk_sponsor', cos: 'uk_sponsor',
  i20: 'us_sevis', sevis: 'us_sevis', ds2019: 'us_sevis', us_program: 'us_school', opt_rec: 'us_school',
  aps: 'de_degree', recognition: 'de_degree',
  photo: 'visual', resume: 'visual', loe: 'visual', motivation: 'visual', purpose: 'visual', travel_history: 'visual',
};
const BY_WORD: [RegExp, string][] = [
  [/fund|bank|gic|blocked|fin|income|saving|loan|tax|payslip|salary|scholarship|tuition|invest/, 'bank'],
  [/employ|contract|offer|job|work|role|position|duties|leave_letter|exp/, 'employer'],
  [/education|transcript|degree|academic|qualif|completion|attested_degree/, 'education'],
  [/birth|marriage|divorce|death|name_change/, 'civil'],
  [/permit|status|i797|i129|i94|lmia|nomination|aor|ircc|gcms|refusal|petition|ead|eoi|app_ref|app_copy/, 'government'],
  [/host|sponsor|invitation/, 'host'],
];

/** The way one checklist document is verified. Australian and UK status documents use the country's own online check. */
export function verifyMethod(docKey: string, countryId: string): VerifyMethod {
  if (docKey === 'status_doc' || docKey === 'cur_visa' || docKey === 'main_status') {
    if (countryId === 'AU') return VERIFY_METHODS.au_status!;
    if (countryId === 'GB') return VERIFY_METHODS.uk_status!;
  }
  if (countryId === 'DE' && /^(education|transcript|attested_degree)$/.test(docKey)) return VERIFY_METHODS.de_degree!;
  const direct = BY_DOC[docKey];
  if (direct) return VERIFY_METHODS[direct]!;
  return VERIFY_METHODS[BY_WORD.find(([re]) => re.test(docKey))?.[1] ?? 'issuer']!;
}

// ---------- machine-readable zone of a passport (ICAO 9303, two lines of 44 characters) ----------

const WEIGHTS = [7, 3, 1];
const charValue = (c: string): number => (c === '<' ? 0 : c >= '0' && c <= '9' ? Number(c) : c.charCodeAt(0) - 55);
/** The ICAO check digit of a run of characters. */
export const mrzDigit = (text: string): number => [...text].reduce((sum, c, i) => sum + charValue(c) * WEIGHTS[i % 3]!, 0) % 10;

/** Keeps a reader's text only if it has the shape of a passport line: 44 characters of A-Z, 0-9 and "<". */
export function cleanMrz(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const line = raw.toUpperCase().replace(/[\s«]/g, (c) => (c === '«' ? '<<' : ''));
  return /^[A-Z0-9<]{44}$/.test(line) ? line : null;
}

/** YYMMDD from a passport line as a full date. Birth dates lie in the past, expiry dates within 50 years of now. */
function mrzDate(six: string, kind: 'birth' | 'expiry', today: Date): string | null {
  if (!/^\d{6}$/.test(six)) return null;
  const yy = Number(six.slice(0, 2));
  const thisYY = today.getUTCFullYear() % 100;
  const century = today.getUTCFullYear() - thisYY;
  const year = kind === 'birth' ? (yy > thisYY ? century - 100 + yy : century + yy) : (yy > thisYY + 50 ? century - 100 + yy : century + yy);
  return normaliseDate(`${year}-${six.slice(2, 4)}-${six.slice(4, 6)}`);
}

export interface MrzResult { valid: boolean; number: string; nationality: string; dob: string | null; sex: string; expiry: string | null }

/** Reads the second line of a passport and checks its four field check digits and the overall one. */
export function checkMrz(line2: string, today = new Date()): MrzResult {
  const number = line2.slice(0, 9);
  const birth = line2.slice(13, 19);
  const expiry = line2.slice(21, 27);
  const personal = line2.slice(28, 42);
  const digit = (at: number): number => Number(line2[at]);
  const valid = /^[A-Z0-9<]{44}$/.test(line2)
    && mrzDigit(number) === digit(9) && mrzDigit(birth) === digit(19) && mrzDigit(expiry) === digit(27)
    && (line2[42] === '<' ? /^<+$/.test(personal) : mrzDigit(personal) === digit(42))
    && mrzDigit(line2.slice(0, 10) + line2.slice(13, 20) + line2.slice(21, 43)) === digit(43);
  return { valid, number: number.replace(/</g, ''), nationality: line2.slice(10, 13).replace(/</g, ''), dob: mrzDate(birth, 'birth', today), sex: line2[20] === '<' ? 'X' : line2[20]!, expiry: mrzDate(expiry, 'expiry', today) };
}

export interface AutoCheck { id: string; label: string; pass: boolean; detail: string }

const EXPIRY_KEYS = ['passport_expiry', 'permit_expiry'];
const monthsAhead = (today: Date, months: number): string => new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + months, today.getUTCDate())).toISOString().slice(0, 10);

/**
 * Checks the portal runs by itself on what was read from a file. Values whose key starts with "_" are reader extras
 * (the passport lines), not form answers. A failed check is a reason to look closer, a passed one is not proof.
 */
export function autoChecks(docKey: string, values: Record<string, string> | null | undefined, today = new Date()): AutoCheck[] {
  const out: AutoCheck[] = [];
  if (!values) return out;
  const now = today.toISOString().slice(0, 10);
  if (docKey === 'passport') {
    const line2 = values._mrz2;
    if (!line2) out.push({ id: 'mrz', label: 'Machine-readable lines', pass: false, detail: 'The two lines at the bottom of the photo page could not be read. Ask for a sharper scan of the whole page.' });
    else {
      const mrz = checkMrz(line2, today);
      out.push({ id: 'mrz', label: 'Check digits of the machine-readable lines', pass: mrz.valid, detail: mrz.valid ? 'All five check digits are correct.' : 'A check digit is wrong. The page was altered or misread: compare with the original.' });
      if (mrz.valid) {
        const same = (label: string, printed: string | undefined, coded: string | null): void => {
          if (printed && coded) out.push({ id: `match_${label}`, label: `Printed ${label} matches the machine-readable lines`, pass: printed.replace(/\s/g, '').toUpperCase() === coded.toUpperCase(), detail: `Printed: ${printed}. Coded: ${coded}.` });
        };
        same('passport number', values.passport_no, mrz.number);
        same('date of birth', values.dob, mrz.dob);
        same('expiry date', values.passport_expiry, mrz.expiry);
      }
    }
    if (values.passport_expiry) out.push({ id: 'validity', label: 'Valid for at least six more months', pass: values.passport_expiry >= monthsAhead(today, 6), detail: `Expires ${values.passport_expiry}.` });
  }
  for (const key of EXPIRY_KEYS) {
    if (key === 'passport_expiry' || !values[key]) continue;
    out.push({ id: 'not_expired', label: 'Not expired', pass: values[key]! >= now, detail: `Valid until ${values[key]}.` });
  }
  return out;
}

export type CheckStatus = 'none' | 'pending' | 'verified' | 'rejected';

/** Who can be asked by email to confirm a document they issued. */
export const ISSUER_KINDS = { bank: 'Bank', ca: 'Chartered accountant', employer: 'Employer', school: 'School or university', other: 'Other issuer' } as const;
export type IssuerKind = keyof typeof ISSUER_KINDS;
const EMAIL_METHODS = new Set(['bank', 'employer', 'education', 'issuer', 'host', 'ca_loa', 'au_coe', 'uk_sponsor', 'us_school']);
/** Whether a confirmation request by email makes sense for this document. Government records are checked online instead. */
export const canAskIssuer = (docKey: string, countryId: string): boolean => EMAIL_METHODS.has(verifyMethod(docKey, countryId).id);
export const documentName = (docKey: string): string => catalog.documents[docKey]?.name ?? docKey;
