import { z } from 'zod';
import {
  startActivitySchema,
  uploadSchema,
  finishSchema,
  publishSchema,
  profileSchema,
  commentSchema,
  reportSchema,
  registrationSchema,
  pointSchema,
} from '@livesrun/core';
const activity = z.object({
  id: z.string(),
  ownerId: z.string(),
  sport: z.enum(['run', 'walk']),
  startedAt: z.iso.datetime(),
  endedAt: z.iso.datetime().nullable(),
  status: z.enum(['recording', 'finished']),
  visibility: z.enum(['private', 'followers', 'community']),
  caption: z.string(),
  distanceMeters: z.number(),
  durationSeconds: z.number(),
  paceSecondsPerKm: z.number().nullable(),
  speedKmh: z.number().nullable(),
  hasGaps: z.boolean(),
  author: z.object({ name: z.string(), handle: z.string() }),
  likeCount: z.number(),
  commentCount: z.number(),
  liked: z.boolean(),
});
const schemas = {
  StartActivity: startActivitySchema,
  UploadPoints: uploadSchema,
  FinishActivity: finishSchema,
  PublishActivity: publishSchema,
  UpdateProfile: profileSchema,
  Comment: commentSchema,
  Report: reportSchema,
  Register: registrationSchema,
  ActivitySummary: activity,
  ActivityPage: z.object({ items: z.array(activity), nextCursor: z.string().nullable() }),
  Route: z.object({ points: z.array(pointSchema) }),
  DeleteAccount: z.object({ confirmation: z.literal('EXCLUIR') }),
  AdminAction: z.object({
    action: z.enum(['remove_activity', 'remove_comment', 'suspend', 'restore', 'resolve']),
    targetId: z.string(),
  }),
  Error: z.object({ error: z.string() }),
};
type SchemaName = keyof typeof schemas;
type RouteSpec = {
  path: string;
  method: string;
  description: string;
  input?: SchemaName;
  output?: SchemaName;
  status?: number;
  query?: string[];
  public?: boolean;
};
const routes: RouteSpec[] = [
  { path: '/health', method: 'get', description: 'Saúde do processo', public: true },
  {
    path: '/api/auth/sign-up/email',
    method: 'post',
    description: 'Criar conta com convite e aceite de maioridade/termos',
    input: 'Register',
    public: true,
  },
  { path: '/v1/me', method: 'get', description: 'Perfil e papel da conta autenticada' },
  {
    path: '/v1/me',
    method: 'patch',
    description: 'Editar nome, identificador e biografia',
    input: 'UpdateProfile',
  },
  {
    path: '/v1/me',
    method: 'delete',
    description: 'Excluir a conta e dados ativos em cascata',
    input: 'DeleteAccount',
    status: 204,
  },
  { path: '/v1/me/export', method: 'get', description: 'Exportar dados próprios, sem credenciais' },
  {
    path: '/v1/me/weekly',
    method: 'get',
    description: 'Totais da semana atual e anterior no fuso America/Sao_Paulo',
  },
  {
    path: '/v1/activities',
    method: 'post',
    description: 'Criar atividade privada, idempotente pelo UUID',
    input: 'StartActivity',
    output: 'ActivitySummary',
    status: 201,
  },
  {
    path: '/v1/activities',
    method: 'get',
    description: 'Histórico próprio ou compartilhado por atleta',
    output: 'ActivityPage',
    query: ['cursor', 'limit', 'athlete'],
  },
  {
    path: '/v1/activities/{id}',
    method: 'get',
    description: 'Resumo autorizado, nunca coordenadas',
    output: 'ActivitySummary',
  },
  {
    path: '/v1/activities/{id}',
    method: 'patch',
    description: 'Alterar legenda e visibilidade; somente proprietário',
    input: 'PublishActivity',
    output: 'ActivitySummary',
  },
  {
    path: '/v1/activities/{id}',
    method: 'delete',
    description: 'Excluir atividade própria e interações',
    status: 204,
  },
  {
    path: '/v1/activities/{id}/points',
    method: 'put',
    description: 'Enviar até 500 pontos; reenvio idêntico permitido, conflito devolve 409',
    input: 'UploadPoints',
  },
  {
    path: '/v1/activities/{id}/finish',
    method: 'post',
    description: 'Finalizar somente após receber todos os pontos, recalculando métricas',
    input: 'FinishActivity',
    output: 'ActivitySummary',
  },
  {
    path: '/v1/activities/{id}/route',
    method: 'get',
    description: 'Trajeto somente para o proprietário, inclusive em atividades compartilhadas',
    output: 'Route',
  },
  {
    path: '/v1/activities/{id}/like',
    method: 'put',
    description: 'Curtir atividade acessível de forma idempotente',
  },
  {
    path: '/v1/activities/{id}/like',
    method: 'delete',
    description: 'Retirar curtida',
    status: 204,
  },
  {
    path: '/v1/activities/{id}/comments',
    method: 'get',
    description: 'Comentários visíveis, mais recentes primeiro',
    query: ['cursor', 'limit'],
  },
  {
    path: '/v1/activities/{id}/comments',
    method: 'post',
    description: 'Comentar com filtro básico de linguagem',
    input: 'Comment',
    status: 201,
  },
  {
    path: '/v1/comments/{id}',
    method: 'delete',
    description: 'Remover comentário próprio ou em atividade própria',
    status: 204,
  },
  {
    path: '/v1/feed',
    method: 'get',
    description: 'Feed cronológico de seguindo; discover=true mostra comunidade',
    output: 'ActivityPage',
    query: ['cursor', 'limit', 'discover'],
  },
  {
    path: '/v1/athletes',
    method: 'get',
    description: 'Buscar até 30 perfis, sem contas suspensas ou bloqueadas',
    query: ['q'],
  },
  {
    path: '/v1/athletes/{id}/follow',
    method: 'post',
    description: 'Solicitar aprovação para seguir',
  },
  {
    path: '/v1/athletes/{id}/follow',
    method: 'delete',
    description: 'Cancelar solicitação ou deixar de seguir',
    status: 204,
  },
  { path: '/v1/follow-requests', method: 'get', description: 'Solicitações recebidas' },
  {
    path: '/v1/follow-requests/{id}/approve',
    method: 'post',
    description: 'Aprovar seguidor; id é o identificador da conta solicitante',
  },
  {
    path: '/v1/follow-requests/{id}',
    method: 'delete',
    description: 'Recusar solicitação ou remover seguidor',
    status: 204,
  },
  { path: '/v1/blocks', method: 'get', description: 'Contas bloqueadas pelo usuário' },
  {
    path: '/v1/blocks/{id}',
    method: 'put',
    description: 'Bloquear conta e remover relações em ambas as direções',
  },
  {
    path: '/v1/blocks/{id}',
    method: 'delete',
    description: 'Desbloquear; não restaura relações anteriores',
    status: 204,
  },
  {
    path: '/v1/reports',
    method: 'post',
    description: 'Denunciar conteúdo acessível à moderação',
    input: 'Report',
    status: 201,
  },
  {
    path: '/v1/admin/reports',
    method: 'get',
    description: 'Últimas 100 denúncias; papel admin obrigatório',
  },
  {
    path: '/v1/admin/actions',
    method: 'post',
    description: 'Moderar conteúdo ou conta, com auditoria; papel admin obrigatório',
    input: 'AdminAction',
  },
];
const ref = (name: SchemaName) => ({ $ref: `#/components/schemas/${name}` });
const paths: Record<string, Record<string, unknown>> = {};
for (const route of routes) {
  const parameters = [
    ...Array.from(route.path.matchAll(/\{(\w+)\}/g), (match) => ({
      name: match[1],
      in: 'path',
      required: true,
      schema: { type: 'string' },
    })),
    ...(route.query ?? []).map((name) => ({
      name,
      in: 'query',
      required: false,
      schema:
        name === 'limit'
          ? { type: 'integer', minimum: 1, maximum: 50, default: 20 }
          : name === 'discover'
            ? { type: 'boolean' }
            : { type: 'string' },
    })),
  ];
  const success = String(route.status ?? 200);
  paths[route.path] ??= {};
  paths[route.path][route.method] = {
    summary: route.description,
    operationId: `${route.method}_${route.path.replace(/[^a-zA-Z0-9]/g, '_')}`,
    security: route.public ? [] : [{ session: [] }],
    ...(parameters.length ? { parameters } : {}),
    ...(route.input
      ? {
          requestBody: {
            required: true,
            content: { 'application/json': { schema: ref(route.input) } },
          },
        }
      : {}),
    responses: {
      [success]: {
        description: success === '204' ? 'Sem conteúdo' : 'Sucesso',
        ...(route.output ? { content: { 'application/json': { schema: ref(route.output) } } } : {}),
      },
      ...Object.fromEntries(
        [400, 401, 403, 404, 409, 413, 429, 500].map((status) => [
          status,
          {
            description: {
              400: 'Dados inválidos',
              401: 'Sessão ausente',
              403: 'Conta ou permissão insuficiente',
              404: 'Recurso indisponível',
              409: 'Conflito ou sincronização incompleta',
              413: 'Requisição muito grande',
              429: 'Limite excedido; respeite Retry-After',
              500: 'Falha interna',
            }[status],
            content: { 'application/json': { schema: ref('Error') } },
          },
        ]),
      ),
    },
  };
}
export const openapi = {
  openapi: '3.1.0',
  info: {
    title: 'LivesRun API',
    version: '0.1.0',
    description:
      'Sessão Better Auth obrigatória em /v1. Distância em metros, duração em segundos, ritmo em segundos/km, velocidade em km/h. Datas ISO 8601 UTC. Pontos usam timestamp Unix em milissegundos. Coordenadas apenas ao proprietário.',
  },
  paths,
  components: {
    securitySchemes: {
      session: {
        type: 'apiKey',
        in: 'cookie',
        name: 'better-auth.session_token',
        description:
          'Cookie de sessão Better Auth; clientes nativos usam SecureStore. Em HTTPS usa prefixo __Secure-.',
      },
    },
    schemas: Object.fromEntries(
      Object.entries(schemas).map(([name, schema]) => {
        const { $schema, ...json } = z.toJSONSchema(schema, { unrepresentable: 'any' });
        return [name, json];
      }),
    ),
  },
};
