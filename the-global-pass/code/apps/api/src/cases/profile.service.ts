import { BadRequestException, ForbiddenException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { nationalityName, optionsOf, profileFields, profileProgress, profileSections, validateAnswer, type AnswerMap } from '@firmli/visa-core';
import { Op } from 'sequelize';
import { Sequelize } from 'sequelize-typescript';
import { AuditService } from '../common/audit.service';
import type { Principal } from '../common/principal';
import { AnswerRow, User } from '../database/models';

/**
 * A client's profile: the general details every application asks for, entered once.
 * The values are the client's shared answers, so the forms of every application already hold them.
 */
@Injectable()
export class ProfileService {
  constructor(
    private readonly sequelize: Sequelize,
    private readonly audit: AuditService,
    @InjectModel(User) private readonly users: typeof User,
    @InjectModel(AnswerRow) private readonly answers: typeof AnswerRow,
  ) {}

  /** A client reads and writes their own profile. An agent may do so for one of their own students. */
  private async owner(p: Principal, clientId?: string): Promise<User> {
    if (p.role === 'client') return this.find(p.tenantId, p.id);
    if (p.role !== 'agent') throw new ForbiddenException('Only a student or their agent can open a profile.');
    if (!clientId) throw new BadRequestException('Say which student: add clientId.');
    const student = await this.find(p.tenantId, clientId);
    if (student.agentId !== p.id) throw new NotFoundException('Student not found.');
    return student;
  }

  private async find(tenantId: string, id: string): Promise<User> {
    const user = await this.users.findOne({ where: { id, tenantId, role: 'client' } });
    if (!user) throw new NotFoundException('Student not found.');
    return user;
  }

  async get(p: Principal, clientId?: string) {
    const user = await this.owner(p, clientId);
    const fields = profileFields();
    const rows = await this.answers.findAll({ where: { tenantId: user.tenantId, clientId: user.id, answerKey: { [Op.in]: [...fields.keys()] } } });
    const map: AnswerMap = Object.fromEntries(rows.map((r) => [r.answerKey, { value: r.value, confirmed: r.confirmed, source: r.source }]));
    return {
      account: { id: user.id, name: user.name, email: user.email, phone: user.phone, nationality: nationalityName(user.nationality) },
      progress: profileProgress(map),
      sections: profileSections().map((s) => ({
        id: s.id, title: s.title,
        fields: s.fields.map((f) => ({ key: f.key, label: f.label, type: f.type, options: optionsOf(f), value: map[f.key]?.value ?? '', confirmed: map[f.key]?.confirmed ?? false, source: map[f.key]?.source ?? null })),
      })),
    };
  }

  /** Stores the details typed in the profile. Unknown keys and invalid values are rejected, never silently dropped. */
  async save(p: Principal, input: Record<string, string>, clientId?: string) {
    const user = await this.owner(p, clientId);
    const fields = profileFields();
    const entries = Object.entries(input);
    if (!entries.length || entries.length > 100) throw new BadRequestException('Send between 1 and 100 details.');
    const errors: string[] = [];
    for (const [k, v] of entries) {
      const f = fields.get(k);
      if (!f) errors.push(`${k}: not a profile field`);
      else if (typeof v !== 'string') errors.push(`${f.label}: must be text`);
      else { const e = validateAnswer(f, v.trim()); if (e) errors.push(e); }
    }
    if (errors.length) throw new UnprocessableEntityException({ message: 'Some details are not valid.', errors });

    await this.sequelize.transaction(async (transaction) => {
      for (const [k, raw] of entries) {
        const value = raw.trim();
        const where = { tenantId: user.tenantId, clientId: user.id, answerKey: k };
        if (value === '') await this.answers.destroy({ where, transaction });
        else await this.answers.upsert({ ...where, value, confirmed: true, source: 'profile' }, { transaction });
      }
    });
    // Which details changed, never their values.
    await this.audit.record({ action: 'profile.update', principal: p, entity: 'user', entityId: user.id, meta: { fields: entries.map(([k]) => k) } });
    return this.get(p, clientId);
  }
}
