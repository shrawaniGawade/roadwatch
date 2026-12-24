import {
  BadRequestException,
  Controller,
  Get,
  Inject,
  Injectable,
  Query,
  Req,
  Res,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { Request, Response } from 'express';
import { z } from 'zod';
import { Database, sessionOptions } from './database';
import { SESSION_COOKIE, validateOrigin } from './security';
import { hmac, digest } from './credentials';
import { audit, now, uuid } from './utils';

/**
 * OpenID Connect Authorization Code + PKCE login, layered on top of the
 * existing session mechanism rather than replacing it: a successful OIDC
 * login creates the exact same `sessions` row and `roadwatch_session` cookie
 * that password login creates, so every other authenticated endpoint in this
 * API needs no changes at all to support it.
 *
 * Disabled unless OIDC_ENABLED=true and the required variables are set — see
 * .env.example. Without that, both routes return a clear 503 rather than a
 * silently broken login.
 */

const OIDC_STATE_COOKIE = 'roadwatch_oidc_state';

export interface OidcConfig {
  issuerUrl: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  tenantId: string;
  roleClaim: string;
  roleMap: Record<string, string>;
  defaultRole: string;
  postLoginRedirect: string;
  postLogoutRedirectUri?: string;
}

const VALID_ROLES = new Set(['admin', 'planner', 'reviewer', 'crew', 'viewer']);

export function loadOidcConfig(): OidcConfig | null {
  if (process.env.OIDC_ENABLED !== 'true') return null;
  const issuerUrl = process.env.OIDC_ISSUER_URL;
  const clientId = process.env.OIDC_CLIENT_ID;
  const clientSecret = process.env.OIDC_CLIENT_SECRET;
  const redirectUri = process.env.OIDC_REDIRECT_URI;
  const tenantId = process.env.OIDC_TENANT_ID;
  if (!issuerUrl || !clientId || !clientSecret || !redirectUri || !tenantId) {
    throw new Error(
      'OIDC_ENABLED=true requires OIDC_ISSUER_URL, OIDC_CLIENT_ID, OIDC_CLIENT_SECRET, ' +
        'OIDC_REDIRECT_URI and OIDC_TENANT_ID to all be set.',
    );
  }
  let roleMap: Record<string, string> = {};
  if (process.env.OIDC_ROLE_MAP) {
    try {
      roleMap = JSON.parse(process.env.OIDC_ROLE_MAP);
    } catch {
      throw new Error('OIDC_ROLE_MAP must be valid JSON mapping identity-provider roles to RoadWatch roles.');
    }
  }
  const defaultRole = process.env.OIDC_DEFAULT_ROLE || 'viewer';
  // Never let misconfiguration default a new OIDC user into the admin role.
  if (!VALID_ROLES.has(defaultRole) || defaultRole === 'admin') {
    throw new Error(
      `OIDC_DEFAULT_ROLE must be one of planner, reviewer, crew, viewer (got "${defaultRole}"). ` +
        'It must never be "admin": that would let any identity-provider account become an administrator by default.',
    );
  }
  return {
    issuerUrl: issuerUrl.replace(/\/$/, ''),
    clientId,
    clientSecret,
    redirectUri,
    tenantId,
    roleClaim: process.env.OIDC_ROLE_CLAIM || 'roles',
    roleMap,
    defaultRole,
    postLoginRedirect: process.env.OIDC_POST_LOGIN_REDIRECT || '/',
    postLogoutRedirectUri: process.env.OIDC_POST_LOGOUT_REDIRECT_URI,
  };
}

interface DiscoveryDocument {
  authorization_endpoint: string;
  token_endpoint: string;
  jwks_uri: string;
  end_session_endpoint?: string;
}

const discoveryCache = new Map<string, { doc: DiscoveryDocument; fetchedAt: number }>();
const DISCOVERY_TTL_MS = 60 * 60 * 1000;

async function fetchJson<T>(url: string, init?: RequestInit, timeoutMs = 5000): Promise<T> {
  let response: globalThis.Response;
  try {
    response = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
  } catch (error) {
    throw new ServiceUnavailableException({
      message: 'Could not reach the identity provider.',
      code: 'oidc_network_error',
      cause: error instanceof Error ? error.message : String(error),
    });
  }
  if (!response.ok) {
    throw new ServiceUnavailableException({
      message: `Identity provider returned ${response.status}.`,
      code: 'oidc_provider_error',
    });
  }
  return response.json() as Promise<T>;
}

export async function discover(issuerUrl: string): Promise<DiscoveryDocument> {
  const cached = discoveryCache.get(issuerUrl);
  if (cached && Date.now() - cached.fetchedAt < DISCOVERY_TTL_MS) return cached.doc;
  const doc = await fetchJson<DiscoveryDocument>(`${issuerUrl}/.well-known/openid-configuration`);
  if (!doc.authorization_endpoint || !doc.token_endpoint || !doc.jwks_uri) {
    throw new ServiceUnavailableException({
      message: 'Identity provider discovery document is missing required endpoints.',
      code: 'oidc_discovery_invalid',
    });
  }
  discoveryCache.set(issuerUrl, { doc, fetchedAt: Date.now() });
  return doc;
}

function base64url(input: Buffer) {
  return input.toString('base64url');
}
async function pkceChallenge(verifier: string) {
  const { createHash } = await import('node:crypto');
  return base64url(createHash('sha256').update(verifier).digest());
}

/** Maps identity-provider role claims to a RoadWatch role via OIDC_ROLE_MAP, falling
 * back to the configured default. Picks the highest-privilege mapped role if several
 * claimed roles map to different RoadWatch roles, so a user is not under-privileged
 * by claim ordering, while still never defaulting to admin on its own. */
export function mapRole(claimValue: unknown, config: OidcConfig): string {
  const claimed = Array.isArray(claimValue) ? claimValue : claimValue ? [claimValue] : [];
  const rank = ['viewer', 'crew', 'reviewer', 'planner', 'admin'];
  const mapped = claimed
    .map((c) => config.roleMap[String(c)])
    .filter((r): r is string => !!r && VALID_ROLES.has(r));
  if (!mapped.length) return config.defaultRole;
  return mapped.reduce((best, r) => (rank.indexOf(r) > rank.indexOf(best) ? r : best));
}

@Injectable()
export class OidcService {
  constructor(@Inject(Database) readonly db: Database) {}

  requireConfig(): OidcConfig {
    const config = loadOidcConfig();
    if (!config)
      throw new ServiceUnavailableException({
        message: 'Single sign-on is not configured on this server.',
        code: 'oidc_disabled',
      });
    return config;
  }

  async buildAuthorizationUrl(config: OidcConfig) {
    const doc = await discover(config.issuerUrl);
    const state = randomBytes(24).toString('base64url');
    const nonce = randomBytes(24).toString('base64url');
    const codeVerifier = randomBytes(48).toString('base64url');
    const codeChallenge = await pkceChallenge(codeVerifier);
    const url = new URL(doc.authorization_endpoint);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('client_id', config.clientId);
    url.searchParams.set('redirect_uri', config.redirectUri);
    url.searchParams.set('scope', 'openid profile email');
    url.searchParams.set('state', state);
    url.searchParams.set('nonce', nonce);
    url.searchParams.set('code_challenge', codeChallenge);
    url.searchParams.set('code_challenge_method', 'S256');
    return { url: url.toString(), state, nonce, codeVerifier };
  }

  async exchangeCode(config: OidcConfig, code: string, codeVerifier: string) {
    const doc = await discover(config.issuerUrl);
    const body = new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: config.redirectUri,
      client_id: config.clientId,
      client_secret: config.clientSecret,
      code_verifier: codeVerifier,
    });
    return fetchJson<{ id_token?: string; access_token?: string }>(doc.token_endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
  }

  async verifyIdToken(config: OidcConfig, idToken: string, nonce: string) {
    const doc = await discover(config.issuerUrl);
    const jwks = createRemoteJWKSet(new URL(doc.jwks_uri));
    let result;
    try {
      result = await jwtVerify(idToken, jwks, {
        issuer: config.issuerUrl,
        audience: config.clientId,
      });
    } catch (error) {
      throw new UnauthorizedException({
        message: 'The identity provider issued a token that could not be verified.',
        code: 'oidc_token_invalid',
        cause: error instanceof Error ? error.message : String(error),
      });
    }
    if (result.payload.nonce !== nonce)
      throw new UnauthorizedException({
        message: 'The identity provider response did not match this login attempt.',
        code: 'oidc_nonce_mismatch',
      });
    return result.payload;
  }

  /** Creates or updates the local user record for this identity, then issues the
   * same session the password login path issues. Role is re-derived from the
   * identity provider's claims on every login, so a revoked or demoted IdP role
   * takes effect the next time the user signs in. */
  async provisionAndSignIn(config: OidcConfig, claims: Record<string, unknown>, ip: string) {
    const email = z.string().email().max(320).safeParse(claims.email);
    if (!email.success)
      throw new UnauthorizedException({
        message: 'The identity provider did not supply a usable email claim.',
        code: 'oidc_missing_email',
      });
    const normalizedEmail = email.data.toLowerCase();
    const name = typeof claims.name === 'string' && claims.name.trim() ? claims.name.trim() : normalizedEmail;
    const role = mapRole(claims[config.roleClaim], config);
    return this.db.tx(async (c) => {
      const existing = await c
        .collection('users')
        .findOne(
          { tenant_id: config.tenantId, email: normalizedEmail },
          { ...sessionOptions(c), projection: { _id: 0 } },
        );
      let user: { id: string; name: string; email: string; role: string };
      if (!existing) {
        const id = uuid();
        user = { id, name, email: normalizedEmail, role };
        await c.collection('users').insertOne(
          {
            id,
            tenant_id: config.tenantId,
            email: normalizedEmail,
            name,
            role,
            password_hash: null,
            auth_provider: 'oidc',
            active: true,
            created_at: new Date(),
          },
          sessionOptions(c),
        );
      } else if (existing.auth_provider !== 'oidc') {
        throw new UnauthorizedException({
          message: 'This email is registered with a local password, not single sign-on.',
          code: 'oidc_account_conflict',
        });
      } else if (!existing.active) {
        throw new UnauthorizedException({ message: 'This account is deactivated.', code: 'account_inactive' });
      } else {
        if (existing.role !== role || existing.name !== name) {
          await c
            .collection('users')
            .updateOne(
              { tenant_id: config.tenantId, id: existing.id },
              { $set: { role, name } },
              sessionOptions(c),
            );
        }
        user = { id: existing.id, name, email: normalizedEmail, role };
      }
      const token = randomBytes(32).toString('base64url');
      const createdAt = new Date();
      await c.collection('sessions').insertOne(
        {
          token_hash: digest(token),
          user_id: user.id,
          created_at: createdAt,
          expires_at: new Date(createdAt.getTime() + 12 * 60 * 60 * 1000),
          auth_provider: 'oidc',
        },
        sessionOptions(c),
      );
      await audit(
        c,
        { id: user.id, tenantId: config.tenantId, name: user.name, email: user.email, role: user.role },
        existing ? 'user.oidc_signed_in' : 'user.oidc_provisioned',
        'user',
        user.id,
        { ip },
      );
      return {
        token,
        user: { id: user.id, tenantId: config.tenantId, name: user.name, email: user.email, role: user.role },
      };
    });
  }


  async clearSession(token: string) {
    await this.db.collection('sessions').deleteOne({ token_hash: digest(token) });
  }
}

function cookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure:
      process.env.COOKIE_SECURE !== undefined
        ? process.env.COOKIE_SECURE === 'true'
        : process.env.NODE_ENV === 'production',
    path: '/',
  };
}

@Controller('v1/auth/oidc')
export class OidcController {
  constructor(@Inject(OidcService) readonly oidc: OidcService) {}

  @Get('login')
  async login(@Req() req: Request, @Res() res: Response) {
    validateOrigin(req);
    const config = this.oidc.requireConfig();
    const { url, state, nonce, codeVerifier } = await this.oidc.buildAuthorizationUrl(config);
    const secret = process.env.SESSION_SECRET;
    if (!secret) throw new ServiceUnavailableException('SESSION_SECRET is required to secure the login attempt.');
    const payload = JSON.stringify({ state, nonce, codeVerifier });
    const signed = `${base64url(Buffer.from(payload))}.${hmac(payload, secret)}`;
    res.cookie(OIDC_STATE_COOKIE, signed, { ...cookieOptions(), maxAge: 10 * 60 * 1000 });
    res.redirect(url);
  }

  @Get('callback')
  async callback(
    @Req() req: Request,
    @Res() res: Response,
    @Query('code') code?: string,
    @Query('state') state?: string,
    @Query('error') idpError?: string,
    @Query('error_description') idpErrorDescription?: string,
  ) {
    const config = this.oidc.requireConfig();
    res.clearCookie(OIDC_STATE_COOKIE, cookieOptions());
    if (idpError)
      throw new BadRequestException({
        message: `The identity provider declined the login: ${idpErrorDescription || idpError}.`,
        code: 'oidc_provider_declined',
      });
    if (!code || !state) throw new BadRequestException('Missing authorization code or state.');
    const secret = process.env.SESSION_SECRET;
    const raw = req.cookies?.[OIDC_STATE_COOKIE];
    if (!secret || typeof raw !== 'string' || !raw.includes('.'))
      throw new UnauthorizedException({
        message: 'The login attempt expired or was not started from this server.',
        code: 'oidc_state_missing',
      });
    const [encodedPayload, signature] = raw.split('.');
    const payloadJson = Buffer.from(encodedPayload!, 'base64url').toString('utf8');
    if (hmac(payloadJson, secret) !== signature)
      throw new UnauthorizedException({ message: 'The login attempt was tampered with.', code: 'oidc_state_invalid' });
    const stored = JSON.parse(payloadJson) as { state: string; nonce: string; codeVerifier: string };
    if (stored.state !== state)
      throw new UnauthorizedException({ message: 'The login attempt does not match.', code: 'oidc_state_mismatch' });
    const tokens = await this.oidc.exchangeCode(config, code, stored.codeVerifier);
    if (!tokens.id_token)
      throw new ServiceUnavailableException({
        message: 'The identity provider did not return an ID token.',
        code: 'oidc_no_id_token',
      });
    const claims = await this.oidc.verifyIdToken(config, tokens.id_token, stored.nonce);
    const result = await this.oidc.provisionAndSignIn(config, claims, req.ip || 'unknown');
    res.cookie(SESSION_COOKIE, result.token, { ...cookieOptions(), maxAge: 12 * 3600 * 1000 });
    res.redirect(config.postLoginRedirect);
  }

  /** Separate from the existing POST /v1/auth/logout (unchanged, JSON response,
   * used by every current client). This additive GET endpoint also clears the
   * local session, then redirects to the identity provider's own end_session_
   * endpoint when one is configured, so a single click signs a user out of both
   * RoadWatch and the identity provider. */
  @Get('logout')
  async logout(@Req() req: Request, @Res() res: Response) {
    const config = this.oidc.requireConfig();
    const token = req.cookies?.[SESSION_COOKIE];
    if (typeof token === 'string') await this.oidc.clearSession(token);
    res.clearCookie(SESSION_COOKIE, cookieOptions());
    const doc = await discover(config.issuerUrl);
    if (doc.end_session_endpoint) {
      const url = new URL(doc.end_session_endpoint);
      url.searchParams.set('client_id', config.clientId);
      if (config.postLogoutRedirectUri)
        url.searchParams.set('post_logout_redirect_uri', config.postLogoutRedirectUri);
      res.redirect(url.toString());
      return;
    }
    res.redirect(config.postLoginRedirect);
  }

  /** Reports whether SSO is configured, without exposing issuer details, so the
   * frontend can decide whether to show a "Sign in with SSO" option at all. */
  @Get('status')
  status() {
    try {
      this.oidc.requireConfig();
      return { enabled: true };
    } catch {
      return { enabled: false };
    }
  }
}
