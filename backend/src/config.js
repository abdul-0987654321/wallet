import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '../..');
const BACKEND_DIR = path.resolve(__dirname, '..');

// Load .env from repo root first, then backend/.env if present
dotenv.config({ path: path.join(ROOT_DIR, '.env') });
dotenv.config({ path: path.join(BACKEND_DIR, '.env') });

/**
 * Resolve configuration from environment variables with sensible defaults.
 */
export function loadConfig(overrides = {}) {
  const supabaseUrl = (overrides.supabaseUrl ?? process.env.SUPABASE_URL ?? '').trim();
  const supabaseKey = (
    overrides.supabaseKey ??
    process.env.SUPABASE_SERVICE_ROLE_KEY ??
    process.env.SUPABASE_ANON_KEY ??
    ''
  ).trim();

  const hasValidSupabase =
    Boolean(supabaseUrl && supabaseKey) &&
    !supabaseUrl.includes('your-project-ref') &&
    !supabaseKey.includes('your-supabase-');

  const rawAuthDir = overrides.whatsappAuthDir ?? process.env.WHATSAPP_AUTH_DIR ?? './baileys_auth_info';
  const whatsappAuthDir = path.isAbsolute(rawAuthDir)
    ? rawAuthDir
    : path.resolve(BACKEND_DIR, rawAuthDir);

  return {
    port: Number(overrides.port ?? process.env.PORT ?? 3000),
    nodeEnv: overrides.nodeEnv ?? process.env.NODE_ENV ?? 'development',
    rootDir: ROOT_DIR,
    backendDir: BACKEND_DIR,
    frontendDir: path.join(ROOT_DIR, 'frontend'),
    supabaseUrl,
    supabaseKey,
    useSupabase: hasValidSupabase,
    localDataFile: overrides.localDataFile ?? path.join(BACKEND_DIR, 'data', 'khata-local.json'),
    whatsappEnabled: (overrides.whatsappEnabled ?? process.env.WHATSAPP_ENABLED ?? 'true') !== 'false',
    whatsappTargetNumber: (overrides.whatsappTargetNumber ?? process.env.WHATSAPP_TARGET_NUMBER ?? '').trim(),
    whatsappAuthDir,
    alertDaysBefore: Math.max(0, Number(overrides.alertDaysBefore ?? process.env.ALERT_DAYS_BEFORE ?? 2)),
    dueAlertCron: overrides.dueAlertCron ?? process.env.DUE_ALERT_CRON ?? '0 9 * * *',
    customReminderCron: overrides.customReminderCron ?? process.env.CUSTOM_REMINDER_CRON ?? '* * * * *',
    keepAliveEnabled: (overrides.keepAliveEnabled ?? process.env.KEEP_ALIVE_ENABLED ?? 'true') !== 'false',
    keepAliveCron: overrides.keepAliveCron ?? process.env.KEEP_ALIVE_CRON ?? '*/5 * * * *',
    keepAliveUrl: (
      overrides.keepAliveUrl ??
      process.env.KEEP_ALIVE_URL ??
      process.env.RENDER_EXTERNAL_URL ??
      ''
    ).trim(),
    timezone: overrides.timezone ?? process.env.TZ ?? 'Asia/Karachi',
  };
}
