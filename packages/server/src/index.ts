import 'dotenv/config';
import http from 'http';
import { createApp } from './infrastructure/http/app.js';
import { createDbConnection } from './infrastructure/db/drizzle/connection.js';
import { SocketServer } from './infrastructure/websocket/SocketServer.js';

const port = parseInt(process.env.PORT || '3000', 10);

async function main() {
  const db = createDbConnection();

  const httpServer = http.createServer();
  const socketServer = new SocketServer(httpServer);

  const app = createApp(db, socketServer);
  httpServer.on('request', app);

  httpServer.listen(port, () => {
    console.log(`Server running on http://localhost:${port}`);
  });
}

main().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
