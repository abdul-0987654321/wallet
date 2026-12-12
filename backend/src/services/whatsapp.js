import fs from 'node:fs/promises';
import path from 'node:path';
import makeWASocket, {
  DisconnectReason,
  fetchLatestBaileysVersion,
  jidNormalizedUser,
  makeCacheableSignalKeyStore,
  useMultiFileAuthState,
} from '@whiskeysockets/baileys';
import { Boom } from '@hapi/boom';
import pino from 'pino';
import QRCode from 'qrcode';
import qrcodeTerminal from 'qrcode-terminal';

/**
 * Normalize local (03xx... / 3xx...) or international (+92...) phone numbers into a WhatsApp JID.
 */
export function normalizePhoneToJid(rawPhone) {
  if (!rawPhone) return null;
  const trimmed = String(rawPhone).trim();
  if (!trimmed) return null;
  if (trimmed.endsWith('@s.whatsapp.net') || trimmed.endsWith('@g.us')) {
    return trimmed;
  }

  let digits = trimmed.replace(/[^\d]/g, '');
  if (!digits) return null;

  if (digits.startsWith('00')) {
    digits = digits.slice(2);
  } else if (digits.startsWith('0') && digits.length === 11) {
    // Convert Pakistani local mobile format (03001234567 -> 923001234567)
    digits = `92${digits.slice(1)}`;
  } else if (digits.startsWith('3') && digits.length === 10) {
    // Convert 10-digit Pakistani mobile without leading 0 (3001234567 -> 923001234567)
    digits = `92${digits}`;
  }

  if (digits.length < 10) return null;
  return `${digits}@s.whatsapp.net`;
}

export function extractPhoneDigits(rawPhone) {
  const jid = normalizePhoneToJid(rawPhone);
  if (!jid) return null;
  return jid.split('@')[0].split(':')[0];
}

/**
 * Baileys WhatsApp Web API manager with terminal QR login,
 * web QR data URL exposure, target number management, and persistent auth state.
 */
export class WhatsAppService {
  constructor(config) {
    this.config = config;
    this.sock = null;
    this.state = config.whatsappEnabled ? 'idle' : 'disabled';
    this.qrRaw = null;
    this.qrDataUrl = null;
    this.connectedUser = null;
    this.lastError = null;
    this.reconnectTimer = null;
    this.connecting = false;
    this.targetFilePath = path.join(config.whatsappAuthDir, 'target-number.txt');
  }

  async init() {
    await this.#loadSavedTargetNumber();
    if (!this.config.whatsappEnabled) {
      this.state = 'disabled';
      return;
    }
    if (this.connecting) return;
    await this.#connect();
  }

  async #loadSavedTargetNumber() {
    try {
      const saved = (await fs.readFile(this.targetFilePath, 'utf8')).trim();
      if (saved && normalizePhoneToJid(saved)) {
        this.config.whatsappTargetNumber = saved;
      }
    } catch {
      // No saved override file; use env config
    }
  }

  async setTargetNumber(rawPhone) {
    const digits = extractPhoneDigits(rawPhone);
    if (!digits) {
      throw new Error('Enter a valid WhatsApp number (e.g. 923001234567 or 03001234567).');
    }
    this.config.whatsappTargetNumber = digits;
    await fs.mkdir(this.config.whatsappAuthDir, { recursive: true });
    await fs.writeFile(this.targetFilePath, digits, 'utf8');
    return this.getStatus();
  }

  async #connect() {
    this.connecting = true;
    this.state = 'connecting';
    this.lastError = null;

    try {
      await fs.mkdir(this.config.whatsappAuthDir, { recursive: true });
      const { state, saveCreds } = await useMultiFileAuthState(this.config.whatsappAuthDir);
      const logger = pino({ level: 'silent' });
      let version;
      try {
        const fetched = await fetchLatestBaileysVersion();
        version = fetched.version;
      } catch {
        version = undefined;
      }

      const sock = makeWASocket({
        ...(version ? { version } : {}),
        auth: {
          creds: state.creds,
          keys: makeCacheableSignalKeyStore(state.keys, logger),
        },
        logger,
        printQRInTerminal: false,
        browser: ['Personal Khata', 'Chrome', '1.0.0'],
        defaultQueryTimeoutMs: 60000,
        connectTimeoutMs: 60000,
        markOnlineOnConnect: false,
        syncFullHistory: false,
      });

      this.sock = sock;
      sock.ev.on('creds.update', saveCreds);

      sock.ev.on('connection.update', async (update) => {
        const { connection, lastDisconnect, qr } = update;

        if (qr) {
          this.state = 'qr_ready';
          this.qrRaw = qr;
          try {
            this.qrDataUrl = await QRCode.toDataURL(qr, {
              width: 280,
              margin: 2,
              color: { dark: '#0B0F17', light: '#FFFFFF' },
            });
          } catch {
            this.qrDataUrl = null;
          }
          console.log('\n[WhatsApp] Scan this QR code in WhatsApp -> Linked Devices:');
          qrcodeTerminal.generate(qr, { small: true });
        }

        if (connection === 'open') {
          this.state = 'connected';
          this.qrRaw = null;
          this.qrDataUrl = null;
          this.lastError = null;
          const normalizedMe = sock.user?.id ? jidNormalizedUser(sock.user.id) : null;
          const mePhone = normalizedMe ? normalizedMe.split('@')[0] : null;
          this.connectedUser = sock.user
            ? {
                id: normalizedMe || sock.user.id,
                phone: mePhone,
                name: sock.user.name || 'Linked Device',
              }
            : { id: 'connected', phone: null, name: 'Linked Device' };

          // If no target number was set yet, default to the linked WhatsApp account number
          if (!normalizePhoneToJid(this.config.whatsappTargetNumber) && mePhone) {
            this.config.whatsappTargetNumber = mePhone;
          }

          console.log(`[WhatsApp] Connected as ${this.connectedUser.id}`);
        }

        if (connection === 'close') {
          const statusCode =
            lastDisconnect?.error instanceof Boom
              ? lastDisconnect.error.output?.statusCode
              : lastDisconnect?.error?.output?.statusCode;

          const reasonMessage = lastDisconnect?.error?.message || 'Connection closed';
          this.connectedUser = null;

          if (statusCode === DisconnectReason.loggedOut) {
            this.state = 'logged_out';
            this.lastError = 'Device logged out from WhatsApp. Reset session & scan QR again.';
            console.warn('[WhatsApp] Logged out. Reset session to re-link.');
            this.sock = null;
          } else {
            this.state = 'reconnecting';
            this.lastError = reasonMessage;
            console.warn(
              `[WhatsApp] Disconnected (${statusCode ?? 'unknown'}): ${reasonMessage}. Reconnecting in 4s...`
            );
            clearTimeout(this.reconnectTimer);
            this.reconnectTimer = setTimeout(() => {
              this.#connect().catch((err) => {
                this.lastError = err.message;
              });
            }, 4000);
          }
        }
      });
    } catch (err) {
      this.state = 'error';
      this.lastError = err.message;
      console.error('[WhatsApp] Initialization failed:', err.message);
    } finally {
      this.connecting = false;
    }
  }

  async reconnect({ resetAuth = false } = {}) {
    clearTimeout(this.reconnectTimer);
    if (this.sock) {
      try {
        this.sock.end(undefined);
      } catch {
        // ignore close errors
      }
      this.sock = null;
    }

    if (resetAuth) {
      const savedTarget = this.config.whatsappTargetNumber;
      await fs.rm(this.config.whatsappAuthDir, { recursive: true, force: true });
      if (savedTarget && normalizePhoneToJid(savedTarget)) {
        await fs.mkdir(this.config.whatsappAuthDir, { recursive: true });
        await fs.writeFile(this.targetFilePath, savedTarget, 'utf8');
      }
    }

    this.qrRaw = null;
    this.qrDataUrl = null;
    this.connectedUser = null;
    await this.#connect();
    return this.getStatus();
  }

  async sendMessage(phoneOrNull, text) {
    if (!this.config.whatsappEnabled) {
      throw new Error('WhatsApp integration is disabled (WHATSAPP_ENABLED=false).');
    }

    const target = phoneOrNull || this.config.whatsappTargetNumber;
    const rawJid = normalizePhoneToJid(target);
    if (!rawJid) {
      throw new Error(
        'No valid WhatsApp recipient number configured. Set your target number in the Alerts tab or WHATSAPP_TARGET_NUMBER.'
      );
    }

    if (this.state !== 'connected' || !this.sock) {
      throw new Error(`WhatsApp is not connected (current state: ${this.state}). Scan the QR code first.`);
    }

    const digits = rawJid.split('@')[0];
    let targetJid = jidNormalizedUser(rawJid);

    try {
      if (!targetJid.endsWith('@g.us') && typeof this.sock.onWhatsApp === 'function') {
        const results = await this.sock.onWhatsApp(targetJid);
        const match = Array.isArray(results) ? results[0] : null;
        if (match && match.exists === false) {
          throw new Error(
            `Number +${digits} is not registered on WhatsApp. Use full international format (e.g. 923001234567).`
          );
        }
        if (match?.jid) {
          targetJid = jidNormalizedUser(match.jid);
        }
      }

      const result = await this.sock.sendMessage(targetJid, { text });
      return {
        jid: targetJid,
        phone: targetJid.split('@')[0],
        messageId: result?.key?.id || null,
        sentAt: new Date().toISOString(),
      };
    } catch (err) {
      if (err?.message?.includes('bad-request') || err?.data === 400) {
        const detailed = new Error(
          `WhatsApp rejected sending to +${digits} (bad-request). Check the number format (e.g. 923001234567) or click "Reset WhatsApp Session" and re-scan QR.`
        );
        detailed.statusCode = 502;
        throw detailed;
      }
      throw err;
    }
  }

  getStatus() {
    const targetDigits = extractPhoneDigits(this.config.whatsappTargetNumber);
    return {
      enabled: this.config.whatsappEnabled,
      state: this.state,
      qrDataUrl: this.qrDataUrl,
      connectedUser: this.connectedUser,
      targetNumberConfigured: Boolean(targetDigits),
      targetNumber: targetDigits,
      targetNumberMasked: maskPhone(targetDigits),
      lastError: this.lastError,
    };
  }

  async shutdown() {
    clearTimeout(this.reconnectTimer);
    if (this.sock) {
      try {
        this.sock.end(undefined);
      } catch {
        // ignore
      }
      this.sock = null;
    }
  }
}

function maskPhone(phone) {
  const digits = String(phone || '').replace(/[^\d]/g, '');
  if (digits.length < 6) return digits || null;
  return `${digits.slice(0, 4)}••••${digits.slice(-3)}`;
}
