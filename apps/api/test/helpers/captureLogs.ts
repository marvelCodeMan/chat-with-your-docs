import { setLogSink } from '../../src/lib/logger';

export function captureLogs(): { lines: string[]; stop: () => void } {
  const lines: string[] = [];
  setLogSink((line) => lines.push(line));
  return { lines, stop: () => setLogSink(() => undefined) };
}
