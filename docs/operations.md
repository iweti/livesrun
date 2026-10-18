# MVP sem infraestrutura

O MVP roda apenas com `npm run dev` e dados fictícios. Não requer banco, e-mail, credenciais ou provisionamento. As instruções abaixo são referências para uma fase futura, a ser autorizada separadamente.

# Operação

## Desenvolvimento e banco

`apps/api/.env` é privado e ignorado pelo Git. Use conexão PostgreSQL com TLS verificado. Sem `DATABASE_URL`, a API cria um PGlite persistente na pasta `.data`; esse modo é recusado quando `NODE_ENV=production`.

O esquema está em Drizzle; SQL versionado em `apps/api/drizzle`. `npm run db:migrate` aplica apenas migrações ainda não registradas, em transações. Para mudanças futuras, crie uma branch de banco com esquema/dados sintéticos, valide nela e só então aplique ao ambiente necessário. O beta não deve compartilhar dados reais com desenvolvimento.

## Implantação da API

1. Criar uma branch separada para o beta, sem copiar atletas reais para previews.
2. Configurar `DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` HTTPS, `TRUSTED_ORIGINS`, `RESEND_API_KEY`, `EMAIL_FROM` verificado e `SUPPORT_EMAIL`.
3. Revisar os textos legais e a identidade do operador. Os textos atuais são uma base de desenvolvimento, não uma política jurídica final.
4. Aplicar migrações na branch de destino e configurar `apps/api/neon.ts` para ela. Usar a CLI Neon autenticada: `neon deploy --env .env` a partir de `apps/api`.
5. Configurar o endpoint definitivo em `EXPO_PUBLIC_API_URL`, limitar a chave de mapas Android ao pacote/assinatura e gerar novos builds.
6. Validar cadastro por convite, verificação, recuperação, gravação offline e toda a matriz de autorização antes de convidar atletas.

O servidor local escuta apenas em `127.0.0.1:3010`. Não há exposição à rede local por padrão. Para testar em telefone físico, prefira um endpoint HTTPS de testes; qualquer mudança de interface deve ser uma configuração deliberada do operador. O backend pode ser hospedado como serviço Node usando `src/server.ts`. Não use `NODE_ENV=development` em uma API pública: o desenvolvimento imprime links de e-mail no terminal. A configuração de produção recusa ausência de HTTPS ou de entrega de e-mail.

## Distribuição

EAS requer login e credenciais da organização. Use development builds para GPS/SQLCipher e preview builds para os testes de campo. TestFlight e o teste fechado Google Play dependem de contas de desenvolvedor, aprovação e preenchimento das declarações de privacidade e localização.

Não há assinatura, cobrança ou publicação nas lojas automatizada neste repositório.

## Monitoramento, limpeza e suporte

- Acompanhar erros da API por nome, respostas 5xx, falhas de sincronização, taxa de conclusão e relatos de lacunas no GPS. Nunca enviar coordenadas, tokens ou corpos de requisição a telemetria.
- Métricas de produto devem usar identificadores pseudônimos e finalidade documentada. Para o beta, medir repetição de atividade na semana seguinte; hipótese inicial: 40% entre quem concluiu o primeiro treino.
- `npm run maintenance -w @livesrun/api` remove limites, verificações e convites expirados. Agendar diariamente no ambiente escolhido.
- Verificar denúncias diariamente; suspender abuso e registrar resolução. A equipe deve definir o responsável e canal de resposta antes da abertura.
- Configurar retenção de backups de até 30 dias e acesso restrito no ambiente de beta. Documentar o valor efetivamente contratado; não presumir essa retenção no plano gratuito.
- Executar teste de restauração em ambiente isolado, com exportação e conferência de contagens/integridade, antes de aceitar dados reais. Após restaurar backups, reaplicar solicitações de exclusão anteriores à restauração.
- Exclusão de conta remove dados ativos em cascata e revoga sessões; dados não devem reaparecer ao restaurar backups.

## Dependências

O lockfile é versionado. O executor Vitest foi atualizado para a versão corrigida 5.0.5. Há alertas transitivos do ecossistema de build Expo/React Native e Drizzle, incluindo dependências sem correção disponível na data da entrega. Não aplicar `npm audit fix --force`: ele propõe versões incompatíveis ou regressivas. Reavaliar com `npm audit`, atualizar a stack de forma coordenada e testar os builds antes de abrir o beta.

No Neon Functions, configure a borda e os cabeçalhos de IP de acordo com o proxy realmente utilizado. Não confie em `X-Forwarded-For` enviado livremente pelo cliente. Sem IP confiável, Better Auth usa um orçamento compartilhado por rota; isso deve ser dimensionado para o beta.
