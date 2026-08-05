import type { FastifyInstance } from 'fastify';
import { GenerateProposalRequestSchema } from '@nexonto/contracts';
import { AppError } from '../errors.js';
import type { ProposalService } from './proposalService.js';

const SESSION_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function registerAiRoutes(app: FastifyInstance, service: ProposalService): void {
  app.get('/api/ai/status', async () => service.status());
  app.get('/api/domains/:domainId/ai/context', async (request) => service.context((request.params as { domainId: string }).domainId));
  app.post('/api/domains/:domainId/ai/proposals', async (request) => {
    const domainId = (request.params as { domainId: string }).domainId;
    const rawSession = request.headers['x-nexonto-session']; const sessionId = Array.isArray(rawSession) ? rawSession[0] : rawSession;
    if (!sessionId || !SESSION_PATTERN.test(sessionId)) throw new AppError(400, 'INVALID_REQUEST', 'X-Nexonto-Session must be a UUID');
    const body = GenerateProposalRequestSchema.parse(request.body);
    const abort = new AbortController(); const onAborted = () => abort.abort(); request.raw.once('aborted', onAborted);
    try {
      const result = await service.generate(domainId, body, sessionId, abort.signal);
      request.log.info({ event: 'ai.proposal.completed', aiRequestId: result.proposal.requestId, durationResult: 'success', counts: { entities: result.proposal.entities.length, relations: result.proposal.relations.length, constraints: result.proposal.constraints.length } });
      return result;
    } finally { request.raw.off('aborted', onAborted); }
  });
}
