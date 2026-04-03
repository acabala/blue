import 'dotenv/config';
import http from 'http';
import { createApp } from './infrastructure/http/app.js';
import { createDbConnection } from './infrastructure/db/drizzle/connection.js';
import { SocketServer } from './infrastructure/websocket/SocketServer.js';

const port = parseInt(process.env.PORT || '3000', 10);

async function main() {
  const { db, pool } = createDbConnection();

  // Create Express app first, then attach socket.io to the same httpServer.
  // This ensures socket.io wraps Express rather than running as a parallel
  // request listener, which would cause both to respond to the same request.
  const { app, processingService } = createApp(db);
  const httpServer = http.createServer(app);
  const socketServer = new SocketServer(httpServer);
  processingService.setSocketServer(socketServer);

  httpServer.listen(port, () => {
    console.log(`Server running on http://localhost:${port}`);
  });

  function shutdown() {
    httpServer.close();
    pool.end();
  }

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
