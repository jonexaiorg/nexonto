import { AiProviderError, type AiGenerateInput, type AiProvider } from './provider.js';

export type StubProviderStep = { value: unknown; delayMs?: number } | { error: AiProviderError; delayMs?: number };
export class StubAiProvider implements AiProvider {
  readonly modelId = 'stub-model';
  readonly calls: AiGenerateInput[] = [];
  constructor(private readonly steps: StubProviderStep[]) {}
  async generate(input: AiGenerateInput, signal: AbortSignal): Promise<unknown> {
    this.calls.push(structuredClone(input));
    const step = this.steps.shift(); if (!step) throw new AiProviderError('unavailable', 'No stub response was configured');
    if (step.delayMs) await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(resolve, step.delayMs); const abort = () => { clearTimeout(timer); reject(new AiProviderError('timeout', 'Stub request aborted')); };
      signal.addEventListener('abort', abort, { once: true });
    });
    if ('error' in step) throw step.error;
    return structuredClone(step.value);
  }
}
