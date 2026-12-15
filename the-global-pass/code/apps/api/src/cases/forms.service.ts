import { BadRequestException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { answerFor, catalog, clientForms, formDefinition, formStatus, optionsOf, scopedKey, validateAnswer, type FormDefinition, type FormField } from '@firmli/visa-core';
import { Sequelize } from 'sequelize-typescript';
import type { Principal } from '../common/principal';
import { AnswerRow, Case } from '../database/models';
import { CasesService, type LoadedCase } from './cases.service';

@Injectable()
export class FormsService {
  constructor(
    private readonly sequelize: Sequelize,
    private readonly cases: CasesService,
    @InjectModel(AnswerRow) private readonly answers: typeof AnswerRow,
    @InjectModel(Case) private readonly caseRows: typeof Case,
  ) {}

  private definition(c: LoadedCase, code: string): FormDefinition {
    if (!c.service.forms.includes(code)) throw new NotFoundException('This form is not part of this application.');
    const def = formDefinition(code, c.service);
    if (def.filledBy !== 'client') throw new BadRequestException(`${code} is not filled by the client.`);
    return def;
  }

  private key(c: LoadedCase, f: FormField): string {
    return f.scoped ? scopedKey(c.row.id, f.key) : f.key;
  }

  /** The form with its sections, each field's current answer, and its completion state. */
  async get(p: Principal, caseId: string, code: string) {
    const c = await this.cases.load(p, caseId);
    const def = this.definition(c, code);
    const map = await this.cases.answerMap(c.row);
    const meta = catalog.forms[code]!;
    const mine = clientForms(c.service).filter((x) => !c.row.skippedForms.includes(x));
    const at = mine.indexOf(code);
    return {
      code, title: meta.title, authority: meta.authority, officialUrl: meta.url, online: meta.online, appointment: meta.appointment,
      countryId: c.row.countryId,
      locked: c.row.status === 'in_review' || c.row.status === 'filed',
      status: formStatus(def, c.row.id, map, { saved: c.row.savedForms.includes(code), skipped: c.row.skippedForms.includes(code) }),
      previous: at > 0 ? mine[at - 1] : null,
      next: at >= 0 && at < mine.length - 1 ? mine[at + 1] : null,
      sections: def.sections.map((s) => ({
        id: s.id, title: s.title,
        fields: s.fields.map((f) => {
          const a = answerFor(f, c.row.id, map);
          return { key: f.key, label: f.label, type: f.type, required: f.required, options: optionsOf(f), value: a?.value ?? '', confirmed: a?.confirmed ?? false, source: a?.source ?? null };
        }),
      })),
    };
  }

  /** Stores answers typed by the client. Unknown keys and invalid values are rejected, never silently dropped. */
  async saveAnswers(p: Principal, caseId: string, code: string, input: Record<string, string>) {
    const c = await this.cases.loadEditable(p, caseId);
    const def = this.definition(c, code);
    const fields = new Map(def.fields.map((f) => [f.key, f]));
    const entries = Object.entries(input);
    if (!entries.length || entries.length > 200) throw new BadRequestException('Send between 1 and 200 answers.');
    const errors: string[] = [];
    for (const [k, v] of entries) {
      const f = fields.get(k);
      if (!f) errors.push(`${k}: not a field of ${code}`);
      else if (typeof v !== 'string') errors.push(`${f.label}: must be text`);
      else { const e = validateAnswer(f, v.trim()); if (e) errors.push(e); }
    }
    if (errors.length) throw new UnprocessableEntityException({ message: 'Some answers are not valid.', errors });

    await this.sequelize.transaction(async (transaction) => {
      for (const [k, raw] of entries) {
        const value = raw.trim();
        const where = { tenantId: c.row.tenantId, clientId: c.row.clientId, answerKey: this.key(c, fields.get(k)!) };
        if (value === '') await this.answers.destroy({ where, transaction });
        else await this.answers.upsert({ ...where, value, confirmed: true, source: 'client' }, { transaction });
      }
      // An edit after saving means the saved copy is stale until the client saves again.
      if (c.row.savedForms.includes(code)) await this.caseRows.update({ savedForms: c.row.savedForms.filter((x) => x !== code) }, { where: { id: c.row.id, tenantId: c.row.tenantId }, transaction });
    });
    return this.get(p, caseId, code);
  }

  /** Saving confirms every answer on the form and marks it as submitted to the application. */
  async save(p: Principal, caseId: string, code: string) {
    const c = await this.cases.loadEditable(p, caseId);
    const def = this.definition(c, code);
    const map = await this.cases.answerMap(c.row);
    const missing = def.fields.filter((f) => f.required && !answerFor(f, c.row.id, map)?.value).map((f) => f.label);
    if (missing.length) throw new UnprocessableEntityException({ message: `${missing.length} required answer(s) missing. The form is not saved.`, missing });

    await this.sequelize.transaction(async (transaction) => {
      for (const f of def.fields) {
        const a = answerFor(f, c.row.id, map);
        if (!a?.value || a.confirmed) continue;
        // Values read from a document become the client's own once they save the form.
        await this.answers.upsert({ tenantId: c.row.tenantId, clientId: c.row.clientId, answerKey: this.key(c, f), value: a.value, confirmed: true, source: a.source ?? 'client' }, { transaction });
      }
      const saved = [...new Set([...c.row.savedForms, code])];
      await this.caseRows.update({ savedForms: saved }, { where: { id: c.row.id, tenantId: c.row.tenantId }, transaction });
    });
    await this.cases.log(c.row, p, 'form', `${code} saved`);
    return this.get(p, caseId, code);
  }

  /** Marks a conditional form as not applicable. The main application form cannot be skipped. */
  async skip(p: Principal, caseId: string, code: string, skipped: boolean) {
    const c = await this.cases.loadEditable(p, caseId);
    this.definition(c, code);
    if (clientForms(c.service)[0] === code) throw new BadRequestException('The main application form cannot be skipped.');
    const next = skipped ? [...new Set([...c.row.skippedForms, code])] : c.row.skippedForms.filter((x) => x !== code);
    await this.caseRows.update({ skippedForms: next }, { where: { id: c.row.id, tenantId: c.row.tenantId } });
    await this.cases.log(c.row, p, 'form', skipped ? `${code} marked as not applicable` : `${code} marked as applicable again`);
    return this.cases.view(p, caseId);
  }
}
