import type { SqliteDatabase } from './sqlite.js';
import { cloneDocumentForDomain, createEmptyDocument, DomainDocumentSchema, summarizeDocument, type DomainDocument, type DomainSummary } from '@nexonto/domain';
import { AppError, conflict, notFound } from '../errors.js';

interface DomainRow {
  id: string;
  display_name: string;
  description: string | null;
  schema_version: number;
  revision: number;
  entity_count: number;
  relation_count: number;
  rule_count: number;
  created_at: string;
  updated_at: string;
}
interface DocumentRow {
  domain_id: string;
  storage_version: number;
  revision: number;
  model_json: string;
  editor_json: string;
  saved_at: string;
}

const summaryFromRow = (row: DomainRow): DomainSummary => ({
  id: row.id,
  displayName: row.display_name,
  ...(row.description ? { description: row.description } : {}),
  schemaVersion: 1,
  entityCount: row.entity_count,
  relationCount: row.relation_count,
  ruleCount: row.rule_count,
  updatedAt: row.updated_at,
  revision: row.revision,
});

export class Repository {
  constructor(private readonly db: SqliteDatabase, private readonly backupLimit: number) {}

  listDomains(query = '', sort: 'updated' | 'name' | 'entities' = 'updated'): DomainSummary[] {
    const order = sort === 'name' ? 'display_name COLLATE NOCASE ASC' : sort === 'entities' ? 'entity_count DESC, updated_at DESC' : 'updated_at DESC';
    const rows = this.db.prepare(`SELECT * FROM domains WHERE lower(display_name || ' ' || id || ' ' || coalesce(description,'')) LIKE ? ORDER BY ${order}`)
      .all(`%${query.toLowerCase()}%`) as DomainRow[];
    return rows.map(summaryFromRow);
  }

  getSummary(id: string): DomainSummary {
    const row = this.db.prepare('SELECT * FROM domains WHERE id = ?').get(id) as DomainRow | undefined;
    if (!row) throw notFound('Domain');
    return summaryFromRow(row);
  }

  createDomain(input: { id: string; displayName: string; description?: string | undefined }): DomainSummary {
    const document = createEmptyDocument({
      id: input.id,
      displayName: input.displayName,
      ...(input.description ? { description: input.description } : {}),
    });
    this.db.transaction(() => {
      try {
        this.db.prepare(`INSERT INTO domains(id, display_name, description, schema_version, revision, entity_count, relation_count, rule_count, created_at, updated_at)
          VALUES (?, ?, ?, 1, 0, 0, 0, 0, ?, ?)`)
          .run(input.id, input.displayName, input.description ?? null, document.savedAt, document.savedAt);
      } catch (error) {
        if (String(error).includes('UNIQUE')) throw conflict('DOMAIN_ID_EXISTS', 'Domain identifier already exists');
        throw error;
      }
      this.insertDocument(document);
    })();
    return summarizeDocument(document);
  }

  importDomain(input: DomainDocument): DomainSummary {
    const document = DomainDocumentSchema.parse(input) as DomainDocument;
    if (document.revision !== 0) throw new AppError(400, 'INVALID_IMPORT_REVISION', 'Imported documents must start at revision 0');
    this.db.transaction(() => {
      try {
        this.db.prepare(`INSERT INTO domains(id, display_name, description, schema_version, revision, entity_count, relation_count, rule_count, created_at, updated_at)
          VALUES (?, ?, ?, 1, 0, ?, ?, ?, ?, ?)`)
          .run(document.domain.id, document.domain.displayName, document.domain.description ?? null, document.model.entities.length, document.model.relations.length, document.model.constraints.length, document.savedAt, document.savedAt);
      } catch (error) {
        if (String(error).includes('UNIQUE')) throw conflict('DOMAIN_ID_EXISTS', 'Domain identifier already exists');
        throw error;
      }
      this.insertDocument(document);
    })();
    return summarizeDocument(document);
  }

  updateDomain(id: string, input: { displayName: string; description?: string | undefined }): DomainSummary {
    const now = new Date().toISOString();
    const result = this.db.prepare('UPDATE domains SET display_name = ?, description = ?, updated_at = ? WHERE id = ?')
      .run(input.displayName, input.description ?? null, now, id);
    if (!result.changes) throw notFound('Domain');
    return this.getSummary(id);
  }

  duplicateDomain(sourceId: string, input: { id: string; displayName: string }): DomainSummary {
    const source = this.loadDocument(sourceId).document;
    const copy = cloneDocumentForDomain(source, input);
    this.db.transaction(() => {
      try {
        this.db.prepare(`INSERT INTO domains(id, display_name, description, schema_version, revision, entity_count, relation_count, rule_count, created_at, updated_at)
          VALUES (?, ?, ?, 1, 0, ?, ?, ?, ?, ?)`)
          .run(copy.domain.id, copy.domain.displayName, copy.domain.description ?? null, copy.model.entities.length, copy.model.relations.length, copy.model.constraints.length, copy.savedAt, copy.savedAt);
      } catch (error) {
        if (String(error).includes('UNIQUE')) throw conflict('DOMAIN_ID_EXISTS', 'Domain identifier already exists');
        throw error;
      }
      this.insertDocument(copy);
    })();
    return summarizeDocument(copy);
  }

  deleteDomain(id: string): void {
    if (!this.db.prepare('DELETE FROM domains WHERE id = ?').run(id).changes) throw notFound('Domain');
  }

  loadDocument(id: string): { document: DomainDocument; recoveredFromRevision?: number } {
    const domain = this.db.prepare('SELECT * FROM domains WHERE id = ?').get(id) as DomainRow | undefined;
    if (!domain) throw notFound('Domain');
    const row = this.db.prepare('SELECT * FROM domain_documents WHERE domain_id = ?').get(id) as DocumentRow | undefined;
    if (!row) throw new AppError(500, 'DOCUMENT_MISSING', 'Domain document is missing');
    try {
      return { document: this.documentFromRows(domain, row) };
    } catch {
      const backups = this.db.prepare('SELECT revision, document_json FROM domain_document_backups WHERE domain_id = ? ORDER BY revision DESC').all(id) as Array<{ revision: number; document_json: string }>;
      for (const backup of backups) {
        try {
          const parsed = DomainDocumentSchema.safeParse(JSON.parse(backup.document_json));
          if (parsed.success) return { document: parsed.data as DomainDocument, recoveredFromRevision: backup.revision };
        } catch { /* try older backup */ }
      }
      throw new AppError(500, 'DOCUMENT_CORRUPTED', 'No readable document version is available');
    }
  }

  saveDocument(id: string, expectedRevision: number, inputDocument: unknown): { document: DomainDocument; summary: DomainSummary } {
    const parsed = DomainDocumentSchema.parse(inputDocument) as DomainDocument;
    if (parsed.domain.id !== id) throw new AppError(400, 'DOMAIN_MISMATCH', 'Document domain does not match route');
    let saved!: DomainDocument;
    this.db.transaction(() => {
      const current = this.loadDocument(id).document;
      if (current.revision !== expectedRevision) throw conflict('REVISION_CONFLICT', 'The document was updated by another session', { currentRevision: current.revision });
      this.db.prepare('INSERT OR REPLACE INTO domain_document_backups(domain_id, revision, document_json, saved_at) VALUES (?, ?, ?, ?)')
        .run(id, current.revision, JSON.stringify(current), current.savedAt);
      saved = structuredClone(parsed);
      saved.revision = current.revision + 1;
      saved.savedAt = new Date().toISOString();
      this.db.prepare('UPDATE domain_documents SET storage_version = ?, revision = ?, model_json = ?, editor_json = ?, saved_at = ? WHERE domain_id = ?')
        .run(saved.storageVersion, saved.revision, JSON.stringify(saved.model), JSON.stringify(saved.editor), saved.savedAt, id);
      this.db.prepare(`UPDATE domains SET display_name = ?, description = ?, revision = ?, entity_count = ?, relation_count = ?, rule_count = ?, updated_at = ? WHERE id = ?`)
        .run(saved.domain.displayName, saved.domain.description ?? null, saved.revision, saved.model.entities.length, saved.model.relations.length, saved.model.constraints.length, saved.savedAt, id);
      this.db.prepare(`DELETE FROM domain_document_backups WHERE domain_id = ? AND revision NOT IN (
        SELECT revision FROM domain_document_backups WHERE domain_id = ? ORDER BY revision DESC LIMIT ?
      )`).run(id, id, this.backupLimit);
    })();
    return { document: saved, summary: summarizeDocument(saved) };
  }

  private insertDocument(document: DomainDocument): void {
    this.db.prepare('INSERT INTO domain_documents(domain_id, storage_version, revision, model_json, editor_json, saved_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(document.domain.id, document.storageVersion, document.revision, JSON.stringify(document.model), JSON.stringify(document.editor), document.savedAt);
  }

  private documentFromRows(domain: DomainRow, row: DocumentRow): DomainDocument {
    return DomainDocumentSchema.parse({
      storageVersion: row.storage_version,
      schemaVersion: domain.schema_version,
      revision: row.revision,
      domain: { id: domain.id, displayName: domain.display_name, ...(domain.description ? { description: domain.description } : {}) },
      model: JSON.parse(row.model_json),
      editor: JSON.parse(row.editor_json),
      savedAt: row.saved_at,
    }) as DomainDocument;
  }
}
