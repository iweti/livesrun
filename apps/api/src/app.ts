import { openapi } from './openapi.js';
import { Hono, type Context } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { secureHeaders } from 'hono/secure-headers';
import { cors } from 'hono/cors';
import { bodyLimit } from 'hono/body-limit';
import { and, or, eq, ne, lt, gt, isNull, asc, desc, sql, inArray } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import {
  startActivitySchema,
  uploadSchema,
  finishSchema,
  publishSchema,
  profileSchema,
  commentSchema,
  reportSchema,
  calculateMetrics,
  visibleTo,
  type ActivitySummary,
} from '@livesrun/core';
import type { Database } from './db.js';
import * as s from './schema.js';

type Identity = { id: string; email: string; emailVerified: boolean };
type Dependencies = {
  db: Database;
  session: (headers: Headers) => Promise<Identity | null>;
  authHandler?: (req: Request) => Promise<Response>;
};
type Env = { Variables: { athlete: Identity; profile: typeof s.profiles.$inferSelect } };
function fail(status: 400 | 401 | 403 | 404 | 409 | 429, message: string): never {
  throw new HTTPException(status, { message });
}
const moderation = (text: string) => {
  if (/\b(puta|caralho|porra|fuck|nigger)\b/iu.test(text))
    fail(400, 'Revise a linguagem antes de publicar.');
};
async function body<T>(c: Context, schema: z.ZodType<T>): Promise<T> {
  try {
    return schema.parse(await c.req.json());
  } catch (error) {
    if (error instanceof z.ZodError) fail(400, error.issues.map((i) => i.message).join('; '));
    fail(400, 'Corpo JSON inválido');
  }
}
const pageSchema = z.object({
  cursor: z.string().max(512).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
function pagination(c: Context) {
  const parsed = pageSchema.safeParse(c.req.query());
  if (!parsed.success) fail(400, 'Paginação inválida');
  return parsed.data;
}
function decodeCursor(cursor?: string): { time: Date; id: string } | null {
  if (!cursor) return null;
  try {
    const x = JSON.parse(Buffer.from(cursor, 'base64url').toString());
    const time = new Date(x.time);
    if (!Number.isFinite(time.getTime()) || typeof x.id !== 'string') throw 0;
    return { time, id: x.id };
  } catch {
    fail(400, 'Cursor inválido');
  }
}
function nextCursor(rows: { id: string; startedAt: Date }[], limit: number) {
  const last = rows[limit - 1];
  return rows.length > limit && last
    ? Buffer.from(JSON.stringify({ time: last.startedAt.toISOString(), id: last.id })).toString(
        'base64url',
      )
    : null;
}

export function createApp({ db, session, authHandler }: Dependencies) {
  const app = new Hono<Env>();
  app.use('*', secureHeaders());
  app.use(
    '*',
    cors({
      origin: (process.env.TRUSTED_ORIGINS ?? 'http://localhost:8081').split(','),
      credentials: true,
      allowHeaders: ['Content-Type', 'Authorization', 'Cookie', 'expo-origin'],
      allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    }),
  );
  app.use(
    '*',
    bodyLimit({
      maxSize: 256 * 1024,
      onError: (c) => c.json({ error: 'Requisição muito grande' }, 413),
    }),
  );
  app.use('*', async (c, next) => {
    c.header('Cache-Control', 'no-store');
    await next();
  });
  app.onError((error, c) => {
    if (error instanceof HTTPException) return c.json({ error: error.message }, error.status);
    if ((error as { code?: string }).code === '23505')
      return c.json({ error: 'Esse registro já existe.' }, 409);
    // Do not log request bodies, SQL parameters, locations or credentials.
    console.error('api_error', { name: error.name });
    return c.json({ error: 'Não foi possível concluir. Tente novamente.' }, 500);
  });
  app.get('/health', (c) => c.json({ status: 'ok', service: 'livesrun-api' }));
  app.get('/openapi.json', (c) => c.json(openapi));
  if (authHandler) app.on(['GET', 'POST'], '/api/auth/*', (c) => authHandler(c.req.raw));
  app.get('/legal/:document', (c) => {
    const terms = c.req.param('document') === 'terms';
    const email = process.env.SUPPORT_EMAIL;
    return c.html(
      `<!doctype html><html lang="pt-BR"><meta name="viewport" content="width=device-width"><meta charset="utf-8"><title>LivesRun — ${terms ? 'Termos' : 'Privacidade'}</title><body style="font:18px system-ui;max-width:760px;margin:48px auto;padding:24px"><h1>LivesRun — ${terms ? 'Termos do beta' : 'Privacidade'}</h1><p>Versão 2026-10-17. Beta fechado para adultos convidados.</p>${terms ? '<p>Use a comunidade com respeito. Não publique conteúdo ofensivo, discriminatório ou ilegal. Registre atividades de forma responsável e respeite seus limites. As métricas são estimativas do GPS, sem aconselhamento médico.</p><p>Você pode denunciar conteúdo, bloquear atletas e excluir sua conta. A moderação pode remover conteúdo e suspender contas que violem estas regras.</p>' : '<p>Tratamos e-mail, perfil e atividades para operar sua conta. A localização é coletada apenas durante treinos iniciados por você. Coordenadas não são compartilhadas com outros atletas. Atividades são privadas por padrão.</p><p>Nas configurações você pode exportar seus dados ou excluir a conta. Dados ativos são removidos na exclusão; cópias de segurança expiram conforme a política operacional. Não vendemos dados nem exibimos anúncios.</p><p>O backend usa Neon e o envio de e-mails usa Resend, com processamento que pode ocorrer fora do Brasil. O provedor de mapas pode receber a área visualizada. Finalidades, bases legais, responsáveis e retenção precisam constar da política aprovada antes de abrir o beta.</p>'}<p>${email ? `Contato: ${email.replace(/[<>&"']/g, '')}` : 'Configuração pendente: o operador deve publicar sua identificação e contato antes de abrir o beta.'}</p><p>LivesRun © 2026 · Desenvolvido por <a href="https://iweti.com">IWETI</a></p></body></html>`,
    );
  });
  app.use('/v1/*', async (c, next) => {
    const identity = await session(c.req.raw.headers);
    if (!identity) fail(401, 'Entre na sua conta.');
    if (!identity.emailVerified) fail(403, 'Confirme seu e-mail para continuar.');
    const [profile] = await db.select().from(s.profiles).where(eq(s.profiles.userId, identity.id));
    if (!profile || profile.suspended)
      fail(403, 'Conta indisponível. Entre em contato com o suporte.');
    c.set('athlete', identity);
    c.set('profile', profile);
    // Shared, atomic fixed-window budget per verified principal (not per isolate).
    const key = `${identity.id}:${Math.floor(Date.now() / 60000)}`;
    const [budget] = await db
      .insert(s.rateLimits)
      .values({ key, count: 1, resetAt: new Date(Date.now() + 120000) })
      .onConflictDoUpdate({
        target: s.rateLimits.key,
        set: { count: sql`${s.rateLimits.count}+1` },
      })
      .returning();
    if (budget.count > 180) {
      c.header('Retry-After', '60');
      fail(429, 'Muitas requisições. Aguarde um minuto.');
    }
    await next();
  });
  const uid = (c: Context<Env>) => c.get('athlete').id;
  async function blocked(a: string, b: string) {
    return !!(
      await db
        .select()
        .from(s.blocks)
        .where(
          or(
            and(eq(s.blocks.blockerId, a), eq(s.blocks.blockedId, b)),
            and(eq(s.blocks.blockerId, b), eq(s.blocks.blockedId, a)),
          ),
        )
        .limit(1)
    ).length;
  }
  async function approved(a: string, b: string) {
    return !!(
      await db
        .select()
        .from(s.follows)
        .where(
          and(
            eq(s.follows.followerId, a),
            eq(s.follows.followingId, b),
            eq(s.follows.status, 'approved'),
          ),
        )
    ).length;
  }
  async function athleteExists(id: string) {
    const [p] = await db
      .select()
      .from(s.profiles)
      .where(and(eq(s.profiles.userId, id), eq(s.profiles.suspended, false)));
    if (!p) fail(404, 'Atleta não encontrado');
    return p;
  }
  async function activity(id: string, viewer: string, ownerOnly = false) {
    const [a] = await db.select().from(s.activities).where(eq(s.activities.id, id));
    if (!a) fail(404, 'Atividade não encontrada');
    const [owner] = await db
      .select()
      .from(s.profiles)
      .where(and(eq(s.profiles.userId, a.ownerId), eq(s.profiles.suspended, false)));
    if (!owner) fail(404, 'Atividade não encontrada');
    if (ownerOnly) {
      if (a.ownerId !== viewer) fail(404, 'Atividade não encontrada');
      return a;
    }
    if (a.ownerId !== viewer && a.status !== 'finished') fail(404, 'Atividade não encontrada');
    if (!visibleTo(viewer, a, await approved(viewer, a.ownerId), await blocked(viewer, a.ownerId)))
      fail(404, 'Atividade não encontrada');
    return a;
  }
  async function summary(
    a: typeof s.activities.$inferSelect,
    viewer: string,
  ): Promise<ActivitySummary> {
    const author = await athleteExists(a.ownerId);
    const ls = await db.select().from(s.likes).where(eq(s.likes.activityId, a.id));
    const cs = await db.select().from(s.comments).where(eq(s.comments.activityId, a.id));
    return {
      id: a.id,
      ownerId: a.ownerId,
      sport: a.sport,
      startedAt: a.startedAt.toISOString(),
      endedAt: a.endedAt?.toISOString() ?? null,
      status: a.status,
      visibility: a.visibility,
      caption: a.caption,
      distanceMeters: a.distanceMeters,
      durationSeconds: a.durationSeconds,
      paceSecondsPerKm: a.paceSecondsPerKm,
      speedKmh: a.speedKmh,
      hasGaps: a.hasGaps,
      author: { name: author.name, handle: author.handle },
      likeCount: ls.length,
      commentCount: cs.length,
      liked: ls.some((l) => l.userId === viewer),
    };
  }
  const visibleWhere = (viewer: string) => sql`(
   ${s.activities.ownerId} = ${viewer} OR
   (${s.activities.status} = 'finished' AND (${s.activities.visibility} = 'community' OR (${s.activities.visibility} = 'followers' AND EXISTS(SELECT 1 FROM follows f WHERE f."followerId" = ${viewer} AND f."followingId" = ${s.activities.ownerId} AND f.status = 'approved'))))
 ) AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b."blockerId" = ${viewer} AND b."blockedId" = ${s.activities.ownerId}) OR (b."blockedId" = ${viewer} AND b."blockerId" = ${s.activities.ownerId})) AND EXISTS(SELECT 1 FROM profiles p WHERE p."userId" = ${s.activities.ownerId} AND p.suspended = false)`;
  app.get('/v1/me/weekly', async (c) => {
    // Beta reporting uses Brazil's timezone, including on devices abroad.
    const local = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Sao_Paulo' }));
    const monday = new Date(
      Date.UTC(
        local.getFullYear(),
        local.getMonth(),
        local.getDate() - ((local.getDay() + 6) % 7),
        3,
      ),
    );
    const previous = new Date(monday.getTime() - 7 * 86400000);
    const rows = await db
      .select({
        startedAt: s.activities.startedAt,
        distanceMeters: s.activities.distanceMeters,
        durationSeconds: s.activities.durationSeconds,
      })
      .from(s.activities)
      .where(
        and(
          eq(s.activities.ownerId, uid(c)),
          eq(s.activities.status, 'finished'),
          gt(s.activities.startedAt, previous),
        ),
      );
    function total(items: typeof rows) {
      return {
        distanceMeters: items.reduce((n, a) => n + a.distanceMeters, 0),
        durationSeconds: items.reduce((n, a) => n + a.durationSeconds, 0),
        activities: items.length,
        activeDays: [
          ...new Set(
            items.map((a) =>
              a.startedAt.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }),
            ),
          ),
        ].sort(),
      };
    }
    return c.json({
      current: total(rows.filter((a) => a.startedAt >= monday)),
      previous: total(rows.filter((a) => a.startedAt < monday)),
      timezone: 'America/Sao_Paulo',
    });
  });
  app.get('/v1/me', (c) =>
    c.json({ id: uid(c), email: c.get('athlete').email, ...c.get('profile') }),
  );
  app.patch('/v1/me', async (c) => {
    const data = await body(c, profileSchema);
    moderation(`${data.name} ${data.bio}`);
    const [profile] = await db
      .update(s.profiles)
      .set(data)
      .where(eq(s.profiles.userId, uid(c)))
      .returning();
    return c.json(profile);
  });
  app.get('/v1/athletes', async (c) => {
    const q = (c.req.query('q') ?? '').trim().slice(0, 60);
    if (q.length < 2) return c.json({ items: [] });
    const rows = await db
      .select({
        id: s.profiles.userId,
        name: s.profiles.name,
        handle: s.profiles.handle,
        bio: s.profiles.bio,
      })
      .from(s.profiles)
      .where(
        and(
          eq(s.profiles.suspended, false),
          sql`(strpos(lower(${s.profiles.name}),lower(${q}))>0 OR strpos(${s.profiles.handle},lower(${q}))>0)`,
          sql`NOT EXISTS(SELECT 1 FROM blocks b WHERE (b."blockerId"=${uid(c)} AND b."blockedId"=${s.profiles.userId}) OR (b."blockedId"=${uid(c)} AND b."blockerId"=${s.profiles.userId}))`,
        ),
      )
      .limit(30);
    return c.json({
      items: await Promise.all(
        rows.map(async (p) => {
          const [f] = await db
            .select()
            .from(s.follows)
            .where(and(eq(s.follows.followerId, uid(c)), eq(s.follows.followingId, p.id)));
          return { ...p, followStatus: f?.status ?? null };
        }),
      ),
    });
  });
  app.post('/v1/activities', async (c) => {
    const data = await body(c, startActivitySchema);
    if (new Date(data.startedAt).getTime() > Date.now() + 60000)
      fail(400, 'Data de início inválida');
    const [existing] = await db.select().from(s.activities).where(eq(s.activities.id, data.id));
    if (existing) {
      if (existing.ownerId !== uid(c)) fail(409, 'Identificador já utilizado');
      if (existing.sport !== data.sport || existing.startedAt.toISOString() !== data.startedAt)
        fail(409, 'Atividade incompatível com o registro existente');
      return c.json(await summary(existing, uid(c)));
    }
    const [a] = await db
      .insert(s.activities)
      .values({ ...data, ownerId: uid(c), startedAt: new Date(data.startedAt) })
      .returning();
    return c.json(await summary(a, uid(c)), 201);
  });
  app.put('/v1/activities/:id/points', async (c) => {
    const a = await activity(c.req.param('id'), uid(c), true);
    const { points } = await body(c, uploadSchema);
    await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT id FROM activities WHERE id=${a.id} FOR UPDATE`);
      const [locked] = await tx.select().from(s.activities).where(eq(s.activities.id, a.id));
      if (!locked) fail(404, 'Atividade não encontrada');
      const existing = await tx
        .select()
        .from(s.trackPoints)
        .where(
          and(
            eq(s.trackPoints.activityId, a.id),
            inArray(
              s.trackPoints.seq,
              points.map((p) => p.seq),
            ),
          ),
        );
      const seen = new Map(existing.map((p) => [p.seq, p]));
      const fresh: typeof points = [];
      for (const p of points) {
        if (p.timestamp < a.startedAt.getTime() || p.timestamp > Date.now() + 60000)
          fail(400, 'Ponto fora do período permitido');
        const old = seen.get(p.seq);
        if (old) {
          if (
            old.latitude !== p.latitude ||
            old.longitude !== p.longitude ||
            old.timestamp !== p.timestamp ||
            old.accuracy !== p.accuracy ||
            old.segment !== p.segment
          )
            fail(409, 'Sequência já enviada com outro conteúdo');
          continue;
        }
        if (locked.status !== 'recording') fail(409, 'Atividade já finalizada');
        fresh.push(p);
        seen.set(p.seq, { ...p, activityId: a.id });
      }
      if (fresh.length)
        await tx.insert(s.trackPoints).values(fresh.map((p) => ({ ...p, activityId: a.id })));
    });
    return c.json({ accepted: points.length });
  });
  app.post('/v1/activities/:id/finish', async (c) => {
    const a = await activity(c.req.param('id'), uid(c), true);
    const data = await body(c, finishSchema);
    const end = new Date(data.endedAt).getTime();
    if (end < a.startedAt.getTime() || end > Date.now() + 60000) fail(400, 'Fim inválido');
    let last = a.startedAt.getTime();
    for (const interval of data.intervals) {
      if (interval.start < last || interval.end > end)
        fail(400, 'Intervalos sobrepostos ou fora da atividade');
      last = interval.end;
    }
    const updated = await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT id FROM activities WHERE id=${a.id} FOR UPDATE`);
      const points = await tx
        .select()
        .from(s.trackPoints)
        .where(eq(s.trackPoints.activityId, a.id))
        .orderBy(asc(s.trackPoints.seq));
      if (points.length !== data.expectedPointCount || points.some((p, i) => p.seq !== i))
        fail(409, 'Envie todos os pontos antes de finalizar');
      if (points.some((p) => p.timestamp > end)) fail(400, 'Pontos após o fim da atividade');
      const [current] = await tx.select().from(s.activities).where(eq(s.activities.id, a.id));
      if (current.status === 'finished') {
        if (
          current.endedAt?.toISOString() !== data.endedAt ||
          current.intervals.length !== data.intervals.length ||
          current.intervals.some(
            (v, i) => v.start !== data.intervals[i].start || v.end !== data.intervals[i].end,
          )
        )
          fail(409, 'Finalização incompatível');
        return current;
      }
      const metrics = calculateMetrics(points, data.intervals);
      const [saved] = await tx
        .update(s.activities)
        .set({
          ...metrics,
          intervals: data.intervals,
          endedAt: new Date(data.endedAt),
          status: 'finished',
        })
        .where(eq(s.activities.id, a.id))
        .returning();
      return saved;
    });
    return c.json(await summary(updated, uid(c)));
  });
  app.get('/v1/activities', async (c) => {
    const { cursor, limit } = pagination(c),
      after = decodeCursor(cursor);
    const owner = c.req.query('athlete') ?? uid(c);
    const rows = await db
      .select()
      .from(s.activities)
      .where(
        and(
          eq(s.activities.ownerId, owner),
          visibleWhere(uid(c)),
          after
            ? sql`(${s.activities.startedAt},${s.activities.id}) < (${after.time.toISOString()},${after.id})`
            : undefined,
        ),
      )
      .orderBy(desc(s.activities.startedAt), desc(s.activities.id))
      .limit(limit + 1);
    return c.json({
      items: await Promise.all(rows.slice(0, limit).map((a) => summary(a, uid(c)))),
      nextCursor: nextCursor(rows, limit),
    });
  });
  app.get('/v1/feed', async (c) => {
    const { cursor, limit } = pagination(c),
      after = decodeCursor(cursor);
    const discover = c.req.query('discover') === 'true';
    const rows = await db
      .select()
      .from(s.activities)
      .where(
        and(
          eq(s.activities.status, 'finished'),
          ne(s.activities.visibility, 'private'),
          visibleWhere(uid(c)),
          discover
            ? eq(s.activities.visibility, 'community')
            : sql`(${s.activities.ownerId}=${uid(c)} OR EXISTS(SELECT 1 FROM follows f WHERE f."followerId"=${uid(c)} AND f."followingId"=${s.activities.ownerId} AND f.status='approved'))`,
          after
            ? sql`(${s.activities.startedAt},${s.activities.id}) < (${after.time.toISOString()},${after.id})`
            : undefined,
        ),
      )
      .orderBy(desc(s.activities.startedAt), desc(s.activities.id))
      .limit(limit + 1);
    return c.json({
      items: await Promise.all(rows.slice(0, limit).map((a) => summary(a, uid(c)))),
      nextCursor: nextCursor(rows, limit),
    });
  });
  app.get('/v1/activities/:id/route', async (c) => {
    const a = await activity(c.req.param('id'), uid(c), true);
    const points = await db
      .select({
        seq: s.trackPoints.seq,
        segment: s.trackPoints.segment,
        latitude: s.trackPoints.latitude,
        longitude: s.trackPoints.longitude,
        timestamp: s.trackPoints.timestamp,
        accuracy: s.trackPoints.accuracy,
      })
      .from(s.trackPoints)
      .where(eq(s.trackPoints.activityId, a.id))
      .orderBy(asc(s.trackPoints.seq));
    return c.json({ points });
  });
  app.get('/v1/activities/:id', async (c) =>
    c.json(await summary(await activity(c.req.param('id'), uid(c)), uid(c))),
  );
  app.patch('/v1/activities/:id', async (c) => {
    const a = await activity(c.req.param('id'), uid(c), true);
    if (a.status !== 'finished') fail(409, 'Conclua o treino antes de compartilhar');
    const data = await body(c, publishSchema);
    moderation(data.caption);
    const [updated] = await db
      .update(s.activities)
      .set(data)
      .where(eq(s.activities.id, a.id))
      .returning();
    return c.json(await summary(updated, uid(c)));
  });
  app.delete('/v1/activities/:id', async (c) => {
    const a = await activity(c.req.param('id'), uid(c), true);
    await db.delete(s.activities).where(eq(s.activities.id, a.id));
    return c.body(null, 204);
  });
  app.put('/v1/activities/:id/like', async (c) => {
    const a = await activity(c.req.param('id'), uid(c));
    if (a.status !== 'finished') fail(409, 'Atividade em andamento');
    await db
      .insert(s.likes)
      .values({ activityId: a.id, userId: uid(c) })
      .onConflictDoNothing();
    return c.json({ liked: true });
  });
  app.delete('/v1/activities/:id/like', async (c) => {
    await activity(c.req.param('id'), uid(c));
    await db
      .delete(s.likes)
      .where(and(eq(s.likes.activityId, c.req.param('id')), eq(s.likes.userId, uid(c))));
    return c.body(null, 204);
  });
  app.get('/v1/activities/:id/comments', async (c) => {
    const a = await activity(c.req.param('id'), uid(c));
    const { cursor, limit } = pagination(c),
      after = decodeCursor(cursor);
    const rows = await db
      .select({
        id: s.comments.id,
        body: s.comments.body,
        userId: s.comments.userId,
        createdAt: s.comments.createdAt,
        author: s.profiles.name,
      })
      .from(s.comments)
      .innerJoin(s.profiles, eq(s.comments.userId, s.profiles.userId))
      .where(
        and(
          eq(s.comments.activityId, a.id),
          eq(s.profiles.suspended, false),
          sql`NOT EXISTS(SELECT 1 FROM blocks b WHERE (b."blockerId"=${uid(c)} AND b."blockedId"=${s.comments.userId}) OR (b."blockedId"=${uid(c)} AND b."blockerId"=${s.comments.userId}))`,
          after
            ? sql`(${s.comments.createdAt},${s.comments.id}) < (${after.time.toISOString()},${after.id})`
            : undefined,
        ),
      )
      .orderBy(desc(s.comments.createdAt), desc(s.comments.id))
      .limit(limit + 1);
    return c.json({
      items: rows.slice(0, limit),
      nextCursor: nextCursor(
        rows.map((x) => ({ ...x, startedAt: x.createdAt })),
        limit,
      ),
    });
  });
  app.post('/v1/activities/:id/comments', async (c) => {
    const a = await activity(c.req.param('id'), uid(c));
    if (a.status !== 'finished') fail(409, 'Atividade em andamento');
    const { body: text } = await body(c, commentSchema);
    moderation(text);
    const [comment] = await db
      .insert(s.comments)
      .values({ id: randomUUID(), activityId: a.id, userId: uid(c), body: text })
      .returning();
    return c.json(comment, 201);
  });
  app.delete('/v1/comments/:id', async (c) => {
    const [comment] = await db
      .select()
      .from(s.comments)
      .where(eq(s.comments.id, c.req.param('id')));
    if (!comment) fail(404, 'Comentário não encontrado');
    const a = await activity(comment.activityId, uid(c));
    if (comment.userId !== uid(c) && a.ownerId !== uid(c)) fail(403, 'Sem permissão');
    await db.delete(s.comments).where(eq(s.comments.id, comment.id));
    return c.body(null, 204);
  });
  app.post('/v1/athletes/:id/follow', async (c) => {
    const target = c.req.param('id');
    if (target === uid(c)) fail(400, 'Você não pode seguir a própria conta');
    await athleteExists(target);
    if (await blocked(uid(c), target)) fail(404, 'Atleta não encontrado');
    const [follow] = await db
      .insert(s.follows)
      .values({ followerId: uid(c), followingId: target })
      .onConflictDoNothing()
      .returning();
    return c.json({
      status: follow?.status ?? ((await approved(uid(c), target)) ? 'approved' : 'pending'),
    });
  });
  app.delete('/v1/athletes/:id/follow', async (c) => {
    await db
      .delete(s.follows)
      .where(and(eq(s.follows.followerId, uid(c)), eq(s.follows.followingId, c.req.param('id'))));
    return c.body(null, 204);
  });
  app.get('/v1/follow-requests', async (c) => {
    const rows = await db
      .select({ id: s.follows.followerId, name: s.profiles.name, handle: s.profiles.handle })
      .from(s.follows)
      .innerJoin(s.profiles, eq(s.follows.followerId, s.profiles.userId))
      .where(and(eq(s.follows.followingId, uid(c)), eq(s.follows.status, 'pending')))
      .limit(50);
    return c.json({ items: rows });
  });
  app.post('/v1/follow-requests/:id/approve', async (c) => {
    if (await blocked(uid(c), c.req.param('id'))) fail(404, 'Solicitação indisponível');
    const result = await db
      .update(s.follows)
      .set({ status: 'approved' })
      .where(and(eq(s.follows.followingId, uid(c)), eq(s.follows.followerId, c.req.param('id'))))
      .returning();
    if (!result.length) fail(404, 'Solicitação não encontrada');
    return c.json({ approved: true });
  });
  app.delete('/v1/follow-requests/:id', async (c) => {
    await db
      .delete(s.follows)
      .where(and(eq(s.follows.followingId, uid(c)), eq(s.follows.followerId, c.req.param('id'))));
    return c.body(null, 204);
  });
  app.get('/v1/blocks', async (c) =>
    c.json({
      items: await db
        .select({ id: s.blocks.blockedId, name: s.profiles.name })
        .from(s.blocks)
        .innerJoin(s.profiles, eq(s.blocks.blockedId, s.profiles.userId))
        .where(eq(s.blocks.blockerId, uid(c))),
    }),
  );
  app.put('/v1/blocks/:id', async (c) => {
    const target = c.req.param('id');
    if (target === uid(c)) fail(400, 'Conta inválida');
    await athleteExists(target);
    await db.transaction(async (tx) => {
      await tx
        .insert(s.blocks)
        .values({ blockerId: uid(c), blockedId: target })
        .onConflictDoNothing();
      await tx
        .delete(s.follows)
        .where(
          or(
            and(eq(s.follows.followerId, uid(c)), eq(s.follows.followingId, target)),
            and(eq(s.follows.followerId, target), eq(s.follows.followingId, uid(c))),
          ),
        );
    });
    return c.json({ blocked: true });
  });
  app.delete('/v1/blocks/:id', async (c) => {
    await db
      .delete(s.blocks)
      .where(and(eq(s.blocks.blockerId, uid(c)), eq(s.blocks.blockedId, c.req.param('id'))));
    return c.body(null, 204);
  });
  app.post('/v1/reports', async (c) => {
    const data = await body(c, reportSchema);
    if (data.targetType === 'activity') await activity(data.targetId, uid(c));
    else if (data.targetType === 'profile') {
      await athleteExists(data.targetId);
      if (await blocked(uid(c), data.targetId)) fail(404, 'Atleta indisponível');
    } else {
      const [comment] = await db.select().from(s.comments).where(eq(s.comments.id, data.targetId));
      if (!comment) fail(404, 'Comentário não encontrado');
      await activity(comment.activityId, uid(c));
    }
    const [report] = await db
      .insert(s.reports)
      .values({ ...data, id: randomUUID(), reporterId: uid(c) })
      .returning();
    return c.json({ id: report.id }, 201);
  });
  app.get('/v1/me/export', async (c) => {
    const own = await db
      .select()
      .from(s.activities)
      .where(eq(s.activities.ownerId, uid(c)));
    const ownIds = own.map((a) => a.id);
    const points = ownIds.length
      ? await db.select().from(s.trackPoints).where(inArray(s.trackPoints.activityId, ownIds))
      : [];
    c.header('Content-Disposition', 'attachment; filename="livesrun-dados.json"');
    return c.json({
      exportedAt: new Date().toISOString(),
      profile: c.get('profile'),
      email: c.get('athlete').email,
      activities: own,
      points,
      comments: await db
        .select()
        .from(s.comments)
        .where(eq(s.comments.userId, uid(c))),
      likes: await db
        .select()
        .from(s.likes)
        .where(eq(s.likes.userId, uid(c))),
      follows: await db
        .select()
        .from(s.follows)
        .where(eq(s.follows.followerId, uid(c))),
      blocks: await db
        .select()
        .from(s.blocks)
        .where(eq(s.blocks.blockerId, uid(c))),
      reports: await db
        .select()
        .from(s.reports)
        .where(eq(s.reports.reporterId, uid(c))),
    });
  });
  app.delete('/v1/me', async (c) => {
    const parsed = await body(c, z.object({ confirmation: z.literal('EXCLUIR') }));
    void parsed;
    await db.transaction(async (tx) => {
      await tx.delete(s.invites).where(eq(s.invites.email, c.get('athlete').email));
      await tx.delete(s.user).where(eq(s.user.id, uid(c)));
    });
    return c.body(null, 204);
  });
  app.use('/v1/admin/*', async (c, next) => {
    if (c.get('profile').role !== 'admin') fail(403, 'Acesso administrativo necessário');
    await next();
  });
  app.get('/v1/admin/reports', async (c) =>
    c.json({
      items: await db.select().from(s.reports).orderBy(desc(s.reports.createdAt)).limit(100),
    }),
  );
  app.post('/v1/admin/actions', async (c) => {
    const data = await body(
      c,
      z.object({
        action: z.enum(['remove_activity', 'remove_comment', 'suspend', 'restore', 'resolve']),
        targetId: z.string().min(1).max(100),
      }),
    );
    if (data.targetId === uid(c) && data.action === 'suspend')
      fail(400, 'Não suspenda a própria conta');
    await db.transaction(async (tx) => {
      if (data.action === 'remove_activity')
        await tx.delete(s.activities).where(eq(s.activities.id, data.targetId));
      if (data.action === 'remove_comment')
        await tx.delete(s.comments).where(eq(s.comments.id, data.targetId));
      if (data.action === 'suspend' || data.action === 'restore')
        await tx
          .update(s.profiles)
          .set({ suspended: data.action === 'suspend' })
          .where(eq(s.profiles.userId, data.targetId));
      if (data.action === 'resolve')
        await tx
          .update(s.reports)
          .set({ status: 'resolved' })
          .where(eq(s.reports.id, data.targetId));
      await tx.insert(s.audit).values({
        id: randomUUID(),
        actorId: uid(c),
        action: data.action,
        targetId: data.targetId,
      });
    });
    return c.json({ ok: true });
  });
  return app;
}
