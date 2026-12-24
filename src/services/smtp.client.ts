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

/**
 * Lightweight, dependency-free SMTP mailer for production password reset OTPs.
 * Uses native node:net and node:tls without requiring heavy external dependencies.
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
    const isDirectTls = cfg.secure || cfg.port === 465;

    const timeout = setTimeout(() => {
      if (socket) socket.destroy();
      reject(new Error(`SMTP connection to ${cfg.host}:${cfg.port} timed out after 15s`));
    }, 15000);

    const cleanup = () => {
      clearTimeout(timeout);
      if (socket && !socket.destroyed) {
        socket.end();
      }
    };

    const send = (cmd: string) => {
      if (!socket.destroyed) {
        socket.write(cmd + '\r\n');
      }
    };

    const handleData = (data: Buffer) => {
      const response = data.toString();
      const code = parseInt(response.slice(0, 3), 10);

      // Multi-line response continuation check (e.g. 250-SIZE...)
      if (response.length >= 4 && response[3] === '-') {
        return;
      }

      try {
        switch (stage) {
          case 0: // Initial greeting 220
            if (code !== 220) throw new Error(`SMTP Greeting failed: ${response.trim()}`);
            stage = 1;
            send(`EHLO ${net.isIP(cfg.host) ? `[${cfg.host}]` : cfg.host}`);
            break;

          case 1: // EHLO response 250
            if (code !== 250) throw new Error(`SMTP EHLO failed: ${response.trim()}`);
            if (cfg.user && cfg.pass) {
              stage = 2;
              send('AUTH LOGIN');
            } else {
              stage = 5;
              send(`MAIL FROM:<${cfg.from.replace(/.*<([^>]+)>.*/, '$1')}>`);
            }
            break;

          case 2: // AUTH LOGIN prompt 334 (Username)
            if (code !== 334) throw new Error(`SMTP AUTH LOGIN failed: ${response.trim()}`);
            stage = 3;
            send(Buffer.from(cfg.user || '').toString('base64'));
            break;

          case 3: // AUTH LOGIN prompt 334 (Password)
            if (code !== 334) throw new Error(`SMTP Password prompt failed: ${response.trim()}`);
            stage = 4;
            send(Buffer.from(cfg.pass || '').toString('base64'));
            break;

          case 4: // Auth success 235
            if (code !== 235) throw new Error(`SMTP Authentication failed: ${response.trim()}`);
            stage = 5;
            send(`MAIL FROM:<${cfg.from.replace(/.*<([^>]+)>.*/, '$1')}>`);
            break;

          case 5: // MAIL FROM response 250
            if (code !== 250) throw new Error(`SMTP MAIL FROM failed: ${response.trim()}`);
            stage = 6;
            send(`RCPT TO:<${to}>`);
            break;

          case 6: // RCPT TO response 250
            if (code !== 250) throw new Error(`SMTP RCPT TO failed: ${response.trim()}`);
            stage = 7;
            send('DATA');
            break;

          case 7: // DATA response 354
            if (code !== 354) throw new Error(`SMTP DATA prompt failed: ${response.trim()}`);
            stage = 8;
            const message = [
              `From: ${cfg.from}`,
              `To: ${to}`,
              `Subject: ${subject}`,
              'MIME-Version: 1.0',
              'Content-Type: text/html; charset=UTF-8',
              '',
              html,
              '',
              '.',
            ].join('\r\n');
            send(message);
            break;

          case 8: // Mail queued response 250
            if (code !== 250) throw new Error(`SMTP Mail send failed: ${response.trim()}`);
            cleanup();
            resolve();
            break;

          default:
            break;
        }
      } catch (err) {
        cleanup();
        reject(err);
      }
    };

    if (isDirectTls) {
      socket = tls.connect(cfg.port, cfg.host, { rejectUnauthorized: false }, () => {
        logger.debug(`[SMTP] Connected via TLS to ${cfg.host}:${cfg.port}`);
      });
    } else {
      socket = net.connect(cfg.port, cfg.host, () => {
        logger.debug(`[SMTP] Connected to ${cfg.host}:${cfg.port}`);
      });
    }

    socket.on('data', handleData);
    socket.on('error', (err) => {
      cleanup();
      reject(err);
    });
  });
}
