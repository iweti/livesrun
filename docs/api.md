# Contrato da API

A especificação OpenAPI 3.1 está em `GET /openapi.json`, gerada a partir dos esquemas Zod compartilhados com o aplicativo. O arquivo `apps/api/src/openapi.ts` documenta entradas, parâmetros, respostas e autorização.

## Autenticação

Rotas Better Auth sob `/api/auth`: cadastro `sign-up/email`, entrada `sign-in/email`, saída `sign-out`, sessão `get-session`, verificação `verify-email` e recuperação `request-password-reset` / `reset-password`. O SDK Better Auth mantém cookies no navegador; o plugin Expo usa SecureStore nos aplicativos nativos.

O cadastro exige `name`, `email`, `password` (12–128 caracteres), `inviteCode`, `adultAccepted: true` e `termsAccepted: true`. A verificação de e-mail é obrigatória para entrar. O convite é vinculado ao e-mail, expira e só pode ser consumido uma vez.

Todas as rotas `/v1` exigem sessão verificada e perfil ativo. A API obtém o identificador pela sessão, nunca por um parâmetro de proprietário fornecido pelo cliente.

## Sincronização de treino

1. `POST /v1/activities`: `{ id, sport: "run" | "walk", startedAt }`; UUID gerado no aparelho. Repetir dados iguais retorna o mesmo treino privado.
2. `PUT /v1/activities/:id/points`: `{ points: [...] }`; cada ponto possui `seq`, `segment`, `latitude`, `longitude`, `timestamp`, `accuracy`. No máximo 500 pontos por lote e sequência entre 0 e 99999. Reenvios iguais são idempotentes; dados diferentes na mesma sequência retornam 409.
3. `POST /v1/activities/:id/finish`: `{ endedAt, expectedPointCount, intervals: [{ start, end }] }`. O servidor exige sequência completa a partir de zero e calcula as métricas. Pausas não entram nos intervalos ativos. Finalização repetida deve conter os mesmos dados.
4. `PATCH /v1/activities/:id`: `{ visibility: "private" | "followers" | "community", caption }`; somente após finalizar. Isso nunca compartilha coordenadas.

`startedAt`/`endedAt`: ISO UTC. `timestamp`, `start` e `end`: Unix em milissegundos. Distância em metros, duração em segundos, ritmo em segundos por quilômetro e velocidade em km/h.

## Histórico e comunidade

| Recurso          | Operações                                                                                           |
| ---------------- | --------------------------------------------------------------------------------------------------- |
| Perfil           | `GET/PATCH/DELETE /v1/me`                                                                           |
| Exportação       | `GET /v1/me/export`                                                                                 |
| Evolução semanal | `GET /v1/me/weekly`                                                                                 |
| Histórico        | `GET /v1/activities?cursor=&limit=&athlete=`                                                        |
| Atividade        | `GET/PATCH/DELETE /v1/activities/:id`                                                               |
| Trajeto privado  | `GET /v1/activities/:id/route`                                                                      |
| Feed             | `GET /v1/feed?cursor=&limit=&discover=true`                                                         |
| Curtida          | `PUT/DELETE /v1/activities/:id/like`                                                                |
| Comentários      | `GET/POST /v1/activities/:id/comments`, `DELETE /v1/comments/:id`                                   |
| Busca            | `GET /v1/athletes?q=`                                                                               |
| Seguir           | `POST/DELETE /v1/athletes/:id/follow`                                                               |
| Solicitações     | `GET /v1/follow-requests`, `POST /v1/follow-requests/:id/approve`, `DELETE /v1/follow-requests/:id` |
| Bloqueios        | `GET /v1/blocks`, `PUT/DELETE /v1/blocks/:id`                                                       |
| Denúncias        | `POST /v1/reports`                                                                                  |
| Moderação        | `GET /v1/admin/reports`, `POST /v1/admin/actions`                                                   |

Histórico, feed e comentários retornam `{ items, nextCursor }`; limite padrão 20, máximo 50. O cursor opaco mantém ordenação por data e identificador. Feed e histórico ordenam pelos treinos mais recentes; comentários pelos comentários mais recentes.

`community` significa atletas autenticados do beta. Perfil público na busca contém apenas nome, identificador e biografia. Não há API anônima para atividades.

## Erros

Formato `{ error: "mensagem" }`; Better Auth usa seu próprio contrato `{ message, code }`. Recurso inacessível retorna 404 para não revelar sua existência. Sessão ausente: 401; conta não verificada/suspensa ou falta de papel: 403; conflito: 409; corpo acima de 256 KiB: 413; orçamento excedido: 429 com `Retry-After`.

A exclusão de conta exige `{ confirmation: "EXCLUIR" }`, remove dados ativos em cascata e invalida sessões. Exportar primeiro é uma escolha do atleta. Retenção de backups depende da operação documentada.
