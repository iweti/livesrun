import { betterAuth, APIError } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { expo } from '@better-auth/expo';
import { and, eq, isNull, gt } from 'drizzle-orm';
import { createHash, randomBytes } from 'node:crypto';
import { Resend } from 'resend';
import { registrationSchema } from '@livesrun/core';
import type { Database } from './db.js';
import * as schema from './schema.js';

export function createAuth(db: Database) {
  const production = process.env.NODE_ENV === 'production';
  const baseURL = process.env.BETTER_AUTH_URL ?? 'http://localhost:3010';
  const secret =
    process.env.BETTER_AUTH_SECRET || (!production ? randomBytes(32).toString('hex') : undefined);
  if (!secret) throw new Error('BETTER_AUTH_SECRET é obrigatória');
  if (
    production &&
    (!process.env.RESEND_API_KEY || !process.env.EMAIL_FROM || !baseURL.startsWith('https://'))
  )
    throw new Error('Configure HTTPS e entrega de e-mails antes do beta');
  async function mail(to: string, subject: string, text: string) {
    if (!process.env.RESEND_API_KEY) {
      if (production) throw new Error('Entrega de e-mail indisponível');
      // Links are only printed in local development, never in deployed logs.
      console.log(`[E-mail local para ${to}] ${subject}\n${text}`);
      return;
    }
    const { error } = await new Resend(process.env.RESEND_API_KEY).emails.send({
      from: process.env.EMAIL_FROM ?? 'LivesRun <onboarding@resend.dev>',
      to,
      subject,
      text,
    });
    if (error) throw new Error('Falha na entrega do e-mail');
  }
  return betterAuth({
    appName: 'LivesRun',
    baseURL,
    secret,
    database: drizzleAdapter(db, { provider: 'pg', schema }),
    trustedOrigins: [
      'livesrun://',
      'http://localhost:8081',
      ...(process.env.TRUSTED_ORIGINS?.split(',').filter(Boolean) ?? []),
    ],
    plugins: [expo()],
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 12,
      maxPasswordLength: 128,
      requireEmailVerification: true,
      sendResetPassword: async ({ user, url }) =>
        mail(
          user.email,
          'Redefina sua senha LivesRun',
          `Abra este link para redefinir sua senha: ${url}`,
        ),
    },
    emailVerification: {
      sendOnSignUp: true,
      autoSignInAfterVerification: false,
      sendVerificationEmail: async ({ user, url }) =>
        mail(user.email, 'Confirme seu e-mail na LivesRun', `Confirme seu e-mail: ${url}`),
    },
    user: { deleteUser: { enabled: false } },
    session: {
      expiresIn: 60 * 60 * 24 * 7,
      updateAge: 60 * 60 * 24,
      cookieCache: { enabled: false },
    },
    rateLimit: { enabled: true, storage: 'database', window: 60, max: 30 },
    databaseHooks: {
      user: {
        create: {
          before: async (athlete, ctx) => {
            const parsed = registrationSchema.safeParse(ctx?.body);
            if (!parsed.success)
              throw new APIError('BAD_REQUEST', {
                message: 'Informe um convite válido, confirme os termos e a maioridade.',
              });
            const hash = createHash('sha256').update(parsed.data.inviteCode).digest('hex');
            const claimed = await db
              .update(schema.invites)
              .set({ consumedAt: new Date(), claimedBy: athlete.id })
              .where(
                and(
                  eq(schema.invites.hash, hash),
                  eq(schema.invites.email, athlete.email.toLowerCase()),
                  isNull(schema.invites.consumedAt),
                  gt(schema.invites.expiresAt, new Date()),
                ),
              )
              .returning();
            if (!claimed.length)
              throw new APIError('FORBIDDEN', {
                message: 'Convite inválido, expirado ou já utilizado.',
              });
            return { data: athlete };
          },
          after: async (athlete) => {
            await db.insert(schema.profiles).values({
              userId: athlete.id,
              name: athlete.name,
              handle: `atleta_${createHash('sha256').update(athlete.id).digest('hex').slice(0, 12)}`,
            });
          },
        },
      },
    },
  });
}
export type Auth = ReturnType<typeof createAuth>;

// Fail invalid invitations explicitly before Better Auth's anti-enumeration
// response handling. The atomic claim in the create hook still prevents races.
export async function handleAuth(auth: Auth, db: Database, request: Request): Promise<Response> {
  if (request.method === 'POST' && new URL(request.url).pathname === '/api/auth/sign-up/email') {
    let input: unknown;
    try {
      input = await request.clone().json();
    } catch {
      return Response.json({ message: 'Corpo JSON inválido' }, { status: 400 });
    }
    const parsed = registrationSchema.safeParse(input);
    if (!parsed.success)
      return Response.json(
        {
          message:
            'Informe um convite válido, senha com 12 caracteres e confirme os termos e a maioridade.',
        },
        { status: 400 },
      );
    const hash = createHash('sha256').update(parsed.data.inviteCode).digest('hex');
    const [invite] = await db
      .select()
      .from(schema.invites)
      .where(
        and(
          eq(schema.invites.hash, hash),
          eq(schema.invites.email, parsed.data.email.toLowerCase()),
          isNull(schema.invites.consumedAt),
          gt(schema.invites.expiresAt, new Date()),
        ),
      );
    if (!invite)
      return Response.json(
        { message: 'Convite inválido, expirado ou já utilizado.' },
        { status: 403 },
      );
  }
  return auth.handler(request);
}
