import { AiProviderError, type AiGenerateInput, type AiProvider } from './provider.js';

export interface OpenAiCompatibleProviderOptions {
  endpoint: string;
  model: string;
  apiKey: string;
  responseFormat: 'json-schema' | 'json-object';
  thinkingMode: 'default' | 'disabled' | 'enabled';
  maxOutputBytes: number;
}

export class OpenAiCompatibleProvider implements AiProvider {
  readonly modelId: string;
  constructor(private readonly options: OpenAiCompatibleProviderOptions) { this.modelId = options.model; }

  async generate(input: AiGenerateInput, signal: AbortSignal): Promise<unknown> {
    const systemMessage = this.options.responseFormat === 'json-object'
      ? `${input.systemMessage}\nRequired JSON Schema (follow it exactly; omit no required fields and add no unknown fields):\n${JSON.stringify(input.responseSchema)}`
      : input.systemMessage;
    let response: Response;
    try {
      response = await fetch(this.options.endpoint, {
        method: 'POST', signal,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.options.apiKey}` },
        body: JSON.stringify({
          model: this.options.model,
          messages: [{ role: 'system', content: systemMessage }, { role: 'user', content: input.userMessage }],
          response_format: this.options.responseFormat === 'json-object'
            ? { type: 'json_object' }
            : { type: 'json_schema', json_schema: { name: 'ontology_proposal_v1', strict: true, schema: input.responseSchema } },
          ...(this.options.thinkingMode === 'default' ? {} : { thinking: { type: this.options.thinkingMode } }),
          ...(input.maxOutputTokens ? { max_tokens: input.maxOutputTokens } : {}),
        }),
      });
    } catch (error) {
      if (signal.aborted) throw new AiProviderError('timeout', 'The model request was aborted');
      throw new AiProviderError('unavailable', error instanceof Error ? error.message : 'The model service is unavailable');
    }
    if (response.status === 429) throw new AiProviderError('rate_limited', 'The model service rate limit was reached', response.status);
    if (!response.ok) throw new AiProviderError('unavailable', `The model service returned HTTP ${response.status}`, response.status);
    if (!response.body) throw new AiProviderError('invalid_response', 'The model response body is empty');

    const reader = response.body.getReader(); const chunks: Uint8Array[] = []; let size = 0;
    try {
      while (true) {
        const result = await reader.read(); if (result.done) break;
        size += result.value.byteLength;
        if (size > this.options.maxOutputBytes) { await reader.cancel(); throw new AiProviderError('response_too_large', 'The model response exceeded the configured byte limit'); }
        chunks.push(result.value);
      }
    } catch (error) {
      if (error instanceof AiProviderError) throw error;
      if (signal.aborted) throw new AiProviderError('timeout', 'The model request was aborted');
      throw new AiProviderError('unavailable', 'The model response stream failed');
    }
    const bytes = new Uint8Array(size); let offset = 0; for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    let envelope: unknown;
    try { envelope = JSON.parse(new TextDecoder().decode(bytes)); } catch { throw new AiProviderError('invalid_response', 'The model response was not JSON'); }
    const record = envelope as { choices?: Array<{ message?: { content?: unknown } }> };
    const content = record.choices?.[0]?.message?.content;
    if (typeof content !== 'string') {
      if (content && typeof content === 'object') return content;
      throw new AiProviderError('invalid_response', 'The model response did not contain structured content');
    }
    try { return JSON.parse(content.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')); }
    catch { return content; }
  }
}
