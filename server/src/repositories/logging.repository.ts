import { ConsoleLogger, Inject, Injectable, Scope } from '@nestjs/common';
import { isLogLevelEnabled } from '@nestjs/common/services/utils/is-log-level-enabled.util';
import { ClsService } from 'nestjs-cls';
import { inspect } from 'node:util';
import { Telemetry } from 'src/decorators.js';
import { LogFormat, LogLevel } from 'src/enum.js';
import { ConfigRepository } from 'src/repositories/config.repository.js';
import { appendJobLog } from 'src/utils/job-context.js';

type LogDetails = any;
type LogFunction = () => string;

const JOB_LOG_LEVELS = new Set([LogLevel.Log, LogLevel.Warn, LogLevel.Error, LogLevel.Fatal]);

const formatJobLogDetail = (detail: LogDetails) => {
  if (detail instanceof Error) {
    return detail.stack ?? detail.message;
  }

  return typeof detail === 'string' ? detail : inspect(detail, { depth: 3, breakLength: Infinity });
};

const LOG_LEVELS = [LogLevel.Verbose, LogLevel.Debug, LogLevel.Log, LogLevel.Warn, LogLevel.Error, LogLevel.Fatal];

enum LogColor {
  RED = 31,
  GREEN = 32,
  YELLOW = 33,
  BLUE = 34,
  MAGENTA_BRIGHT = 95,
  CYAN_BRIGHT = 96,
}

let appName: string | undefined;
let logLevels: LogLevel[] = [LogLevel.Log, LogLevel.Warn, LogLevel.Error, LogLevel.Fatal];

export class MyConsoleLogger extends ConsoleLogger {
  private isColorEnabled: boolean;

  constructor(
    private cls: ClsService | undefined,
    options?: { json?: boolean; color?: boolean; context?: string },
  ) {
    super(options?.context || MyConsoleLogger.name, {
      json: options?.json ?? false,
    });
    this.isColorEnabled = !options?.json && (options?.color || false);
  }

  isLevelEnabled(level: LogLevel) {
    return isLogLevelEnabled(level, logLevels);
  }

  formatContext(context: string): string {
    let prefix = appName || '';
    if (context) {
      prefix += (prefix ? ':' : '') + context;
    }

    const correlationId = this.cls?.getId();
    if (correlationId) {
      prefix += `~${correlationId}`;
    }

    if (!prefix) {
      return '';
    }

    return this.colors.yellow(`[${prefix}]`) + ' ';
  }

  private colors = {
    red: (text: string) => this.withColor(text, LogColor.RED),
    green: (text: string) => this.withColor(text, LogColor.GREEN),
    yellow: (text: string) => this.withColor(text, LogColor.YELLOW),
    blue: (text: string) => this.withColor(text, LogColor.BLUE),
    magentaBright: (text: string) => this.withColor(text, LogColor.MAGENTA_BRIGHT),
    cyanBright: (text: string) => this.withColor(text, LogColor.CYAN_BRIGHT),
  };

  private withColor(text: string, color: LogColor) {
    return this.isColorEnabled ? `\u{1B}[${color}m${text}\u{1B}[39m` : text;
  }
}

@Injectable({ scope: Scope.TRANSIENT })
@Telemetry({ enabled: false })
export class LoggingRepository {
  private logger: MyConsoleLogger;
  private context?: string;

  constructor(
    @Inject(ClsService) cls: ClsService | undefined,
    @Inject(ConfigRepository) configRepository: ConfigRepository | undefined,
  ) {
    let isNoColor = false;
    let logFormat = LogFormat.Console;
    if (configRepository) {
      const env = configRepository.getEnv();
      isNoColor = env.noColor;
      logFormat = env.logFormat ?? logFormat;
    }
    this.logger = new MyConsoleLogger(cls, {
      context: LoggingRepository.name,
      json: logFormat === LogFormat.Json,
      color: !isNoColor,
    });
  }

  static create(context?: string) {
    const logger = new LoggingRepository(undefined, undefined);
    if (context) {
      logger.setContext(context);
    }

    return logger;
  }

  setAppName(name: string): void {
    appName = name.charAt(0).toUpperCase() + name.slice(1);
  }

  setContext(context: string) {
    this.context = context;
    this.logger.setContext(context);
  }

  isLevelEnabled(level: LogLevel) {
    return this.logger.isLevelEnabled(level);
  }

  setLogLevel(level: LogLevel | false): void {
    logLevels = level ? LOG_LEVELS.slice(LOG_LEVELS.indexOf(level)) : [];
  }

  getLogLevel(): LogLevel {
    return logLevels[0] || LogLevel.Fatal;
  }

  verbose(message: string, ...details: LogDetails) {
    this.handleMessage(LogLevel.Verbose, message, details);
  }

  verboseFn(message: LogFunction, ...details: LogDetails) {
    this.handleFunction(LogLevel.Verbose, message, details);
  }

  debug(message: string, ...details: LogDetails) {
    this.handleMessage(LogLevel.Debug, message, details);
  }

  debugFn(message: LogFunction, ...details: LogDetails) {
    this.handleFunction(LogLevel.Debug, message, details);
  }

  log(message: string, ...details: LogDetails) {
    this.handleMessage(LogLevel.Log, message, details);
  }

  warn(message: string, ...details: LogDetails) {
    this.handleMessage(LogLevel.Warn, message, details);
  }

  error(message: string | Error, ...details: LogDetails) {
    this.handleMessage(LogLevel.Error, message, details);
  }

  fatal(message: string, ...details: LogDetails) {
    this.handleMessage(LogLevel.Fatal, message, details);
  }

  deprecate(message: string) {
    this.warn(`[Deprecated] ${message}`);
  }

  private handleFunction(level: LogLevel, message: LogFunction, details: LogDetails[]) {
    if (this.logger.isLevelEnabled(level)) {
      this.handleMessage(level, message(), details);
    }
  }

  private handleMessage(level: LogLevel, message: string | Error, details: LogDetails[]) {
    if (JOB_LOG_LEVELS.has(level) && this.logger.isLevelEnabled(level)) {
      const parts = [message, ...details].map((part) => formatJobLogDetail(part));
      appendJobLog(
        `${new Date().toISOString()} ${level.toUpperCase()} [${this.context ?? 'Immich'}] ${parts.join(' ')}`,
      );
    }

    switch (level) {
      case LogLevel.Verbose: {
        this.logger.verbose(message, ...details);
        break;
      }

      case LogLevel.Debug: {
        this.logger.debug(message, ...details);
        break;
      }

      case LogLevel.Log: {
        this.logger.log(message, ...details);
        break;
      }

      case LogLevel.Warn: {
        this.logger.warn(message, ...details);
        break;
      }

      case LogLevel.Error: {
        this.logger.error(message, ...details);
        break;
      }

      case LogLevel.Fatal: {
        this.logger.fatal(message, ...details);
        break;
      }
    }
  }
}
