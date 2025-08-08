import * as fs from "fs";
import * as path from "path";

import { inject, singleton } from "tsyringe";
import winston from "winston";

import { CommandLineArgs, ILoggerService } from "../interfaces";

// Your new Logger class using Winston
@singleton()
export class LoggerService implements ILoggerService {
  private logger: winston.Logger;
  private timers: Map<string, number> = new Map();

  constructor(
    @inject("ROOT_FOLDER") private ROOT_FOLDER: string,
    @inject("CommandLineArgs") private args: CommandLineArgs
  ) {
    // Create logs directory if it doesn't exist
    const logsDir = `${this.ROOT_FOLDER}/classified/${this.args.configName}/logs`;
    if (!fs.existsSync(logsDir)) {
      fs.mkdirSync(logsDir, { recursive: true });
    }

    // Set up log file path with date
    // const today = new Date().toISOString().split("T")[0];
    // const logFilePath = path.join(logsDir, `${today}.log`);

    // Define the format for the console and file transports
    const prettyPrintFormat = winston.format.combine(
      winston.format.colorize(),
      winston.format.timestamp({ format: "YYYY-MM-DD HH:mm:ss.SSS" }),
      winston.format.printf(
        ({ level, message, timestamp, hideMeta = false, ...metadata }) => {
          let metaString = "";
          if (Object.keys(metadata).length > 0) {
            metaString = JSON.stringify(metadata, null, 2);
          }

          return hideMeta
            ? `${message}`
            : `${timestamp} ${level}: ${message} ${metaString && `\n${metaString}`}`;
        }
      )
    );

    this.logger = winston.createLogger({
      level: process.env.LOG_LEVEL || "info",
      transports: [
        // Console transport with pretty formatting
        new winston.transports.Console({
          format: prettyPrintFormat,
        }),
      ],
    });
  }

  /**
   * Starts a timer with the specified label
   * @param label - The label for the timer
   */
  time(label: string): void {
    this.timers.set(label, Date.now());
  }

  /**
   * Ends a timer and logs the elapsed time
   * @param label - The label for the timer
   */
  timeEnd(label: string): void {
    const startTime = this.timers.get(label);
    if (startTime) {
      const elapsed = Date.now() - startTime;
      this.timers.delete(label);
      const elapsedSeconds = (elapsed / 1000).toFixed(3);
      this.info(`Timer ended: ${label} - ${elapsed}ms (${elapsedSeconds}s)`);
    } else {
      this.warn(`Timer '${label}' was not found`);
    }
  }

  info(message: string, data?: Record<string, any>): void {
    if (data) {
      this.logger.info(message, data);
    } else {
      this.logger.info(message);
    }
  }

  error(message: string, error?: Error): void {
    if (error) {
      this.logger.error(message, {
        error: error.message,
        stack: error.stack,
      });
    } else {
      this.logger.error(message);
    }
  }

  warn(message: string, data?: Record<string, any>): void {
    if (data) {
      this.logger.warn(message, data);
    } else {
      this.logger.warn(message);
    }
  }

  debug(message: string, data?: Record<string, any>): void {
    if (data) {
      this.logger.debug(message, data);
    } else {
      this.logger.debug(message);
    }
  }
}
