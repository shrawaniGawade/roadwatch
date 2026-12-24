import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  HttpException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { checkPassword, digest } from './credentials';
export { checkPassword, digest, hashPassword } from './credentials';
import { Request } from 'express';
import { Database } from './database';

export const SESSION_COOKIE = 'roadwatch_session';
export interface Principal {
  id: string;
  tenantId: string;
  name: string;
  email: string;
  role: string;
  deviceId?: string;
}
export type AuthedRequest = Request & { actor: Principal };
export function requireRole(actor: Principal, ...roles: string[]) {
  if (!roles.includes(actor.role))
    throw new ForbiddenException({
      message: 'Your role cannot perform this action.',
      code: 'forbidden',
    });
}
export function validateOrigin(req: Request) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return;
  const allowed = (process.env.ALLOWED_ORIGINS || 'http://localhost:3000,http://127.0.0.1:3000')
    .split(',')
    .map((s) => s.trim());
  const origin = req.get('origin');
  if ((origin && !allowed.includes(origin)) || (!origin && req.cookies?.[SESSION_COOKIE])) {
    throw new ForbiddenException({
      message: 'A trusted Origin header is required for browser writes.',
      code: 'invalid_origin',
    });
  }
}
@Injectable()
export class AuthService {
  constructor(@Inject(Database) readonly db: Database) {}
  async login(email: string, password: string, ip: string) {
    // Persistent per-address and per-account limits; failed attempts survive process restarts.
    const nowDate = new Date();
    const cutoff = new Date(nowDate.getTime() - 15 * 60 * 1000);
    for (const key of [`ip:${digest(ip)}`, `email:${digest(email.toLowerCase())}`]) {
      const result = await this.db.collection('login_limits').findOneAndUpdate(
        { key },
        [
          {
            $set: {
              key,
              attempts: {
                $cond: {
                  if: {
                    $or: [
                      { $eq: [{ $ifNull: ['$started_at', null] }, null] },
                      { $lt: ['$started_at', cutoff] },
                    ],
                  },
                  then: 1,
                  else: { $add: [{ $ifNull: ['$attempts', 0] }, 1] },
                },
              },
              started_at: {
                $cond: {
                  if: {
                    $or: [
                      { $eq: [{ $ifNull: ['$started_at', null] }, null] },
                      { $lt: ['$started_at', cutoff] },
                    ],
                  },
                  then: nowDate,
                  else: '$started_at',
                },
              },
            },
          },
        ],
        { upsert: true, returnDocument: 'after', projection: { _id: 0, attempts: 1 } },
      );
      const limit = key.startsWith('ip:') ? 200 : 20;
      if ((result?.attempts ?? 0) > limit)
        throw new HttpException(
          { message: 'Too many login attempts. Try again in 15 minutes.', code: 'rate_limited' },
          429,
        );
    }
    const u = await this.db
      .collection('users')
      .findOne({ email: email.toLowerCase(), active: true }, { projection: { _id: 0 } });
    const valid = await checkPassword(
      password,
      u?.password_hash || `scrypt:missing:${'0'.repeat(128)}`,
    );
    if (!u || !valid)
      throw new UnauthorizedException({
        message: 'Email or password is incorrect.',
        code: 'invalid_credentials',
      });
    // Successful authentication resets only that account's failure counter. The broader IP abuse budget remains intact.
    await this.db
      .collection('login_limits')
      .deleteOne({ key: `email:${digest(email.toLowerCase())}` });
    const token = randomBytes(32).toString('base64url');
    const createdAt = new Date();
    const expiresAt = new Date(createdAt.getTime() + 12 * 60 * 60 * 1000);
    await this.db.collection('sessions').insertOne({
      token_hash: digest(token),
      user_id: u.id,
      created_at: createdAt,
      expires_at: expiresAt,
    });
    return { token, user: this.principal(u) };
  }
  principal(row: any): Principal {
    return {
      id: row.id,
      tenantId: row.tenant_id,
      email: row.email,
      name: row.name,
      role: row.role,
    };
  }
  async authenticate(req: Request): Promise<Principal> {
    const bearer = req.get('authorization');
    if (bearer?.startsWith('Bearer ')) {
      const allowed =
        (req.method === 'POST' &&
          ['/v1/uploads', '/v1/surveys', '/v1/devices/heartbeat'].includes(req.path)) ||
        (req.method === 'POST' && /^\/v1\/surveys\/[a-f0-9-]+\/complete$/.test(req.path));
      if (!allowed)
        throw new ForbiddenException({
          message: 'Device credentials cannot access this endpoint.',
          code: 'device_scope',
        });
      const d = await this.db
        .collection('devices')
        .findOne(
          { token_hash: digest(bearer.slice(7)) },
          { projection: { _id: 0, id: 1, tenant_id: 1, data: 1 } },
        );
      if (!d || d.data.status === 'revoked')
        throw new UnauthorizedException('Invalid device credential.');
      return {
        id: d.id,
        deviceId: d.id,
        tenantId: d.tenant_id,
        email: '',
        name: d.data.name,
        role: 'device',
      };
    }
    const token = req.cookies?.[SESSION_COOKIE];
    if (!token || typeof token !== 'string')
      throw new UnauthorizedException({ message: 'Please sign in.', code: 'unauthenticated' });
    const session = await this.db
      .collection('sessions')
      .findOne(
        { token_hash: digest(token), expires_at: { $gt: new Date() } },
        { projection: { _id: 0, user_id: 1 } },
      );
    const row = session
      ? await this.db
          .collection('users')
          .findOne({ id: session.user_id, active: true }, { projection: { _id: 0 } })
      : null;
    if (!row)
      throw new UnauthorizedException({
        message: 'Your session expired. Please sign in.',
        code: 'unauthenticated',
      });
    return this.principal(row);
  }
}
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(@Inject(AuthService) private readonly auth: AuthService) {}
  async canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest<AuthedRequest>();
    validateOrigin(req);
    req.actor = await this.auth.authenticate(req);
    return true;
  }
}
