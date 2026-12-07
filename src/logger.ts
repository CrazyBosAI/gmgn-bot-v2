import { appendFileSync } from "node:fs";
import { redact, safeMeta } from "./redact.js";

export type LogLevel = "debug" | "info" | "warn" | "error";

const LEVEL_ORDER: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

export interface LogEntry {
  ts: string;
  level: LogLevel;
  msg: string;
  meta?: Record<string, unknown>;
}

export class Logger {
  private buffer: LogEntry[] = [];
  private maxEntries: number;

  constructor(
    private level: LogLevel = "info",
    private filePath?: string,
    maxEntries = 200,
  ) {
    this.maxEntries = maxEntries;
  }

  setLevel(level: LogLevel): void {
    this.level = level;
  }

  recent(limit = 50): LogEntry[] {
    return this.buffer.slice(-limit);
  }

  private write(level: LogLevel, message: string, meta?: Record<string, unknown>): void {
    if (LEVEL_ORDER[level] < LEVEL_ORDER[this.level]) return;
    const entry: LogEntry = {
      ts: new Date().toISOString(),
      level,
      msg: redact(message),
      ...(meta ? { meta: safeMeta(meta) } : {}),
    };
    this.buffer.push(entry);
    if (this.buffer.length > this.maxEntries) {
      this.buffer.splice(0, this.buffer.length - this.maxEntries);
    }
    const line = JSON.stringify(entry);
    const stream = level === "error" ? process.stderr : process.stdout;
    stream.write(line + "\n");
    if (this.filePath) {
      appendFileSync(this.filePath, line + "\n");
    }
  }

  debug(message: string, meta?: Record<string, unknown>): void {
    this.write("debug", message, meta);
  }
  info(message: string, meta?: Record<string, unknown>): void {
    this.write("info", message, meta);
  }
  warn(message: string, meta?: Record<string, unknown>): void {
    this.write("warn", message, meta);
  }
  error(message: string, meta?: Record<string, unknown>): void {
    this.write("error", message, meta);
  }
}

export const defaultLogger = new Logger("info");
