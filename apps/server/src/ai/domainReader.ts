import { createHash } from 'node:crypto';
import type { Repository } from '../persistence/repository.js';

export interface AiGenerationContext {
  domainId: string;
  displayName: string;
  description: string;
  caseInsensitive: boolean;
  aliasMerge: boolean;
  contextVersion: string;
}
export interface AiDomainReader { getGenerationContext(domainId: string): AiGenerationContext }

const normalize = (value: string): string => value.normalize('NFC');
export function generationContextVersion(input: Omit<AiGenerationContext, 'contextVersion'>): string {
  const canonical = JSON.stringify({ domainId: normalize(input.domainId), displayName: normalize(input.displayName), description: normalize(input.description), caseInsensitive: input.caseInsensitive, aliasMerge: input.aliasMerge });
  return createHash('sha256').update(canonical, 'utf8').digest('hex');
}

export class RepositoryAiDomainReader implements AiDomainReader {
  constructor(private readonly repository: Pick<Repository, 'getSummary' | 'loadDocument'>) {}
  getGenerationContext(domainId: string): AiGenerationContext {
    const summary = this.repository.getSummary(domainId); const { document } = this.repository.loadDocument(domainId);
    const base = { domainId, displayName: summary.displayName, description: summary.description ?? '', caseInsensitive: document.model.disambiguation.caseInsensitive, aliasMerge: document.model.disambiguation.aliasMerge };
    return { ...base, contextVersion: generationContextVersion(base) };
  }
}
