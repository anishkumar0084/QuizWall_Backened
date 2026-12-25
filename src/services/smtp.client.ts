import * as net from 'node:net';
import * as tls from 'node:tls';
import { logger } from '../config/logger';

export interface SmtpConfig {
  host: string;
  port: number;
  user?: string;
  pass?: string;
  from: string;
  secure?: boolean;
}

function extractEmail(raw: string): string {
  const match = raw.match(/<([^>]+)>/);
  return (match ? match[1] : raw).trim();
}

function dotStuff(body: string): string {
  return body.replace(/\r?\n/g, '\r\n').replace(/^\./gm, '..');
}

/**
 * Lightweight, dependency-free SMTP mailer for production password reset OTPs.
 * Supports implicit TLS (port 465 / secure=true) and STARTTLS upgrade (port 587).
 * Sends multipart/alternative (plain text + HTML) for better inbox deliverability.
 */
export async function sendSmtpMail(
  cfg: SmtpConfig,
  to: string,
  subject: string,
  html: string,
  text: string
): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    let socket: net.Socket | tls.TLSSocket;
    let stage = 0;
    let settled = false;
    let buffer = '';
    const isDirectTls = Boolean(cfg.secure) || cfg.port === 465;
    let usingTls = isDirectTls;
    let ehloSupportsStartTls = false;

    const finish = (err?: unknown) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      if (socket && !socket.destroyed) {
        socket.end();
      }
      if (err) reject(err);
      else resolve();
    };

    const timeout = setTimeout(() => {
      if (socket) socket.destroy();
      finish(new Error(`SMTP connection to ${cfg.host}:${cfg.port} timed out after 15s`));
    }, 15000);

    const send = (cmd: string) => {
      if (!socket.destroyed) {
        socket.write(`${cmd}\r\n`);
      }
    };

    const ehloHost = net.isIP(cfg.host) ? `[${cfg.host}]` : cfg.host;

    const attachListeners = (sock: net.Socket | tls.TLSSocket) => {
      sock.on('data', handleData);
      sock.on('error', (err) => {
        finish(err);
      });
    };

    const startAuthOrMail = () => {
      if (cfg.user && cfg.pass) {
        stage = 2;
        send('AUTH LOGIN');
      } else {
        stage = 5;
        send(`MAIL FROM:<${extractEmail(cfg.from)}>`);
      }
    };

    const handleLine = (line: string) => {
      const code = parseInt(line.slice(0, 3), 10);
      if (!Number.isFinite(code)) return;

      // Multi-line response continuation (e.g. 250-STARTTLS)
      if (line.length >= 4 && line[3] === '-') {
        if (stage === 1 && line.toUpperCase().includes('STARTTLS')) {
          ehloSupportsStartTls = true;
        }
        return;
      }

      if (stage === 1 && line.toUpperCase().includes('STARTTLS')) {
        ehloSupportsStartTls = true;
      }

      switch (stage) {
        case 0: { // Initial greeting 220
          if (code !== 220) throw new Error(`SMTP Greeting failed: ${line.trim()}`);
          stage = 1;
          ehloSupportsStartTls = false;
          send(`EHLO ${ehloHost}`);
          break;
        }

        case 1: { // EHLO response 250
          if (code !== 250) throw new Error(`SMTP EHLO failed: ${line.trim()}`);
          if (!usingTls && ehloSupportsStartTls) {
            stage = 10;
            send('STARTTLS');
          } else {
            startAuthOrMail();
          }
          break;
        }

        case 10: { // STARTTLS ready 220
          if (code !== 220) throw new Error(`SMTP STARTTLS failed: ${line.trim()}`);
          socket.removeAllListeners('data');
          socket.removeAllListeners('error');
          const tlsSocket = tls.connect(
            {
              socket,
              servername: net.isIP(cfg.host) ? undefined : cfg.host,
              rejectUnauthorized: true,
            },
            () => {
              usingTls = true;
              buffer = '';
              stage = 1;
              ehloSupportsStartTls = false;
              logger.debug(`[SMTP] Upgraded to TLS for ${cfg.host}:${cfg.port}`);
              send(`EHLO ${ehloHost}`);
            }
          );
          socket = tlsSocket;
          attachListeners(socket);
          break;
        }

        case 2: { // AUTH LOGIN prompt 334 (Username)
          if (code !== 334) throw new Error(`SMTP AUTH LOGIN failed: ${line.trim()}`);
          stage = 3;
          send(Buffer.from(cfg.user || '').toString('base64'));
          break;
        }

        case 3: { // AUTH LOGIN prompt 334 (Password)
          if (code !== 334) throw new Error(`SMTP Password prompt failed: ${line.trim()}`);
          stage = 4;
          send(Buffer.from(cfg.pass || '').toString('base64'));
          break;
        }

        case 4: { // Auth success 235
          if (code !== 235) throw new Error(`SMTP Authentication failed: ${line.trim()}`);
          stage = 5;
          send(`MAIL FROM:<${extractEmail(cfg.from)}>`);
          break;
        }

        case 5: { // MAIL FROM response 250
          if (code !== 250) throw new Error(`SMTP MAIL FROM failed: ${line.trim()}`);
          stage = 6;
          send(`RCPT TO:<${to}>`);
          break;
        }

        case 6: { // RCPT TO response 250
          if (code !== 250) throw new Error(`SMTP RCPT TO failed: ${line.trim()}`);
          stage = 7;
          send('DATA');
          break;
        }

        case 7: { // DATA response 354
          if (code !== 354) throw new Error(`SMTP DATA prompt failed: ${line.trim()}`);
          stage = 8;
          const boundary = `----=_QuizWala_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
          const safeText = dotStuff(text || '');
          const safeHtml = dotStuff(html || '');
          const message = [
            `From: ${cfg.from}`,
            `To: ${to}`,
            `Subject: ${subject}`,
            'MIME-Version: 1.0',
            `Content-Type: multipart/alternative; boundary="${boundary}"`,
            '',
            `--${boundary}`,
            'Content-Type: text/plain; charset=UTF-8',
            'Content-Transfer-Encoding: 8bit',
            '',
            safeText,
            '',
            `--${boundary}`,
            'Content-Type: text/html; charset=UTF-8',
            'Content-Transfer-Encoding: 8bit',
            '',
            safeHtml,
            '',
            `--${boundary}--`,
            '',
            '.',
          ].join('\r\n');
          send(message);
          break;
        }

        case 8: { // Mail queued response 250
          if (code !== 250) throw new Error(`SMTP Mail send failed: ${line.trim()}`);
          send('QUIT');
          finish();
          break;
        }

        default:
          break;
      }
    };

    const handleData = (data: Buffer) => {
      buffer += data.toString('utf8');
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';
      try {
        for (const line of lines) {
          if (line.length > 0) {
            handleLine(line);
          }
        }
      } catch (err) {
        finish(err);
      }
    };

    if (isDirectTls) {
      socket = tls.connect(
        {
          host: cfg.host,
          port: cfg.port,
          servername: net.isIP(cfg.host) ? undefined : cfg.host,
          rejectUnauthorized: true,
        },
        () => {
          logger.debug(`[SMTP] Connected via TLS to ${cfg.host}:${cfg.port}`);
        }
      );
    } else {
      socket = net.connect(cfg.port, cfg.host, () => {
        logger.debug(`[SMTP] Connected to ${cfg.host}:${cfg.port}`);
      });
    }

    attachListeners(socket);
  });
}
