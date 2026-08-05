import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from './app.js';
import type { AppConfig } from './config.js';
import type { DomainDocument } from '@nexonto/domain';

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexonto-test-'));
const config: AppConfig = {
  host: '127.0.0.1', port: 0, dataDir: tempDir, databasePath: path.join(tempDir, 'test.db'), webDist: path.join(tempDir, 'missing-web'), backupLimit: 3, logLevel: 'silent',
};
let app: FastifyInstance;

beforeAll(async () => { app = await buildApp(config); await app.ready(); });
afterAll(async () => { await app.close(); fs.rmSync(tempDir, { recursive: true, force: true }); });

describe('domain document API', () => {
  it('creates, saves with monotonic revision, rejects stale writes, exports, and cascades delete', async () => {
    const created = await app.inject({ method: 'POST', url: '/api/domains', payload: { id: 'integration-domain', displayName: 'Integration' } });
    expect(created.statusCode).toBe(201);
    expect(created.json()).toMatchObject({ id: 'integration-domain', revision: 0, entityCount: 0 });

    const loaded = await app.inject({ method: 'GET', url: '/api/domains/integration-domain/document' });
    expect(loaded.statusCode).toBe(200);
    const document = loaded.json<{ document: DomainDocument }>().document;
    document.model.entities.push({ id: 'entity-1', name: 'Record', aliases: [], description: 'A record', attributes: [{ id: 'attribute-1', name: 'record_id', type: 'string', required: true, primaryKey: true }] });
    document.editor.nodePositions['entity-1'] = { x: 50, y: 60 };

    const saved = await app.inject({ method: 'PUT', url: '/api/domains/integration-domain/document', payload: { expectedRevision: 0, document } });
    expect(saved.statusCode).toBe(200);
    expect(saved.json()).toMatchObject({ revision: 1, summary: { entityCount: 1 } });

    const stale = await app.inject({ method: 'PUT', url: '/api/domains/integration-domain/document', payload: { expectedRevision: 0, document } });
    expect(stale.statusCode).toBe(409);
    expect(stale.json()).toMatchObject({ error: { code: 'REVISION_CONFLICT', details: { currentRevision: 1 } } });

    const check = await app.inject({ method: 'POST', url: '/api/domains/integration-domain/export-check', payload: {} });
    expect(check.statusCode).toBe(200);
    expect(check.json()).toMatchObject({ revision: 1 });
    const exported = await app.inject({ method: 'POST', url: '/api/domains/integration-domain/export', payload: { revision: 1, confirmed: true } });
    expect(exported.statusCode).toBe(200);
    expect(exported.headers['content-type']).toContain('application/yaml');
    expect(exported.body).toContain('domain: "integration-domain"');
    expect(exported.body).not.toContain('nodePositions');

    const removed = await app.inject({ method: 'DELETE', url: '/api/domains/integration-domain' });
    expect(removed.statusCode).toBe(204);
    const missing = await app.inject({ method: 'GET', url: '/api/domains/integration-domain/document' });
    expect(missing.statusCode).toBe(404);
  });

  it('validates domain input and rejects duplicate identifiers', async () => {
    const invalid = await app.inject({ method: 'POST', url: '/api/domains', payload: { id: '1', displayName: '' } });
    expect(invalid.statusCode).toBe(400);
    await app.inject({ method: 'POST', url: '/api/domains', payload: { id: 'duplicate-domain', displayName: 'One' } });
    const duplicate = await app.inject({ method: 'POST', url: '/api/domains', payload: { id: 'duplicate-domain', displayName: 'Two' } });
    expect(duplicate.statusCode).toBe(409);
    expect(duplicate.json()).toMatchObject({ error: { code: 'DOMAIN_ID_EXISTS' } });
  });
});
