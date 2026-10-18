import { randomBytes, createHash } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { connectDatabase } from './db.js';
import { invites, profiles, user } from './schema.js';
const email = process.argv[2]?.trim().toLowerCase();
if (!email || !email.includes('@'))
  throw new Error('Uso: npm run invite -- email@exemplo.com [--admin]');
const { db, close } = await connectDatabase();
try {
  if (process.argv.includes('--admin')) {
    const [athlete] = await db.select().from(user).where(eq(user.email, email));
    if (!athlete)
      throw new Error('Cadastre e verifique a conta antes de promover um administrador.');
    await db.update(profiles).set({ role: 'admin' }).where(eq(profiles.userId, athlete.id));
    console.log('Administrador configurado.');
  } else {
    const code = randomBytes(24).toString('base64url');
    await db.insert(invites).values({
      hash: createHash('sha256').update(code).digest('hex'),
      email,
      expiresAt: new Date(Date.now() + 7 * 86400000),
    });
    console.log(`Convite de uso único para ${email}, válido por 7 dias: ${code}`);
  }
} finally {
  await close();
}
