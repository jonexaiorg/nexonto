import path from 'node:path';

export interface AiRuntimeConfig {
  enabled: boolean;
  provider: 'openai-compatible';
  endpoint: string;
  model: string;
  apiKey: string;
  responseFormat: 'json-schema' | 'json-object';
  thinkingMode: 'default' | 'disabled' | 'enabled';
  timeoutMs: number;
  maxOutputTokens: number;
  maxTxtBytes: number;
  maxOutputBytes: number;
  maxEntities: number;
  maxAttributesPerEntity: number;
  maxRelations: number;
  maxConstraints: number;
  maxRequestsPerMinute: number;
  maxConcurrentRequests: number;
}

export const DEFAULT_AI_CONFIG: AiRuntimeConfig = {
  enabled: false, provider: 'openai-compatible', endpoint: '', model: '', apiKey: '', responseFormat: 'json-schema', thinkingMode: 'default', timeoutMs: 60_000, maxOutputTokens: 4_096,
  maxTxtBytes: 1_048_576, maxOutputBytes: 2_097_152, maxEntities: 50, maxAttributesPerEntity: 30,
  maxRelations: 100, maxConstraints: 100, maxRequestsPerMinute: 10, maxConcurrentRequests: 4,
};

export interface AppConfig {
  host: string;
  port: number;
  dataDir: string;
  databasePath: string;
  webDist: string;
  backupLimit: number;
  logLevel: string;
  ai?: AiRuntimeConfig;
}

const positiveNumber = (value: string | undefined, fallback: number): number => {
  const parsed = Number(value); return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};
export const resolveAiConfig = (config: AppConfig): AiRuntimeConfig => config.ai ?? DEFAULT_AI_CONFIG;

export function loadConfig(): AppConfig {
  const dataDir = path.resolve(process.env.DATA_DIR ?? path.join(process.cwd(), '../../data'));
  return {
    host: process.env.HOST ?? '127.0.0.1',
    port: Number(process.env.PORT ?? 3000),
    dataDir,
    databasePath: path.join(dataDir, 'nexonto.db'),
    webDist: path.resolve(process.env.WEB_DIST ?? path.join(process.cwd(), '../web/dist')),
    backupLimit: Math.max(1, Number(process.env.BACKUP_LIMIT ?? 5)),
    logLevel: process.env.LOG_LEVEL ?? 'info',
    ai: {
      enabled: process.env.AI_ENABLED === 'true',
      provider: 'openai-compatible',
      endpoint: process.env.AI_ENDPOINT ?? '',
      model: process.env.AI_MODEL ?? '',
      apiKey: process.env.AI_API_KEY ?? '',
      responseFormat: process.env.AI_RESPONSE_FORMAT === 'json-object' ? 'json-object' : 'json-schema',
      thinkingMode: process.env.AI_THINKING_MODE === 'disabled' ? 'disabled' : process.env.AI_THINKING_MODE === 'enabled' ? 'enabled' : 'default',
      timeoutMs: positiveNumber(process.env.AI_TIMEOUT_MS, DEFAULT_AI_CONFIG.timeoutMs),
      maxOutputTokens: Math.floor(positiveNumber(process.env.AI_MAX_OUTPUT_TOKENS, DEFAULT_AI_CONFIG.maxOutputTokens)),
      maxTxtBytes: positiveNumber(process.env.AI_MAX_TXT_BYTES, DEFAULT_AI_CONFIG.maxTxtBytes),
      maxOutputBytes: positiveNumber(process.env.AI_MAX_OUTPUT_BYTES, DEFAULT_AI_CONFIG.maxOutputBytes),
      maxEntities: positiveNumber(process.env.AI_MAX_ENTITIES, DEFAULT_AI_CONFIG.maxEntities),
      maxAttributesPerEntity: positiveNumber(process.env.AI_MAX_ATTRIBUTES_PER_ENTITY, DEFAULT_AI_CONFIG.maxAttributesPerEntity),
      maxRelations: positiveNumber(process.env.AI_MAX_RELATIONS, DEFAULT_AI_CONFIG.maxRelations),
      maxConstraints: positiveNumber(process.env.AI_MAX_CONSTRAINTS, DEFAULT_AI_CONFIG.maxConstraints),
      maxRequestsPerMinute: positiveNumber(process.env.AI_MAX_REQUESTS_PER_MINUTE, DEFAULT_AI_CONFIG.maxRequestsPerMinute),
      maxConcurrentRequests: positiveNumber(process.env.AI_MAX_CONCURRENT_REQUESTS, DEFAULT_AI_CONFIG.maxConcurrentRequests),
    },
  };
}
