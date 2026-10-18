# Critérios para abrir o beta

## Verificado por automação

- [x] Cadastro por convite com aceite de maioridade e termos.
- [x] Verificação de e-mail e sessão real com Better Auth.
- [x] Pontos e criação idempotentes; conteúdo conflitante recusado.
- [x] Finalização exige todos os pontos e recalcula métricas.
- [x] Atividades privadas, seguidores aprovados e revogação imediata.
- [x] Coordenadas acessíveis somente pelo proprietário.
- [x] Bloqueios, suspensão, moderação e exclusão em cascata.
- [x] Cálculo sem interpolar pausas, sinal ruim e saltos GPS.

## Antes de convidar atletas reais

- [ ] Verificar GPS por 60 minutos com tela bloqueada em Android e iPhone reais.
- [ ] Percurso conhecido de pelo menos 2 km a céu aberto: diferença máxima de 5%.
- [ ] Pausar, retomar, ficar offline, encerrar processo e recuperar sem duplicação.
- [ ] Testar precisão aproximada, GPS desativado, permissão temporária/negada e economia de bateria.
- [ ] Confirmar SQLCipher no binário e uso sem rede após o primeiro login.
- [ ] Testar VoiceOver/TalkBack, fontes ampliadas e alvos de toque.
- [ ] Validar verificação e recuperação de senha com e-mails reais e deep links em ambos os sistemas.
- [ ] Configurar e restringir chave de mapas Android.
- [ ] Finalizar identificação do operador, suporte, regras da comunidade e política de privacidade, incluindo bases legais, fornecedores, transferência internacional e retenção.
- [ ] Designar responsável pela moderação e resposta a incidentes.
- [ ] Separar beta de desenvolvimento; configurar backups e comprovar restauração.
- [ ] Revisar dependências e alertas de segurança antes de distribuição.
- [ ] Assinar builds e configurar TestFlight/Google Play fechado; até 50 adultos por quatro semanas.

A exportação do bundle JavaScript verifica resolução de módulos, mas não comprova build nativo assinado, aprovação de loja, funcionamento de sensores ou consumo de bateria.
