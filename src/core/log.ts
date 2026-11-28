/** Minimal CLI output helpers (stdout for results, stderr for warnings/errors). */
export const log = {
  info: (message: string): void => {
    process.stdout.write(`${message}\n`);
  },
  warn: (message: string): void => {
    process.stderr.write(`⚠️  ${message}\n`);
  },
  error: (message: string): void => {
    process.stderr.write(`✖ ${message}\n`);
  },
};
