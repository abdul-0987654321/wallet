import fs from 'node:fs/promises';
import makeWASocket, {
  DisconnectReason,
  fetchLatestBaileysVersion,
  useMultiFileAuthState,
} from '@whiskeysockets/baileys';
import { Boom } from '@hapi/boom';
import pino from 'pino';
import QRCode from 'qrcode';
import qrcodeTerminal from 'qrcode-terminal';

/**
 * Normalize local (03xx...) or international (+92...) phone numbers into a WhatsApp JID.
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
  }

  if (digits.length < 10) return null;
  return `${digits}@s.whatsapp.net`;
}

/**
 * Baileys WhatsApp Web API manager with terminal QR login,
 * web QR data URL exposure, and persistent multi-file auth state.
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
  }

  async init() {
    if (!this.config.whatsappEnabled) {
      this.state = 'disabled';
      return;
    }
    if (this.connecting) return;
    await this.#connect();
  }

  async #connect() {
    this.connecting = true;
    this.state = 'connecting';
    this.lastError = null;

    try {
      await fs.mkdir(this.config.whatsappAuthDir, { recursive: true });
      const { state, saveCreds } = await useMultiFileAuthState(this.config.whatsappAuthDir);
      let version;
      try {
        const fetched = await fetchLatestBaileysVersion();
        version = fetched.version;
      } catch {
        version = undefined;
      }

      const sock = makeWASocket({
        ...(version ? { version } : {}),
        auth: state,
        logger: pino({ level: 'silent' }),
        printQRInTerminal: false,
        browser: ['Personal Khata', 'Chrome', '1.0.0'],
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
          this.connectedUser = sock.user
            ? { id: sock.user.id, name: sock.user.name || 'Linked Device' }
            : { id: 'connected', name: 'Linked Device' };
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
            console.warn(`[WhatsApp] Disconnected (${statusCode ?? 'unknown'}): ${reasonMessage}. Reconnecting in 4s...`);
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
      await fs.rm(this.config.whatsappAuthDir, { recursive: true, force: true });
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
    const jid = normalizePhoneToJid(target);
    if (!jid) {
      throw new Error(
        'No valid WhatsApp recipient number configured. Set WHATSAPP_TARGET_NUMBER or provide a recipient phone.'
      );
    }

    if (this.state !== 'connected' || !this.sock) {
      throw new Error(`WhatsApp is not connected (current state: ${this.state}). Scan the QR code first.`);
    }

    const result = await this.sock.sendMessage(jid, { text });
    return {
      jid,
      messageId: result?.key?.id || null,
      sentAt: new Date().toISOString(),
    };
  }

  getStatus() {
    return {
      enabled: this.config.whatsappEnabled,
      state: this.state,
      qrDataUrl: this.qrDataUrl,
      connectedUser: this.connectedUser,
      targetNumberConfigured: Boolean(normalizePhoneToJid(this.config.whatsappTargetNumber)),
      targetNumberMasked: maskPhone(this.config.whatsappTargetNumber),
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
