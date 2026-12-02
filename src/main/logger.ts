import log from 'electron-log';
import * as path from 'path';

interface LogContext {
  [key: string]: unknown;
}

function formatContext(context?: LogContext): string {
  if (!context) return '';
  return ' ' + JSON.stringify(context);
}

// ARCH-03 — The log directory is supplied by the caller (index.ts owns Electron and
// resolves app.getPath('logs')) instead of being read here through require('electron').
export function initializeLogger(logDir: string): void {
  log.transports.file.resolvePathFn = () => path.join(logDir, 'main.log');
  log.transports.file.level = 'debug';
  log.transports.file.maxSize = 5242880;

  const isDev = process.env.ELECTRON_IS_DEV === '1';
  log.transports.console.level = isDev ? 'debug' : 'info';

  log.transports.file.format = '{h}:{i}:{s}.{ms} [{level}] {text}';
}

export const logger = {
  debug: (message: string, context?: LogContext) => {
    log.debug(message + formatContext(context));
  },
  info: (message: string, context?: LogContext) => {
    log.info(message + formatContext(context));
  },
  warn: (message: string, context?: LogContext) => {
    log.warn(message + formatContext(context));
  },
  error: (message: string, context?: LogContext) => {
    log.error(message + formatContext(context));
  },
};
