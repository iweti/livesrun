import { beforeAll, afterAll, describe, it, expect } from 'vitest';
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { createApp } from '../src/app';
import * as s from '../src/schema';
import { testDatabase } from './helpers';
let environment: Awaited<ReturnType<typeof testDatabase>>;
let app: ReturnType<typeof createApp>;
const origin = 'http://localhost';
const start = Date.now() - 600000;
const id = randomUUID();
const points = [0, 1, 2].map((seq) => ({
  seq,
  segment: 0,
  latitude: -23,
  longitude: -46 + seq * 0.0001,
  timestamp: start + seq * 10000,
  accuracy: 5,
}));
const finish = {
  endedAt: new Date(start + 30000).toISOString(),
  expectedPointCount: 3,
  intervals: [{ start, end: start + 30000 }],
};
async function req(path: string, who: string | null = 'alice', method = 'GET', data?: unknown) {
  return app.request(origin + path, {
    method,
    headers: {
      ...(who ? { 'x-test-athlete': who } : {}),
      ...(data ? { 'Content-Type': 'application/json' } : {}),
    },
    body: data === undefined ? undefined : JSON.stringify(data),
  });
}
beforeAll(async () => {
  environment = await testDatabase();
  const { db } = environment;
  for (const id of ['alice', 'bob', 'eve', 'admin']) {
    await db
      .insert(s.user)
      .values({ id, name: id, email: `${id}@example.test`, emailVerified: true });
    await db
      .insert(s.profiles)
      .values({ userId: id, name: id, handle: id, role: id === 'admin' ? 'admin' : 'athlete' });
  }
  app = createApp({
    db,
    session: async (headers) => {
      const id = headers.get('x-test-athlete');
      return id ? { id, email: `${id}@example.test`, emailVerified: id !== 'unverified' } : null;
    },
  });
});
afterAll(async () => {
  await environment.pg.close();
});
describe('LivesRun API with real PostgreSQL queries', () => {
  it('requires a verified session', async () => {
    expect((await req('/v1/me', null)).status).toBe(401);
    expect((await req('/v1/me', 'unverified')).status).toBe(403);
  });
  it('validates payloads and rejects future start dates', async () => {
    expect((await req('/v1/activities', 'alice', 'POST', {})).status).toBe(400);
    expect(
      (
        await req('/v1/activities', 'alice', 'POST', {
          id: randomUUID(),
          sport: 'run',
          startedAt: new Date(Date.now() + 86400000).toISOString(),
        })
      ).status,
    ).toBe(400);
  });
  it('creates a private activity and handles duplicate creates', async () => {
    const data = { id, sport: 'run', startedAt: new Date(start).toISOString() };
    const response = await req('/v1/activities', 'alice', 'POST', data);
    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({ visibility: 'private', ownerId: 'alice' });
    expect((await req('/v1/activities', 'alice', 'POST', data)).status).toBe(200);
    expect((await req('/v1/activities', 'bob', 'POST', data)).status).toBe(409);
  });
  it('rejects unauthorized coordinate access and uploads', async () => {
    expect((await req(`/v1/activities/${id}/route`, 'bob')).status).toBe(404);
    expect((await req(`/v1/activities/${id}/points`, 'bob', 'PUT', { points })).status).toBe(404);
  });
  it('keeps point uploads idempotent but rejects conflicting data', async () => {
    expect((await req(`/v1/activities/${id}/points`, 'alice', 'PUT', { points })).status).toBe(200);
    expect((await req(`/v1/activities/${id}/points`, 'alice', 'PUT', { points })).status).toBe(200);
    expect(
      (
        await req(`/v1/activities/${id}/points`, 'alice', 'PUT', {
          points: [{ ...points[0], longitude: -45 }],
        })
      ).status,
    ).toBe(409);
  });
  it('requires all points before finish and recalculates metrics', async () => {
    expect(
      (
        await req(`/v1/activities/${id}/finish`, 'alice', 'POST', {
          ...finish,
          expectedPointCount: 4,
        })
      ).status,
    ).toBe(409);
    const response = await req(`/v1/activities/${id}/finish`, 'alice', 'POST', finish);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      distanceMeters: 20,
      durationSeconds: 30,
      status: 'finished',
    });
    expect((await req(`/v1/activities/${id}/finish`, 'alice', 'POST', finish)).status).toBe(200);
  });
  it('does not allow changing a finalized track', async () => {
    expect(
      (
        await req(`/v1/activities/${id}/points`, 'alice', 'PUT', {
          points: [{ ...points[2], seq: 3 }],
        })
      ).status,
    ).toBe(409);
    expect(
      (
        await req(`/v1/activities/${id}/finish`, 'alice', 'POST', {
          ...finish,
          intervals: [{ start, end: start + 10000 }],
        })
      ).status,
    ).toBe(409);
  });
  it('requires approved followers and never shares route coordinates', async () => {
    await req(`/v1/activities/${id}`, 'alice', 'PATCH', {
      visibility: 'followers',
      caption: 'Mais um passo',
    });
    expect((await req(`/v1/activities/${id}`, 'bob')).status).toBe(404);
    expect((await req('/v1/athletes/alice/follow', 'bob', 'POST')).status).toBe(200);
    expect((await req(`/v1/activities/${id}`, 'bob')).status).toBe(404);
    await req('/v1/follow-requests/bob/approve', 'alice', 'POST');
    const response = await req(`/v1/activities/${id}`, 'bob');
    expect(response.status).toBe(200);
    const text = await response.text();
    expect(text).not.toMatch(/latitude|longitude|intervals/);
    expect((await req(`/v1/activities/${id}/route`, 'bob')).status).toBe(404);
    const feed = await (await req('/v1/feed', 'bob')).json();
    expect(feed.items.map((x: { id: string }) => x.id)).toContain(id);
  });
  it('supports likes and comments, filters offensive text', async () => {
    expect((await req(`/v1/activities/${id}/like`, 'bob', 'PUT')).status).toBe(200);
    await req(`/v1/activities/${id}/like`, 'bob', 'PUT');
    expect(await (await req(`/v1/activities/${id}`, 'alice')).json()).toMatchObject({
      likeCount: 1,
    });
    expect(
      (
        await req(`/v1/activities/${id}/comments`, 'bob', 'POST', {
          body: 'Boa! Continue no seu ritmo.',
        })
      ).status,
    ).toBe(201);
    expect(
      (await req(`/v1/activities/${id}/comments`, 'bob', 'POST', { body: 'fuck' })).status,
    ).toBe(400);
    expect((await req(`/v1/activities/${id}/comments`, 'eve')).status).toBe(404);
  });
  it('restricting visibility revokes old links, feed and interactions', async () => {
    await req(`/v1/activities/${id}`, 'alice', 'PATCH', { visibility: 'private', caption: '' });
    expect((await req(`/v1/activities/${id}`, 'bob')).status).toBe(404);
    expect((await req(`/v1/activities/${id}/like`, 'bob', 'PUT')).status).toBe(404);
    expect((await (await req('/v1/feed', 'bob')).json()).items).toHaveLength(0);
  });
  it('blocks community content in both directions', async () => {
    await req(`/v1/activities/${id}`, 'alice', 'PATCH', { visibility: 'community', caption: '' });
    expect((await req(`/v1/activities/${id}`, 'eve')).status).toBe(200);
    await req('/v1/blocks/alice', 'eve', 'PUT');
    expect((await req(`/v1/activities/${id}`, 'eve')).status).toBe(404);
    expect((await (await req('/v1/feed?discover=true', 'eve')).json()).items).toHaveLength(0);
    expect((await req('/v1/athletes/alice/follow', 'eve', 'POST')).status).toBe(404);
  });
  it('validates pagination and does not leak private activities via history', async () => {
    expect((await req('/v1/feed?cursor=garbage', 'bob')).status).toBe(400);
    expect((await req('/v1/feed?limit=1000', 'bob')).status).toBe(400);
    expect((await (await req('/v1/activities?athlete=alice', 'eve')).json()).items).toHaveLength(0);
  });
  it('limits moderation to administrators and audits actions', async () => {
    expect((await req('/v1/admin/reports', 'bob')).status).toBe(403);
    expect(
      (
        await req('/v1/reports', 'bob', 'POST', {
          targetType: 'activity',
          targetId: id,
          reason: 'Conteúdo inadequado para a comunidade',
        })
      ).status,
    ).toBe(201);
    expect((await req('/v1/admin/reports', 'admin')).status).toBe(200);
    await req('/v1/admin/actions', 'admin', 'POST', { action: 'suspend', targetId: 'bob' });
    expect((await req('/v1/me', 'bob')).status).toBe(403);
    expect(await environment.db.select().from(s.audit)).toHaveLength(1);
    await req('/v1/admin/actions', 'admin', 'POST', { action: 'restore', targetId: 'bob' });
  });
  it('exports own routes without disclosing credentials or another athletes points', async () => {
    const exported = await (await req('/v1/me/export')).json();
    expect(exported.activities).toHaveLength(1);
    expect(exported.points).toHaveLength(3);
    expect(JSON.stringify(exported)).not.toMatch(/password|session_token/);
  });
  it('deletes account, routes and interactions and immediately invalidates session', async () => {
    expect((await req('/v1/me', 'alice', 'DELETE', { confirmation: 'wrong' })).status).toBe(400);
    expect((await req('/v1/me', 'alice', 'DELETE', { confirmation: 'EXCLUIR' })).status).toBe(204);
    expect(await environment.db.select().from(s.trackPoints)).toHaveLength(0);
    expect(await environment.db.select().from(s.likes)).toHaveLength(0);
    expect((await req('/v1/me')).status).toBe(403);
  });
});
