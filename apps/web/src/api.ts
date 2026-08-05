import type { DomainDocument, DomainSummary, ExportIssue } from '@nexonto/domain';
import type { AiGenerationContextResponse, AiStatusResponse, CreateDomainRequest, DuplicateDomainRequest, ExportCheckResponse, GenerateProposalRequest, GenerateProposalResponse, ImportDomainRequest, SaveDocumentResponse, UpdateDomainRequest } from '@nexonto/contracts';

export class ApiError extends Error {
  constructor(public readonly status: number, public readonly code: string, message: string, public readonly details?: unknown) {
    super(message);
    this.name = 'ApiError';
  }
}

interface RequestOptions { timeoutMs?: number; signal?: AbortSignal }
const aiSessionId = crypto.randomUUID();

async function request<T>(path: string, init: RequestInit = {}, options: number | RequestOptions = 12_000): Promise<T> {
  const normalized = typeof options === 'number' ? { timeoutMs: options } : options;
  const controller = new AbortController(); let timedOut = false;
  const timer = globalThis.setTimeout(() => { timedOut = true; controller.abort(); }, normalized.timeoutMs ?? 12_000);
  const callerAbort = () => controller.abort(); normalized.signal?.addEventListener('abort', callerAbort, { once: true });
  try {
    const response = await fetch(path, {
      ...init,
      signal: controller.signal,
      headers: { ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...init.headers },
    });
    if (!response.ok) {
      const body = await response.json().catch(() => undefined) as { error?: { code?: string; message?: string; details?: unknown } } | undefined;
      throw new ApiError(response.status, body?.error?.code ?? 'REQUEST_FAILED', body?.error?.message ?? response.statusText, body?.error?.details);
    }
    if (response.status === 204) return undefined as T;
    return await response.json() as T;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (error instanceof DOMException && error.name === 'AbortError') {
      if (timedOut) throw new ApiError(408, 'REQUEST_TIMEOUT', 'Request timed out');
      throw new ApiError(499, 'REQUEST_CANCELLED', 'Request was cancelled');
    }
    throw new ApiError(0, 'NETWORK_ERROR', error instanceof Error ? error.message : 'Network error');
  } finally {
    globalThis.clearTimeout(timer); normalized.signal?.removeEventListener('abort', callerAbort);
  }
}

export const api = {
  listDomains: (query = '', sort: 'updated' | 'name' | 'entities' = 'updated') => request<DomainSummary[]>(`/api/domains?q=${encodeURIComponent(query)}&sort=${sort}`),
  createDomain: (body: CreateDomainRequest) => request<DomainSummary>('/api/domains', { method: 'POST', body: JSON.stringify(body) }),
  importDomain: (body: ImportDomainRequest) => request<DomainSummary>('/api/domains/import', { method: 'POST', body: JSON.stringify(body) }, 30_000),
  updateDomain: (id: string, body: UpdateDomainRequest) => request<DomainSummary>(`/api/domains/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(body) }),
  duplicateDomain: (id: string, body: DuplicateDomainRequest) => request<DomainSummary>(`/api/domains/${encodeURIComponent(id)}/duplicate`, { method: 'POST', body: JSON.stringify(body) }),
  deleteDomain: (id: string) => request<void>(`/api/domains/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  loadDocument: (id: string) => request<{ document: DomainDocument; recoveredFromRevision?: number }>(`/api/domains/${encodeURIComponent(id)}/document`),
  saveDocument: (id: string, expectedRevision: number, document: DomainDocument) => request<SaveDocumentResponse>(`/api/domains/${encodeURIComponent(id)}/document`, { method: 'PUT', body: JSON.stringify({ expectedRevision, document }) }),
  aiStatus: () => request<AiStatusResponse>('/api/ai/status'),
  aiContext: (id: string) => request<AiGenerationContextResponse>(`/api/domains/${encodeURIComponent(id)}/ai/context`),
  generateAiProposal: (id: string, body: GenerateProposalRequest, signal: AbortSignal, timeoutMs: number) => request<GenerateProposalResponse>(`/api/domains/${encodeURIComponent(id)}/ai/proposals`, { method: 'POST', body: JSON.stringify(body), headers: { 'X-Nexonto-Session': aiSessionId } }, { timeoutMs, signal }),
  exportCheck: (id: string) => request<ExportCheckResponse>(`/api/domains/${encodeURIComponent(id)}/export-check`, { method: 'POST', body: '{}' }),
  async exportYaml(id: string, revision: number, confirmed: boolean): Promise<Blob> {
    const response = await fetch(`/api/domains/${encodeURIComponent(id)}/export`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ revision, confirmed }),
    });
    if (!response.ok) {
      const body = await response.json().catch(() => undefined) as { error?: { code?: string; message?: string; details?: ExportIssue[] } } | undefined;
      throw new ApiError(response.status, body?.error?.code ?? 'EXPORT_FAILED', body?.error?.message ?? response.statusText, body?.error?.details);
    }
    return response.blob();
  },
};
