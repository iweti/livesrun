import { beforeAll, afterAll, describe, it, expect, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { testDatabase } from './helpers';
import { createAuth, handleAuth, type Auth } from '../src/auth';
import * as s from '../src/schema';
let environment: Awaited<ReturnType<typeof testDatabase>>, auth: Auth;
let link = '';
const password = 'uma-senha-de-teste-1234';
const code = 'convite-de-teste-com-32-caracteres';
const send = (path: string, body: unknown) =>
  handleAuth(
    auth,
    environment.db,
    new Request(`http://localhost:3000/api/auth/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:8081' },
      body: JSON.stringify(body),
    }),
  );
beforeAll(async () => {
  environment = await testDatabase();
  process.env.BETTER_AUTH_URL = 'http://localhost:3000';
  process.env.BETTER_AUTH_SECRET = 'test-only-livesrun-secret-at-least-32-characters';
  auth = createAuth(environment.db);
  await environment.db.insert(s.invites).values({
    hash: createHash('sha256').update(code).digest('hex'),
    email: 'tester@example.test',
    expiresAt: new Date(Date.now() + 86400000),
  });
  vi.spyOn(console, 'log').mockImplementation((message) => {
    const match = String(message).match(/http:\/\/localhost:3000\/api\/auth\/verify-email[^\s]+/);
    if (match) link = match[0];
  });
});
afterAll(async () => {
  vi.restoreAllMocks();
  await environment.pg.close();
});
describe('actual Better Auth flow', () => {
  it('rejects signup without invite and adulthood acceptance', async () => {
    const response = await send('sign-up/email', {
      name: 'Atleta Teste',
      email: 'tester@example.test',
      password,
    });
    expect(response.status).toBe(400);
  });
  it('creates an invited user and profile and sends verification', async () => {
    const response = await send('sign-up/email', {
      name: 'Atleta Teste',
      email: 'tester@example.test',
      password,
      inviteCode: code,
      adultAccepted: true,
      termsAccepted: true,
    });
    const result = await response.json();
    expect(response.status, JSON.stringify(result)).toBe(200);
    expect(await environment.db.select().from(s.profiles)).toHaveLength(1);
    expect(link).toContain('/verify-email');
  });
  it('requires email verification before signing in', async () => {
    expect((await send('sign-in/email', { email: 'tester@example.test', password })).status).toBe(
      403,
    );
  });
  it('verifies email and restores a real authenticated session', async () => {
    const verified = await auth.handler(new Request(link));
    expect([200, 302]).toContain(verified.status);
    const response = await send('sign-in/email', { email: 'tester@example.test', password });
    const result = await response.json();
    expect(response.status, JSON.stringify(result)).toBe(200);
    const cookie = response.headers
      .getSetCookie()
      .map((x) => x.split(';')[0])
      .join('; ');
    expect(cookie).toContain('session_token');
    const session = await auth.api.getSession({ headers: new Headers({ Cookie: cookie }) });
    expect(session?.user.email).toBe('tester@example.test');
  });
  it('never reuses a consumed invitation for another email', async () => {
    const response = await send('sign-up/email', {
      name: 'Outro Atleta',
      email: 'another@example.test',
      password,
      inviteCode: code,
      adultAccepted: true,
      termsAccepted: true,
    });
    expect(response.status).toBe(403);
  });
});
