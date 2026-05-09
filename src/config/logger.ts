import * as fs from 'fs';
import * as path from 'path';
import winston from 'winston';
import { config } from './env';

const logsDir = path.join(process.cwd(), 'logs');
if (config.NODE_ENV === 'production' && !fs.existsSync(logsDir)) {
  fs.mkdirSync(logsDir, { recursive: true });
}

const consoleFormat = winston.format.combine(
  winston.format.colorize(),
  winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
  winston.format.printf(({ level, message, timestamp }) => `[${timestamp}] [${level}]: ${message}`)
);

const jsonLineFormat = winston.format.combine(
  winston.format.timestamp(),
  winston.format.json()
);

const transports: winston.transport[] = [];

if (config.NODE_ENV !== 'production') {
  transports.push(
    new winston.transports.Console({
      format: consoleFormat,
    })
  );
} else {
  transports.push(
    new winston.transports.File({
      filename: path.join(logsDir, 'error.log'),
      level: 'error',
      format: jsonLineFormat,
    }),
    new winston.transports.File({
      filename: path.join(logsDir, 'combined.log'),
      format: jsonLineFormat,
    })
  );
  if (config.LOG_JSON_STDOUT) {
    transports.push(
      new winston.transports.Console({
        format: jsonLineFormat,
      })
    );
  }
}

export const logger = winston.createLogger({
  level: config.NODE_ENV === 'production' ? 'info' : 'debug',
  transports,
});
