import fs from 'node:fs';
import Fastify, { type FastifyInstance } from 'fastify';
import fastifyStatic from '@fastify/static';
import { ZodError } from 'zod';
import { checkForExport, deserializeSchema, SchemaImportError, serializeSchema } from '@nexonto/domain';
import { CreateDomainRequestSchema, DuplicateDomainRequestSchema, ExportRequestSchema, ImportDomainRequestSchema, SaveDocumentRequestSchema, UpdateDomainRequestSchema } from '@nexonto/contracts';
import type { AppConfig } from './config.js';
import { resolveAiConfig } from './config.js';
import { AppError, conflict } from './errors.js';
import { RepositoryAiDomainReader } from './ai/domainReader.js';
import { OpenAiCompatibleProvider } from './ai/openaiCompatibleProvider.js';
import type { AiProvider } from './ai/provider.js';
import { ProposalService } from './ai/proposalService.js';
import { registerAiRoutes } from './ai/routes.js';
import { openDatabase } from './persistence/sqlite.js';
import { Repository } from './persistence/repository.js';

export interface BuildAppOptions { aiProvider?: AiProvider }

export async function buildApp(config: AppConfig, options: BuildAppOptions = {}): Promise<FastifyInstance> {
  const app = Fastify({ logger: { level: config.logLevel }, bodyLimit: 5 * 1024 * 1024 });
  const db = openDatabase(config.databasePath);
  const repository = new Repository(db, config.backupLimit);
  const aiConfig = resolveAiConfig(config);
  const configuredProvider = options.aiProvider ?? (aiConfig.enabled && aiConfig.endpoint && aiConfig.model && aiConfig.apiKey ? new OpenAiCompatibleProvider({ endpoint: aiConfig.endpoint, model: aiConfig.model, apiKey: aiConfig.apiKey, responseFormat: aiConfig.responseFormat, thinkingMode: aiConfig.thinkingMode, maxOutputBytes: aiConfig.maxOutputBytes }) : undefined);
  const proposalService = new ProposalService(aiConfig, new RepositoryAiDomainReader(repository), configuredProvider);
  app.addHook('onClose', async () => { db.close(); });

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof ZodError) return reply.status(400).send({ error: { code: 'INVALID_REQUEST', message: 'Request validation failed', details: error.issues, requestId: request.id } });
    if (error instanceof AppError) return reply.status(error.statusCode).send({ error: { code: error.code, message: error.message, ...(error.details !== undefined ? { details: error.details } : {}), requestId: request.id } });
    request.log.error(error);
    return reply.status(500).send({ error: { code: 'INTERNAL_ERROR', message: 'An unexpected server error occurred', requestId: request.id } });
  });

  registerAiRoutes(app, proposalService);
  app.get('/api/health', async () => ({ status: 'ok', database: 'ok' }));
  app.get('/api/domains', async (request) => {
    const query = request.query as { q?: string; sort?: string };
    const sort = query.sort === 'name' || query.sort === 'entities' ? query.sort : 'updated';
    return repository.listDomains(query.q ?? '', sort);
  });
  app.post('/api/domains', async (request, reply) => reply.status(201).send(repository.createDomain(CreateDomainRequestSchema.parse(request.body))));
  app.post('/api/domains/import', async (request, reply) => {
    const body = ImportDomainRequestSchema.parse(request.body);
    try {
      return reply.status(201).send(repository.importDomain(deserializeSchema(body.yaml)));
    } catch (error) {
      if (error instanceof SchemaImportError) throw new AppError(error.code === 'INVALID_YAML' ? 400 : 422, error.code, error.message, error.details);
      throw error;
    }
  });
  app.patch('/api/domains/:domainId', async (request) => repository.updateDomain((request.params as { domainId: string }).domainId, UpdateDomainRequestSchema.parse(request.body)));
  app.post('/api/domains/:domainId/duplicate', async (request, reply) => reply.status(201).send(repository.duplicateDomain((request.params as { domainId: string }).domainId, DuplicateDomainRequestSchema.parse(request.body))));
  app.delete('/api/domains/:domainId', async (request, reply) => {
    repository.deleteDomain((request.params as { domainId: string }).domainId);
    return reply.status(204).send();
  });
  app.get('/api/domains/:domainId/document', async (request) => repository.loadDocument((request.params as { domainId: string }).domainId));
  app.put('/api/domains/:domainId/document', async (request) => {
    const domainId = (request.params as { domainId: string }).domainId;
    const body = SaveDocumentRequestSchema.parse(request.body);
    const result = repository.saveDocument(domainId, body.expectedRevision, body.document);
    return { revision: result.document.revision, savedAt: result.document.savedAt, summary: result.summary };
  });
  app.post('/api/domains/:domainId/export-check', async (request) => {
    const { document } = repository.loadDocument((request.params as { domainId: string }).domainId);
    return { revision: document.revision, issues: checkForExport(document) };
  });
  app.post('/api/domains/:domainId/export', async (request, reply) => {
    const domainId = (request.params as { domainId: string }).domainId;
    const body = ExportRequestSchema.parse(request.body);
    const { document } = repository.loadDocument(domainId);
    if (document.revision !== body.revision) throw conflict('REVISION_CONFLICT', 'The document changed after export check', { currentRevision: document.revision });
    const issues = checkForExport(document);
    const mustFix = issues.filter((item) => item.level === 'mustFix');
    if (mustFix.length) throw new AppError(422, 'EXPORT_BLOCKED', 'The schema has issues that must be fixed', mustFix);
    const confirmations = issues.filter((item) => item.level === 'confirm');
    if (confirmations.length && !body.confirmed) throw new AppError(428, 'EXPORT_CONFIRMATION_REQUIRED', 'Export requires confirmation', confirmations);
    return reply.header('Content-Type', 'application/yaml; charset=utf-8').header('Content-Disposition', `attachment; filename="${domainId}.yaml"`).send(serializeSchema(document));
  });

  if (fs.existsSync(config.webDist)) {
    await app.register(fastifyStatic, { root: config.webDist, wildcard: false });
    app.setNotFoundHandler((request, reply) => {
      if (request.url.startsWith('/api/')) return reply.status(404).send({ error: { code: 'NOT_FOUND', message: 'API endpoint was not found', requestId: request.id } });
      return reply.sendFile('index.html');
    });
  }
  return app;
}
