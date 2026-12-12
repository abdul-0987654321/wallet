import { loadConfig } from './config.js';
import { createRepository } from './db/index.js';
import { WhatsAppService } from './services/whatsapp.js';
import { AlertScheduler } from './services/scheduler.js';
import { KeepAliveService } from './services/keepAlive.js';
import { createApp } from './app.js';

async function bootstrap() {
  const config = loadConfig();
  const repo = createRepository(config);
  const whatsapp = new WhatsAppService(config);
  const scheduler = new AlertScheduler(repo, whatsapp, config);
  const keepAlive = new KeepAliveService(config);

  const app = createApp({ repo, whatsapp, scheduler, keepAlive, config });

  const server = app.listen(config.port, '0.0.0.0', () => {
    const addr = server.address();
    if (addr && typeof addr === 'object') {
      keepAlive.setPort(addr.port);
    }
    console.log(`\n✨ Personal Khata & Alert Server running at http://localhost:${config.port}`);
    console.log(
      `📦 Database mode: ${repo.mode === 'supabase' ? 'Supabase (PostgreSQL)' : 'Local Preview JSON (set SUPABASE_URL & SUPABASE_SERVICE_ROLE_KEY in .env for Supabase)'}`
    );
    keepAlive.start();
  });

  // Start cron schedules and Baileys WhatsApp connection
  scheduler.start();
  whatsapp.init().catch((err) => {
    console.error('[WhatsApp] Startup error:', err.message);
  });

  const shutdown = async () => {
    console.log('\nShutting down gracefully...');
    scheduler.stop();
    keepAlive.stop();
    await whatsapp.shutdown();
    server.close(() => process.exit(0));
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

bootstrap();
