import { ConflictException, Inject, Injectable } from '@nestjs/common';
import { z } from 'zod';
import { Database, sessionOptions } from './database';
import { hashPassword } from './credentials';
import { Principal, requireRole } from './security';
import { audit, identifier, missing, parse, uuid } from './utils';
const role = z.enum(['admin', 'planner', 'reviewer', 'crew', 'viewer']);
const userInput = z
  .object({
    email: z
      .string()
      .email()
      .max(320)
      .transform((s) => s.toLowerCase()),
    name: z.string().trim().min(2).max(120),
    role,
    password: z.string().min(12).max(1024),
  })
  .strict();
const userView = (r: any) => ({
  id: r.id,
  tenantId: r.tenant_id,
  name: r.name,
  email: r.email,
  role: r.role,
  active: r.active,
  createdAt: r.created_at,
});
@Injectable()
export class UsersService {
  constructor(@Inject(Database) readonly db: Database) {}
  async list(actor: Principal) {
    requireRole(actor, 'admin');
    const rows = await this.db
      .collection('users')
      .find(
        { tenant_id: actor.tenantId },
        {
          projection: {
            _id: 0,
            id: 1,
            tenant_id: 1,
            name: 1,
            email: 1,
            role: 1,
            active: 1,
            created_at: 1,
          },
        },
      )
      .sort({ name: 1 })
      .toArray();
    return rows.map(userView);
  }
  async create(actor: Principal, body: unknown) {
    requireRole(actor, 'admin');
    const input = parse(userInput, body),
      hash = await hashPassword(input.password);
    return this.db.tx(async (c) => {
      const id = uuid();
      const row = {
        id,
        tenant_id: actor.tenantId,
        email: input.email,
        name: input.name,
        role: input.role,
        password_hash: hash,
        active: true,
        created_at: new Date(),
      };
      await c.collection('users').insertOne({ ...row }, sessionOptions(c));
      await audit(c, actor, 'user.created', 'user', id, { role: input.role });
      return userView(row);
    });
  }
  async update(actor: Principal, id: string, body: unknown) {
    requireRole(actor, 'admin');
    identifier(id);
    const input = parse(
        z
          .object({
            name: z.string().trim().min(2).max(120).optional(),
            role: role.optional(),
            active: z.boolean().optional(),
            password: z.string().min(12).max(1024).optional(),
          })
          .strict()
          .refine((v) => Object.keys(v).length > 0, 'Provide a change.'),
        body,
      ),
      hash = input.password ? await hashPassword(input.password) : undefined;
    return this.db.tx(async (c) => {
      const opts = sessionOptions(c);
      // Serialize all role changes in a tenant so two concurrent demotions cannot remove both administrators.
      await c
        .collection('tenants')
        .updateOne({ id: actor.tenantId }, { $set: { _role_lock_at: new Date() } }, opts);
      const old = await c
        .collection('users')
        .findOne({ tenant_id: actor.tenantId, id }, { ...opts, projection: { _id: 0 } });
      if (!old) missing('User');
      const next = {
        ...old,
        name: input.name ?? old.name,
        role: input.role ?? old.role,
        active: input.active ?? old.active,
        password_hash: hash ?? old.password_hash,
      };
      if (old.role === 'admin' && old.active && (!next.active || next.role !== 'admin')) {
        const count = await c
          .collection('users')
          .countDocuments({ tenant_id: actor.tenantId, role: 'admin', active: true }, opts);
        if (count <= 1)
          throw new ConflictException(
            'The last active administrator cannot be demoted or deactivated.',
          );
      }
      await c.collection('users').updateOne(
        { tenant_id: actor.tenantId, id },
        {
          $set: {
            name: next.name,
            role: next.role,
            active: next.active,
            password_hash: next.password_hash,
          },
        },
        opts,
      );
      if (hash || input.role !== undefined || input.active !== undefined)
        await c.collection('sessions').deleteMany({ user_id: id }, opts);
      await audit(c, actor, 'user.updated', 'user', id, {
        fields: Object.keys(input).filter((k) => k !== 'password'),
        passwordChanged: !!hash,
      });
      return userView(next);
    });
  }
}
