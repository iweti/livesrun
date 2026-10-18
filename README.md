# LivesRun

**Every Move Has a Story.** Cada movimento conta uma história.

MVP navegável para validar a identidade e a experiência da LivesRun. Abre diretamente com dados fictícios em memória, sem cadastro real, chamadas à API ou conexão com banco.

## Executar

Requisitos: Node.js 24 e npm.

```sh
npm ci
npm run dev
```

Prévia: http://localhost:8081

Explore Início, Registrar, Histórico e Perfil. As métricas e atividades mostradas são demonstrativas. O MVP não registra trajetos reais nem salva dados de atletas nesta etapa.

## Validação

```sh
npm run typecheck
npm test
npm run format:check
```

A estrutura de backend está preservada em `apps/api` para uma etapa futura, mas não é iniciada por `npm run dev`. A integração do aplicativo permanece desativada por padrão (`EXPO_PUBLIC_ENABLE_API=false`). Não configure serviços externos para revisar o MVP.

O repositório é privado na organização IWETI. Nenhum banco Neon está conectado ao MVP.

![Prévia móvel com dados fictícios](docs/screenshots/mobile-preview.png)

LivesRun © 2026 · Desenvolvido por [IWETI](https://iweti.com).
