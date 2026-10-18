import { defineConfig } from '@neon/config/v1';
export default defineConfig({
  functions: {
    api: {
      name: 'LivesRun API',
      source: 'src/index.ts',
      env: {
        NODE_ENV: 'production',
        BETTER_AUTH_URL: process.env.BETTER_AUTH_URL!,
        BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET!,
        TRUSTED_ORIGINS: process.env.TRUSTED_ORIGINS!,
        RESEND_API_KEY: process.env.RESEND_API_KEY!,
        EMAIL_FROM: process.env.EMAIL_FROM!,
        SUPPORT_EMAIL: process.env.SUPPORT_EMAIL!,
      },
    },
  },
});
