# LivesRun

- Ao modificar o projeto, consulte e registre decisões relevantes em `../iweti-obsidian/livesrun/brain/`, conforme as [orientações do vault](../iweti-obsidian/AGENTS.md#brain-dos-projetos).
- Current scope: navigable frontend MVP with synthetic in-memory data. Do not provision, connect, or enable external databases/services without a new explicit user request. `npm run dev` starts only the interface.

- Monorepo npm: `apps/mobile` (Expo), `apps/api` (Hono), `packages/core` (contracts and GPS calculations).
- Use Node 24 and the committed lockfile. Run `npm run typecheck`, `npm test`, `npm run build` and `npm run format:check` after meaningful changes.
- Native bundles: `cd apps/mobile && npx expo export --platform all`. This does not replace physical-device GPS validation.
- Keep activities private by default. Never expose coordinates, raw point arrays or private map links in social responses, logs or telemetry.
- Authorize every activity, interaction and route request on the server. Validate revocation, blocking and suspension with integration tests.
- Never add secrets to tracked files. `apps/api/.env` and local database files are ignored.
- Never clone real athlete data into preview branches; use synthetic records.
- Preserve the IWETI footer and link to https://iweti.com.
- Do not mark the beta ready until `docs/beta-checklist.md` has evidence of real-device tests and all operational prerequisites.
