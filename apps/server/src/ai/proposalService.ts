import { createHash, randomUUID } from 'node:crypto';
import { OntologyProposalPayloadSchema, type AiStatusResponse, type GenerateProposalRequest, type GenerateProposalResponse, type OntologyProposalPayload } from '@nexonto/contracts';
import { AppError } from '../errors.js';
import type { AiRuntimeConfig } from '../config.js';
import type { AiDomainReader, AiGenerationContext } from './domainReader.js';
import { AiProviderError, type AiProvider } from './provider.js';
import { buildProposalPrompt, buildRepairPrompt } from './prompt.js';

export class ProposalService {
  private readonly inFlight = new Map<string, string>();
  private readonly rate = new Map<string, number[]>();
  constructor(private readonly config: AiRuntimeConfig, private readonly domainReader: AiDomainReader, private readonly provider?: AiProvider) {}

  status(): AiStatusResponse {
    return { enabled: this.config.enabled, configured: Boolean(this.provider), ...(this.provider ? { providerModel: this.provider.modelId } : {}), limits: { maxTxtBytes: this.config.maxTxtBytes, maxEntities: this.config.maxEntities, maxAttributesPerEntity: this.config.maxAttributesPerEntity, maxRelations: this.config.maxRelations, maxConstraints: this.config.maxConstraints, requestTimeoutMs: this.config.timeoutMs } };
  }
  context(domainId: string): { displayName: string; description: string; contextVersion: string } {
    const context = this.domainReader.getGenerationContext(domainId); return { displayName: context.displayName, description: context.description, contextVersion: context.contextVersion };
  }

  async generate(domainId: string, request: GenerateProposalRequest, sessionId: string, clientSignal?: AbortSignal): Promise<GenerateProposalResponse> {
    if (!this.config.enabled || !this.provider) throw new AppError(503, 'AI_NOT_CONFIGURED', 'AI assistance is disabled or not configured');
    const lockKey = `${sessionId}:${domainId}`;
    if (this.inFlight.has(lockKey)) throw new AppError(409, 'AI_REQUEST_IN_PROGRESS', 'A proposal request is already running for this domain and session');
    if (this.inFlight.size >= this.config.maxConcurrentRequests) throw new AppError(429, 'AI_RATE_LIMITED', 'AI request capacity is currently full');
    this.consumeRate(sessionId);
    const serverRequestId = randomUUID(); this.inFlight.set(lockKey, serverRequestId);
    const controller = new AbortController(); const timeout = setTimeout(() => controller.abort('timeout'), this.config.timeoutMs);
    const abort = () => controller.abort('client'); clientSignal?.addEventListener('abort', abort, { once: true });
    try {
      const context = this.domainReader.getGenerationContext(domainId);
      if (context.contextVersion !== request.expectedContextVersion) throw new AppError(409, 'AI_INPUT_CHANGED', 'The domain information changed after confirmation', { context: { displayName: context.displayName, description: context.description, contextVersion: context.contextVersion } });
      if (!context.displayName.trim() || !context.description.trim()) throw new AppError(400, 'INVALID_REQUEST', 'Domain display name and description are required');
      this.validateContext(request);
      const resolvedLocale = resolveLocale(request.locale, request.fallbackLocale, context);
      let raw = await this.callProvider({ ...buildProposalPrompt(context, request, resolvedLocale), maxOutputTokens: this.config.maxOutputTokens }, controller.signal);
      let normalized = omitNullObjectProperties(raw);
      let parsed = OntologyProposalPayloadSchema.safeParse(normalized);
      if (!parsed.success) {
        const validationIssues = parsed.error.issues.slice(0, 20).map((issue) => ({ code: issue.code, path: issue.path.map(String).join('.'), message: issue.message }));
        raw = await this.callProvider({ ...buildRepairPrompt(raw, validationIssues), maxOutputTokens: this.config.maxOutputTokens }, controller.signal);
        normalized = omitNullObjectProperties(raw);
        parsed = OntologyProposalPayloadSchema.safeParse(normalized);
      }
      if (!parsed.success) throw new AppError(502, 'AI_RESPONSE_INVALID', 'The model response did not match the proposal schema', {
        validationIssues: parsed.error.issues.slice(0, 20).map((issue) => ({ code: issue.code, path: issue.path.map(String).join('.') })),
      });
      this.validatePayloadLimits(parsed.data, context);
      const proposal = {
        ...parsed.data,
        requestId: serverRequestId,
        basedOn: {
          clientRequestId: request.clientRequestId, domainId, displayName: context.displayName, description: context.description, contextVersion: context.contextVersion, requestedLocale: request.locale, resolvedLocale,
          ...(request.context ? { context: { fileName: request.context.fileName, sizeBytes: Buffer.byteLength(request.context.content, 'utf8'), sha256: createHash('sha256').update(request.context.content, 'utf8').digest('hex') } } : {}),
        },
      } as GenerateProposalResponse['proposal'];
      return { proposal, generatedAt: new Date().toISOString(), providerModel: this.provider.modelId };
    } finally {
      clearTimeout(timeout); clientSignal?.removeEventListener('abort', abort); this.inFlight.delete(lockKey);
    }
  }

  private validateContext(request: GenerateProposalRequest): void {
    if (!request.context) return;
    const size = Buffer.byteLength(request.context.content, 'utf8');
    if (size > this.config.maxTxtBytes) throw new AppError(413, 'AI_CONTEXT_TOO_LARGE', 'TXT context exceeds the configured size limit');
    if (!request.context.fileName.toLowerCase().endsWith('.txt') || /[\\/\u0000-\u001f]/.test(request.context.fileName) || !request.context.content.trim()) throw new AppError(400, 'AI_CONTEXT_INVALID', 'TXT context is invalid');
  }
  private validatePayloadLimits(payload: OntologyProposalPayload, context: AiGenerationContext): void {
    if (payload.entities.length > this.config.maxEntities || payload.entities.some((item) => item.attributes.length > this.config.maxAttributesPerEntity) || payload.relations.length > this.config.maxRelations || payload.constraints.length > this.config.maxConstraints) throw new AppError(502, 'AI_RESPONSE_TOO_LARGE', 'The model proposal exceeded configured limits');
    const normalize = (value: string) => context.caseInsensitive ? value.normalize('NFC').toLocaleLowerCase('en-US') : value.normalize('NFC');
    const entityNames = payload.entities.map((item) => normalize(item.name)); const relationNames = payload.relations.map((item) => normalize(item.name));
    if (new Set(entityNames).size !== entityNames.length || new Set(relationNames).size !== relationNames.length) throw new AppError(502, 'AI_RESPONSE_INVALID', 'The model proposal contains ambiguous names');
  }
  private consumeRate(sessionId: string): void {
    const now = Date.now(); const recent = (this.rate.get(sessionId) ?? []).filter((item) => now - item < 60_000);
    if (recent.length >= this.config.maxRequestsPerMinute) throw new AppError(429, 'AI_RATE_LIMITED', 'AI request rate limit exceeded');
    recent.push(now); this.rate.set(sessionId, recent);
  }
  private async callProvider(input: ReturnType<typeof buildProposalPrompt>, signal: AbortSignal): Promise<unknown> {
    try { return await this.provider!.generate(input, signal); }
    catch (error) {
      if (error instanceof AppError) throw error;
      if (error instanceof AiProviderError) {
        if (error.failure === 'rate_limited') throw new AppError(429, 'AI_RATE_LIMITED', 'The model service rate limit was reached');
        if (error.failure === 'response_too_large') throw new AppError(502, 'AI_RESPONSE_TOO_LARGE', 'The model response exceeded the configured size limit');
        if (error.failure === 'invalid_response') throw new AppError(502, 'AI_RESPONSE_INVALID', 'The model service returned an invalid response');
        if (error.failure === 'timeout') throw new AppError(504, 'AI_REQUEST_TIMEOUT', 'The model request timed out');
        const details = error.statusCode ? { providerStatus: error.statusCode } : undefined;
        if (error.statusCode === 400 || error.statusCode === 422) throw new AppError(502, 'AI_PROVIDER_UNAVAILABLE', 'The model service rejected the request format or model parameters', details);
        if (error.statusCode === 401 || error.statusCode === 403) throw new AppError(502, 'AI_PROVIDER_UNAVAILABLE', 'The model service rejected the configured credentials', details);
        if (error.statusCode === 404) throw new AppError(502, 'AI_PROVIDER_UNAVAILABLE', 'The model endpoint or configured model was not found', details);
        throw new AppError(502, 'AI_PROVIDER_UNAVAILABLE', 'The model service is unavailable', details);
      }
      if (signal.aborted) throw new AppError(504, 'AI_REQUEST_TIMEOUT', 'The model request timed out or was cancelled');
      throw new AppError(502, 'AI_PROVIDER_UNAVAILABLE', 'The model service is unavailable');
    }
  }
}

function omitNullObjectProperties(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(omitNullObjectProperties);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([, propertyValue]) => propertyValue !== null)
      .map(([key, propertyValue]) => [key, omitNullObjectProperties(propertyValue)]),
  );
}

function resolveLocale(locale: GenerateProposalRequest['locale'], fallback: GenerateProposalRequest['fallbackLocale'], context: AiGenerationContext): 'en-US' | 'zh-CN' {
  if (locale !== 'auto') return locale;
  return /[\u3400-\u9fff]/.test(`${context.displayName}${context.description}`) ? 'zh-CN' : fallback;
}
