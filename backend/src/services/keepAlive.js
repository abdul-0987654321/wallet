import cron from 'node-cron';

/**
 * Self-ping keep-alive service powered by node-cron.
 * Pings /api/ping every 5 minutes by default so Render Web Services stay awake
 * and scheduled WhatsApp/cron jobs continue running reliably.
 */
export class KeepAliveService {
  constructor(config) {
    this.config = config;
    this.task = null;
    this.boundPort = config.port;
    this.totalPings = 0;
    this.consecutiveFailures = 0;
    this.lastPingAt = null;
    this.lastStatus = 'idle';
    this.lastLatencyMs = null;
    this.lastError = null;
  }

  setPort(port) {
    if (port) {
      this.boundPort = port;
    }
  }

  resolveTargetUrl() {
    const raw = this.config.keepAliveUrl;
    if (raw) {
      const cleaned = raw.replace(/\/+$/, '');
      return cleaned.endsWith('/api/ping') ? cleaned : `${cleaned}/api/ping`;
    }
    return `http://127.0.0.1:${this.boundPort}/api/ping`;
  }

  start() {
    this.stop();
    if (!this.config.keepAliveEnabled) {
      this.lastStatus = 'disabled';
      return;
    }

    if (!cron.validate(this.config.keepAliveCron)) {
      console.warn(`[KeepAlive] Invalid KEEP_ALIVE_CRON "${this.config.keepAliveCron}", skipping.`);
      this.lastStatus = 'invalid_cron';
      return;
    }

    this.task = cron.schedule(
      this.config.keepAliveCron,
      () => {
        this.pingNow().catch((err) => {
          console.error('[KeepAlive] Ping error:', err.message);
        });
      },
      { timezone: this.config.timezone }
    );

    console.log(
      `[KeepAlive] Active (${this.config.keepAliveCron}) -> ${this.resolveTargetUrl()}`
    );
  }

  stop() {
    if (this.task) {
      this.task.stop();
      this.task = null;
    }
  }

  async pingNow() {
    const targetUrl = this.resolveTargetUrl();
    const started = Date.now();
    try {
      const res = await fetch(targetUrl, {
        method: 'GET',
        headers: { 'User-Agent': 'KhataVault-KeepAlive/1.0' },
        signal: AbortSignal.timeout(10000),
      });

      const latency = Date.now() - started;
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }

      this.totalPings += 1;
      this.consecutiveFailures = 0;
      this.lastPingAt = new Date().toISOString();
      this.lastStatus = 'ok';
      this.lastLatencyMs = latency;
      this.lastError = null;

      console.log(`[KeepAlive] Ping #${this.totalPings} OK (${latency}ms) -> ${targetUrl}`);
    } catch (err) {
      this.totalPings += 1;
      this.consecutiveFailures += 1;
      this.lastPingAt = new Date().toISOString();
      this.lastStatus = 'error';
      this.lastLatencyMs = Date.now() - started;
      this.lastError = err.message;
      console.warn(`[KeepAlive] Ping #${this.totalPings} failed: ${err.message}`);
    }

    return this.getStatus();
  }

  getStatus() {
    return {
      enabled: this.config.keepAliveEnabled,
      cronExpression: this.config.keepAliveCron,
      targetUrl: this.resolveTargetUrl(),
      totalPings: this.totalPings,
      consecutiveFailures: this.consecutiveFailures,
      lastPingAt: this.lastPingAt,
      lastStatus: this.lastStatus,
      lastLatencyMs: this.lastLatencyMs,
      lastError: this.lastError,
    };
  }
}
