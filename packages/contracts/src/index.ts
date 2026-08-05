import { z } from 'zod';
import { DomainDocumentSchema, DomainIdSchema } from '@nexonto/domain';
export * from './ai.js';
export * from './ai.fixtures.js';

export const CreateDomainRequestSchema = z.object({
  id: DomainIdSchema,
  displayName: z.string().trim().min(1).max(60),
  description: z.string().trim().max(500).optional(),
});

export const ImportDomainRequestSchema = z.object({
  yaml: z.string().min(1).max(1024 * 1024),
});

export const UpdateDomainRequestSchema = z.object({
  displayName: z.string().trim().min(1).max(60),
  description: z.string().trim().max(500).optional(),
});

export const DuplicateDomainRequestSchema = z.object({
  id: DomainIdSchema,
  displayName: z.string().trim().min(1).max(60),
});

export const SaveDocumentRequestSchema = z.object({
  expectedRevision: z.number().int().nonnegative(),
  document: DomainDocumentSchema,
});

export const ExportRequestSchema = z.object({
  revision: z.number().int().nonnegative(),
  confirmed: z.boolean(),
});

export type CreateDomainRequest = z.infer<typeof CreateDomainRequestSchema>;
export type ImportDomainRequest = z.infer<typeof ImportDomainRequestSchema>;
export type UpdateDomainRequest = z.infer<typeof UpdateDomainRequestSchema>;
export type DuplicateDomainRequest = z.infer<typeof DuplicateDomainRequestSchema>;
export type SaveDocumentRequest = z.infer<typeof SaveDocumentRequestSchema>;
export type ExportRequest = z.infer<typeof ExportRequestSchema>;

export interface ApiErrorBody {
  error: { code: string; message: string; details?: unknown; requestId?: string };
}

export interface SaveDocumentResponse {
  revision: number;
  savedAt: string;
  summary: import('@nexonto/domain').DomainSummary;
}

export interface ExportCheckResponse {
  revision: number;
  issues: import('@nexonto/domain').ExportIssue[];
}
