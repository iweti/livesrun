import { lt } from 'drizzle-orm';
import { connectDatabase } from './db.js';
import { rateLimits, rateLimit, verification, invites } from './schema.js';
const { db, close } = await connectDatabase();
try {
  const now = new Date();
  await db.delete(rateLimits).where(lt(rateLimits.resetAt, now));
  await db.delete(rateLimit).where(lt(rateLimit.lastRequest, Date.now() - 86400000));
  await db.delete(verification).where(lt(verification.expiresAt, now));
  await db.delete(invites).where(lt(invites.expiresAt, new Date(Date.now() - 30 * 86400000)));
  console.log('Registros operacionais expirados removidos.');
} finally {
  await close();
}
