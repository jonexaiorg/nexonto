export interface AiGenerateInput {
  systemMessage: string;
  userMessage: string;
  responseSchema: Record<string, unknown>;
  maxOutputTokens?: number;
}

export interface AiProvider {
  readonly modelId: string;
  generate(input: AiGenerateInput, signal: AbortSignal): Promise<unknown>;
}

export type AiProviderFailure = 'rate_limited' | 'timeout' | 'unavailable' | 'response_too_large' | 'invalid_response';
export class AiProviderError extends Error {
  constructor(public readonly failure: AiProviderFailure, message: string, public readonly statusCode?: number) {
    super(message);
    this.name = 'AiProviderError';
  }
}
