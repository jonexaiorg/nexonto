import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { validProposalPayload } from '@nexonto/contracts';
import { buildApp } from '../app.js';
import { DEFAULT_AI_CONFIG, type AppConfig } from '../config.js';
import type { AiGenerateInput, AiProvider } from './provider.js';

class RepeatableE2eProvider implements AiProvider {
  readonly modelId = 'playwright-stub';
  async generate(_input: AiGenerateInput, signal: AbortSignal): Promise<unknown> {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(resolve, 40); const abort = () => { clearTimeout(timer); reject(new Error('aborted')); };
      signal.addEventListener('abort', abort, { once: true });
    });
    return structuredClone(validProposalPayload);
  }
}

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexonto-playwright-'));
const config: AppConfig = {
  host: '127.0.0.1', port: Number(process.env.E2E_PORT ?? 3100), dataDir, databasePath: path.join(dataDir, 'e2e.db'), webDist: path.resolve(process.cwd(), '../web/dist'), backupLimit: 2, logLevel: 'silent',
  ai: { ...DEFAULT_AI_CONFIG, enabled: true, endpoint: 'stub://local', model: 'playwright-stub', apiKey: 'not-a-real-key', maxRequestsPerMinute: 100 },
};
const app = await buildApp(config, { aiProvider: new RepeatableE2eProvider() });
await app.ready();
await app.inject({ method: 'POST', url: '/api/domains', payload: { id: 'ai-e2e', displayName: 'AI E2E Domain', description: 'People, companies, and employment relationships.' } });
await app.listen({ host: config.host, port: config.port });
const stop = async () => { await app.close(); fs.rmSync(dataDir, { recursive: true, force: true }); process.exit(0); };
process.once('SIGINT', () => void stop()); process.once('SIGTERM', () => void stop());
