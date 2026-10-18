import { serve } from '@hono/node-server';
import app from './index.js';
serve(
  {
    fetch: app.fetch,
    port: Number(process.env.PORT ?? 3010),
    hostname: process.env.HOST ?? '127.0.0.1',
  },
  ({ port }) => console.log(`LivesRun API: http://localhost:${port}`),
);
