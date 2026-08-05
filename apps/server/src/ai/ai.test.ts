import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { validProposalPayload } from '@nexonto/contracts';
import { buildApp } from '../app.js';
import { DEFAULT_AI_CONFIG, type AppConfig } from '../config.js';
import { AiProviderError } from './provider.js';
import { StubAiProvider } from './stubProvider.js';

const apps: Array<{ app: FastifyInstance; directory: string }> = [];
afterEach(async () => { for (const item of apps.splice(0)) { await item.app.close(); fs.rmSync(item.directory, { recursive: true, force: true }); } });

async function setup(provider: StubAiProvider, overrides: Partial<typeof DEFAULT_AI_CONFIG> = {}) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'nexonto-ai-test-'));
  const config: AppConfig = { host: '127.0.0.1', port: 0, dataDir: directory, databasePath: path.join(directory, 'test.db'), webDist: path.join(directory, 'missing-web'), backupLimit: 2, logLevel: 'silent', ai: { ...DEFAULT_AI_CONFIG, enabled: true, endpoint: 'https://not-used.invalid', model: 'stub-model', apiKey: 'test-secret', ...overrides } };
  const app = await buildApp(config, { aiProvider: provider }); await app.ready(); apps.push({ app, directory });
  await app.inject({ method: 'POST', url: '/api/domains', payload: { id: 'ai-domain', displayName: 'Risk Domain', description: 'Risk records and people' } });
  const context = await app.inject({ method: 'GET', url: '/api/domains/ai-domain/ai/context' });
  return { app, context: context.json<{ contextVersion: string }>() };
}
const session = '7c0ce7de-6c50-4b67-9f25-57cc0bc7c16f';
const requestBody = (contextVersion: string) => ({ clientRequestId: '2bbdcc0b-2226-4b95-aa0a-e7fd4570a3a6', expectedContextVersion: contextVersion, locale: 'auto', fallbackLocale: 'en-US' });

describe('AI proposal API', () => {
  it('uses authoritative context, returns validated candidates, and does not persist proposals', async () => {
    const provider = new StubAiProvider([{ value: validProposalPayload }]); const { app, context } = await setup(provider);
    const result = await app.inject({ method: 'POST', url: '/api/domains/ai-domain/ai/proposals', headers: { 'x-nexonto-session': session }, payload: requestBody(context.contextVersion) });
    expect(result.statusCode).toBe(200);
    expect(result.json()).toMatchObject({ proposal: { proposalSchemaVersion: 1, basedOn: { domainId: 'ai-domain', displayName: 'Risk Domain', description: 'Risk records and people' } }, providerModel: 'stub-model' });
    expect(provider.calls).toHaveLength(1); expect(provider.calls[0]?.userMessage).toContain('Risk records and people'); expect(provider.calls[0]?.userMessage).not.toContain('nodePositions');
    const loaded = await app.inject({ method: 'GET', url: '/api/domains/ai-domain/document' });
    expect(loaded.json()).toMatchObject({ document: { revision: 0, model: { entities: [], relations: [], constraints: [] } } });
    const status = await app.inject({ method: 'GET', url: '/api/ai/status' });
    expect(status.body).not.toContain('test-secret'); expect(status.body).not.toContain('not-used.invalid');
  });

  it('rejects a stale context without calling the provider', async () => {
    const provider = new StubAiProvider([{ value: validProposalPayload }]); const { app, context } = await setup(provider);
    await app.inject({ method: 'PATCH', url: '/api/domains/ai-domain', payload: { displayName: 'Changed', description: 'Changed scope' } });
    const result = await app.inject({ method: 'POST', url: '/api/domains/ai-domain/ai/proposals', headers: { 'x-nexonto-session': session }, payload: requestBody(context.contextVersion) });
    expect(result.statusCode).toBe(409); expect(result.json()).toMatchObject({ error: { code: 'AI_INPUT_CHANGED' } }); expect(provider.calls).toHaveLength(0);
  });

  it('performs at most one repair and rejects a second invalid response', async () => {
    const provider = new StubAiProvider([{ value: 'not-json' }, { value: { proposalSchemaVersion: 1 } }]); const { app, context } = await setup(provider);
    const result = await app.inject({ method: 'POST', url: '/api/domains/ai-domain/ai/proposals', headers: { 'x-nexonto-session': session }, payload: requestBody(context.contextVersion) });
    expect(result.statusCode).toBe(502); expect(result.json()).toMatchObject({ error: { code: 'AI_RESPONSE_INVALID' } }); expect(provider.calls).toHaveLength(2);
  });

  it('prevents duplicate in-flight work and keeps health responsive', async () => {
    const provider = new StubAiProvider([{ value: validProposalPayload, delayMs: 80 }]); const { app, context } = await setup(provider);
    const first = app.inject({ method: 'POST', url: '/api/domains/ai-domain/ai/proposals', headers: { 'x-nexonto-session': session }, payload: requestBody(context.contextVersion) });
    await new Promise((resolve) => setTimeout(resolve, 10));
    const duplicate = await app.inject({ method: 'POST', url: '/api/domains/ai-domain/ai/proposals', headers: { 'x-nexonto-session': session }, payload: requestBody(context.contextVersion) });
    const health = await app.inject({ method: 'GET', url: '/api/health' });
    expect(duplicate.statusCode).toBe(409); expect(duplicate.json()).toMatchObject({ error: { code: 'AI_REQUEST_IN_PROGRESS' } }); expect(health.statusCode).toBe(200); expect((await first).statusCode).toBe(200);
  });

  it('maps provider failures and enforces the per-session rate limit', async () => {
    const provider = new StubAiProvider([{ error: new AiProviderError('rate_limited', 'sensitive provider body') }]); const { app, context } = await setup(provider, { maxRequestsPerMinute: 1 });
    const first = await app.inject({ method: 'POST', url: '/api/domains/ai-domain/ai/proposals', headers: { 'x-nexonto-session': session }, payload: requestBody(context.contextVersion) });
    expect(first.statusCode).toBe(429); expect(first.json()).toMatchObject({ error: { code: 'AI_RATE_LIMITED' } }); expect(first.body).not.toContain('sensitive provider body');
    const second = await app.inject({ method: 'POST', url: '/api/domains/ai-domain/ai/proposals', headers: { 'x-nexonto-session': session }, payload: { ...requestBody(context.contextVersion), clientRequestId: 'e142956a-64df-4fad-9a93-c4f95381f18d' } });
    expect(second.statusCode).toBe(429); expect(provider.calls).toHaveLength(1);
  });

  it('returns a safe upstream status without exposing the provider response', async () => {
    const provider = new StubAiProvider([{ error: new AiProviderError('unavailable', 'sensitive provider response', 401) }]); const { app, context } = await setup(provider);
    const result = await app.inject({ method: 'POST', url: '/api/domains/ai-domain/ai/proposals', headers: { 'x-nexonto-session': session }, payload: requestBody(context.contextVersion) });
    expect(result.statusCode).toBe(502);
    expect(result.json()).toMatchObject({ error: { code: 'AI_PROVIDER_UNAVAILABLE', message: 'The model service rejected the configured credentials', details: { providerStatus: 401 } } });
    expect(result.body).not.toContain('sensitive provider response');
  });
});
