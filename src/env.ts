import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

/**
 * Best-effort .env loader for local `dev`/`verify`/`handshake` runs.
 * When launched by an MCP host, env comes from the host config instead, so a
 * missing .env is fine. Uses Node's built-in loader (Node >= 20.6).
 */
export function loadDotEnv(): void {
  const here = dirname(fileURLToPath(import.meta.url));
  const candidates = [
    resolve(process.cwd(), '.env'),
    resolve(here, '..', '.env'),
  ];
  for (const path of candidates) {
    try {
      const loader = (process as { loadEnvFile?: (p: string) => void }).loadEnvFile;
      if (!loader) return;
      loader(path);
      return;
    } catch {
      // try next / ignore if absent
    }
  }
}
