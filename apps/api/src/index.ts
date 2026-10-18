import { connectDatabase } from './db.js';
import { createAuth, handleAuth } from './auth.js';
import { createApp } from './app.js';
const { db } = await connectDatabase();
const auth = createAuth(db);
export const app = createApp({
  db,
  session: async (headers) => {
    const result = await auth.api.getSession({ headers });
    return result
      ? { id: result.user.id, email: result.user.email, emailVerified: result.user.emailVerified }
      : null;
  },
  authHandler: (request) => handleAuth(auth, db, request),
});
export default app;
