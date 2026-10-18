# Estado atual do MVP

O produto nesta etapa é uma interface navegável com dados fictícios, sem API ou banco em execução. O conteúdo abaixo descreve a estrutura preservada para uma futura integração; não representa infraestrutura ativa.

# Arquitetura

## Fluxo de dados

```mermaid
flowchart LR
  GPS[GPS do aparelho] --> SQLite[SQLite + SQLCipher]
  SQLite --> Sync[Fila de sincronização]
  Sync --> API[API Hono + Better Auth]
  App[Aplicativo Expo] --> API
  API --> PG[PostgreSQL no Neon]
  API --> Mail[Resend]
```

A captura persiste os pontos antes de depender da rede. Apenas atividades concluídas entram na fila; o envio cria a atividade pelo UUID local, transmite lotes de pontos e finaliza após conferir a contagem. A API recalcula as métricas. Os lotes toleram reenvio idêntico, mas rejeitam uma sequência reutilizada com outro conteúdo. A finalização bloqueia a linha da atividade na transação.

Cada pausa encerra um intervalo ativo e a retomada inicia outro segmento. Amostras com precisão pior que 50 m, velocidade entre pontos superior a 12 m/s, intervalos maiores que 30 segundos e lacunas na sequência quebram o trajeto medido. A distância usa Haversine; o tempo é a soma dos intervalos ativos. Esses limites são parâmetros iniciais para corrida/caminhada e devem ser avaliados em campo.

Se o processo for encerrado, a captura pode parar por restrição do sistema. A recuperação preserva os pontos gravados e encerra o intervalo no último ponto salvo. Não há reconstrução de distância não medida. A exclusão/desinstalação do aplicativo antes da sincronização pode perder os dados locais.

## Segurança

O cliente usa Better Auth com plugin Expo e SecureStore. As sessões são verificadas na API; perfis suspensos e contas removidas são recusados imediatamente. Nenhum usuário pode escolher papel administrativo no formulário de perfil.

O banco local nativo usa SQLCipher com chave aleatória no SecureStore. O app web serve como prévia e cliente de gerenciamento, sem gravador GPS. Nenhum segredo de servidor deve usar prefixo `EXPO_PUBLIC_`.

Todas as atividades começam privadas. Compartilhar libera somente o resumo para seguidores aprovados ou participantes autenticados do beta. O endpoint de coordenadas exige propriedade, inclusive para atividades da comunidade. Não existe endpoint anônimo de trajetos. Consultas sociais reavaliam bloqueios, visibilidade e suspensão a cada chamada. Cabeçalhos `no-store` evitam cache compartilhado.

Filtros de linguagem são apenas uma primeira barreira: denúncias e acompanhamento humano continuam necessários. Ações administrativas deixam trilha de auditoria. O limitador de autenticação e o orçamento por usuário usam o banco, compartilhados entre instâncias; não substituem proteção de tráfego na borda.

## Infraestrutura

- API TypeScript/Hono, Better Auth próprio para utilizar o plugin oficial Expo.
- PostgreSQL/Drizzle no Neon; PGlite somente para desenvolvimento e testes.
- Neon Functions configurado em `apps/api/neon.ts`; produção depende de HTTPS e credenciais de e-mail reais.
- Não há infraestrutura pública de produção nem distribuição nas lojas nesta entrega.

Referências: [Expo Location](https://docs.expo.dev/versions/latest/sdk/location/), [Better Auth e Expo](https://better-auth.com/docs/integrations/expo), [Neon](https://neon.com/docs/get-started/backend-overview).
