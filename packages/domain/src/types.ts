export type Id = string;
export type AttributeType = 'string' | 'number' | 'integer' | 'boolean' | 'date' | 'datetime' | 'enum';
export type Severity = 'error' | 'warning';

export interface Attribute {
  id: Id;
  name: string;
  type: AttributeType;
  required: boolean;
  primaryKey: boolean;
  description?: string;
  enumValues?: string[];
}

export interface EntityType {
  id: Id;
  name: string;
  displayName?: string;
  aliases: string[];
  description?: string;
  attributes: Attribute[];
}

export interface RelationType {
  id: Id;
  name: string;
  sourceEntityId: Id;
  targetEntityId: Id;
  description?: string;
}

interface ConstraintBase {
  id: Id;
  severity: Severity;
}

export interface RequiredAttributeConstraint extends ConstraintBase {
  type: 'required_attribute';
  entityId: Id;
  attributeId: Id;
}

export interface UniqueAttributeConstraint extends ConstraintBase {
  type: 'unique_attribute';
  entityId: Id;
  attributeId: Id;
}

export interface ValueRangeConstraint extends ConstraintBase {
  type: 'value_range';
  entityId: Id;
  attributeId: Id;
  min?: number | string;
  max?: number | string;
}

export interface RelationCardinalityConstraint extends ConstraintBase {
  type: 'relation_cardinality';
  relationId: Id;
  min: number;
  max: number | 'unbounded';
}

export type Constraint =
  | RequiredAttributeConstraint
  | UniqueAttributeConstraint
  | ValueRangeConstraint
  | RelationCardinalityConstraint;

export interface OntologyModel {
  entities: EntityType[];
  relations: RelationType[];
  constraints: Constraint[];
  disambiguation: {
    caseInsensitive: boolean;
    aliasMerge: boolean;
  };
}

export interface EditorMetadata {
  nodePositions: Record<Id, { x: number; y: number }>;
  viewport: { x: number; y: number; zoom: number };
}

export interface DomainDocument {
  storageVersion: 1;
  schemaVersion: 1;
  revision: number;
  domain: {
    id: string;
    displayName: string;
    description?: string;
  };
  model: OntologyModel;
  editor: EditorMetadata;
  savedAt: string;
}

export interface DomainSummary {
  id: string;
  displayName: string;
  description?: string;
  schemaVersion: 1;
  entityCount: number;
  relationCount: number;
  ruleCount: number;
  updatedAt: string;
  revision: number;
}

export type ExportIssueLevel = 'mustFix' | 'confirm';
export type ExportTargetKind = 'domain' | 'entity' | 'attribute' | 'relation' | 'constraint';

export interface ExportIssue {
  code: string;
  level: ExportIssueLevel;
  target?: {
    kind: ExportTargetKind;
    id: string;
    field?: string;
  };
  params?: Record<string, string | number>;
}

export interface ExportAttribute {
  name: string;
  type: AttributeType;
  required: boolean;
  primary_key?: true;
  description?: string;
  enum_values?: string[];
}

export interface ExportEntityType {
  name: string;
  aliases: string[];
  description?: string;
  attributes: ExportAttribute[];
}

export interface ExportRelationType {
  name: string;
  source: string;
  target: string;
  description?: string;
}

export type ExportConstraint =
  | { type: 'required_attribute' | 'unique_attribute'; entity: string; attribute: string; severity: Severity }
  | { type: 'value_range'; entity: string; attribute: string; min?: number | string; max?: number | string; severity: Severity }
  | { type: 'relation_cardinality'; relation: string; min: number; max: number | 'unbounded'; severity: Severity };

export interface ExportSchemaV1 {
  version: 1;
  domain: string;
  entity_types: ExportEntityType[];
  relation_types: ExportRelationType[];
  constraints: ExportConstraint[];
  disambiguation: {
    case_insensitive: boolean;
    alias_merge: boolean;
  };
}
