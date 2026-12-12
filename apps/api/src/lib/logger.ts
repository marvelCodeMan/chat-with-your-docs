type Level = 'info' | 'warn' | 'error';

export type LogFields = {
  requestId?: string;
  userId?: string;
  durationMs?: number;
  code?: string;
  status?: number;
  method?: string;
  path?: string;
  port?: number;
  count?: number;
  errorClass?: string;
  sqlState?: string;
  stack?: string;
  versionId?: string;
  documentId?: string;
  sourceType?: string;
  sizeBytes?: number;
  pages?: number;
  chunks?: number;
  outcome?: string;
  summary?: 'ok' | 'unavailable';
  turnId?: string;
  abstainReason?: string;
  topScore?: number;
  candidates?: number;
  contextChunks?: number;
  rewrite?: 'none' | 'used' | 'failed';
  rewriteMs?: number;
  embedMs?: number;
  retrieveMs?: number;
  answerMs?: number;
  promptTokens?: number;
  completionTokens?: number;
};

type Sink = (line: string) => void;

const stdoutSink: Sink = (line) => {
  process.stdout.write(`${line}\n`);
};

let sink: Sink = stdoutSink;

export function setLogSink(next: Sink | null): void {
  sink = next ?? stdoutSink;
}

function write(level: Level, msg: string, fields: LogFields = {}): void {
  sink(JSON.stringify({ level, msg, time: new Date().toISOString(), ...fields }));
}

export const logger = {
  info: (msg: string, fields?: LogFields) => write('info', msg, fields),
  warn: (msg: string, fields?: LogFields) => write('warn', msg, fields),
  error: (msg: string, fields?: LogFields) => write('error', msg, fields),
};
