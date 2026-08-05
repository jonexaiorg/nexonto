import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Controls, Handle, MarkerType, Position, ReactFlow, ReactFlowProvider, useNodesState, useReactFlow, type Connection, type Edge, type Node, type NodeProps } from '@xyflow/react';
import { KeyRound } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { newId, type AttributeType, type DomainCommand, type DomainDocument, type EntityType } from '@nexonto/domain';
import type { Selection } from '../store/editorStore';

interface EntityNodeData extends Record<string, unknown> { entity: EntityType }
type EntityNodeType = Node<EntityNodeData, 'entity'>;

function EntityNode({ data, selected }: NodeProps<EntityNodeType>): ReactNode {
  return <div className={`entity-node ${selected ? 'entity-node-selected' : ''}`}>
    <Handle type="target" position={Position.Left} />
    <div className="entity-node-header"><strong>{data.entity.displayName || data.entity.name}</strong><code>{data.entity.name}</code></div>
    <div className="entity-node-attributes">{data.entity.attributes.length ? data.entity.attributes.slice(0, 6).map((attribute) => <div key={attribute.id}><span>{attribute.primaryKey ? <KeyRound size={11} /> : null}{attribute.name}</span><small>{attribute.type}</small></div>) : <span className="node-empty">—</span>}{data.entity.attributes.length > 6 ? <small>+{data.entity.attributes.length - 6}</small> : null}</div>
    <Handle type="source" position={Position.Right} />
  </div>;
}
const nodeTypes = { entity: EntityNode };

interface CanvasProps {
  document: DomainDocument;
  selection: Selection;
  execute: (command: DomainCommand, selection?: Selection) => void;
  select: (selection: Selection) => void;
  addEntity: (position?: { x: number; y: number }) => void;
  addAttribute: (entityId: string, type: AttributeType) => void;
  focusId?: string | undefined;
}

function CanvasInner({ document, selection, execute, select, addEntity, addAttribute, focusId }: CanvasProps): ReactNode {
  const { t } = useTranslation();
  const flow = useReactFlow<EntityNodeType, Edge>();
  const [pendingRelationSource, setPendingRelationSource] = useState<string>();
  useEffect(() => {
    if (!pendingRelationSource) return;
    const cancel = (event: KeyboardEvent) => { if (event.key === 'Escape') setPendingRelationSource(undefined); };
    window.addEventListener('keydown', cancel);
    return () => window.removeEventListener('keydown', cancel);
  }, [pendingRelationSource]);
  const modelNodes = useMemo<EntityNodeType[]>(() => document.model.entities.map((entity, index) => ({ id: entity.id, type: 'entity', position: document.editor.nodePositions[entity.id] ?? { x: 80 + (index % 4) * 260, y: 80 + Math.floor(index / 4) * 200 }, data: { entity }, selected: selection?.kind === 'entity' && selection.id === entity.id })), [document.model.entities, document.editor.nodePositions, selection]);
  const [nodes, setNodes, onNodesChange] = useNodesState<EntityNodeType>(modelNodes);
  useEffect(() => setNodes(modelNodes), [modelNodes, setNodes]);
  const edges = useMemo<Edge[]>(() => document.model.relations.map((relation) => ({ id: relation.id, source: relation.sourceEntityId, target: relation.targetEntityId, label: relation.name, markerEnd: { type: MarkerType.ArrowClosed }, type: 'smoothstep', selected: selection?.kind === 'relation' && selection.id === relation.id, style: { strokeWidth: 2 }, interactionWidth: 24 })), [document.model.relations, selection]);
  useEffect(() => {
    if (!focusId) return;
    const node = nodes.find((item) => item.id === focusId);
    if (node) void flow.fitView({ nodes: [node], duration: 350, maxZoom: 1.35 });
  }, [flow, focusId, nodes]);
  const createRelation = (source: string, target: string) => {
    let number = document.model.relations.length + 1; let name = `RELATION_${number}`;
    while (document.model.relations.some((item) => item.name.toLowerCase() === name.toLowerCase())) { number += 1; name = `RELATION_${number}`; }
    const id = newId(); execute({ type: 'relation.add', relation: { id, name, sourceEntityId: source, targetEntityId: target } }, { kind: 'relation', id });
  };
  const connect = (connection: Connection) => {
    if (!connection.source || !connection.target) return;
    createRelation(connection.source, connection.target);
  };
  const drop = (event: React.DragEvent) => {
    event.preventDefault(); const payload = event.dataTransfer.getData('application/nexonto'); if (!payload) return;
    const position = flow.screenToFlowPosition({ x: event.clientX, y: event.clientY });
    const nodeElement = (event.target as HTMLElement).closest<HTMLElement>('.react-flow__node');
    const entityId = nodeElement?.dataset.id ?? (selection?.kind === 'entity' ? selection.id : undefined);
    if (payload === 'entity') { addEntity(position); return; }
    if (payload === 'relation') { if (entityId) { setPendingRelationSource(entityId); select({ kind: 'entity', id: entityId }); } return; }
    if (payload.startsWith('attribute:')) { if (entityId) addAttribute(entityId, payload.slice('attribute:'.length) as AttributeType); return; }
    if (payload.startsWith('rule:')) {
      const ruleType = payload.slice('rule:'.length) as 'required_attribute' | 'unique_attribute' | 'value_range' | 'relation_cardinality';
      if (ruleType === 'relation_cardinality') {
        const relationId = selection?.kind === 'relation' ? selection.id : document.model.relations[0]?.id; if (!relationId) return;
        const existing = document.model.constraints.find((item) => item.type === ruleType && item.relationId === relationId); if (existing) { select({ kind: 'constraint', id: existing.id }); return; }
        const id = newId(); execute({ type: 'constraint.add', constraint: { id, type: ruleType, relationId, min: 0, max: 1, severity: 'error' } }, { kind: 'constraint', id }); return;
      }
      const entity = document.model.entities.find((item) => item.id === entityId); if (!entity) return;
      const attribute = ruleType === 'value_range' ? entity.attributes.find((item) => ['number', 'integer', 'date', 'datetime'].includes(item.type)) : entity.attributes[0]; if (!attribute) return;
      const existing = document.model.constraints.find((item) => item.type === ruleType && item.attributeId === attribute.id); if (existing) { select({ kind: 'constraint', id: existing.id }); return; }
      const id = newId();
      if (ruleType === 'value_range') execute({ type: 'constraint.add', constraint: { id, type: ruleType, entityId: entity.id, attributeId: attribute.id, min: 0, severity: 'error' } }, { kind: 'constraint', id });
      else execute({ type: 'constraint.add', constraint: { id, type: ruleType, entityId: entity.id, attributeId: attribute.id, severity: 'error' } }, { kind: 'constraint', id });
    }
  };
  return <div className="canvas-wrap"><ReactFlow<EntityNodeType, Edge>
    nodes={nodes} edges={edges} nodeTypes={nodeTypes} minZoom={0.3} maxZoom={2} fitView={document.model.entities.length > 0 && document.editor.viewport.zoom === 1 && document.editor.viewport.x === 0 && document.editor.viewport.y === 0}
    defaultViewport={document.editor.viewport} onNodesChange={onNodesChange} onNodeClick={(_event, node) => { if (pendingRelationSource) { createRelation(pendingRelationSource, node.id); setPendingRelationSource(undefined); } else select({ kind: 'entity', id: node.id }); }} onEdgeClick={(_event, edge) => select({ kind: 'relation', id: edge.id })} onPaneClick={() => { setPendingRelationSource(undefined); select(null); }}
    onNodeDragStop={(_event, node) => execute({ type: 'node.move', entityId: node.id, position: node.position })} onConnect={connect}
    onMoveEnd={(event, viewport) => { if (event && (viewport.x !== document.editor.viewport.x || viewport.y !== document.editor.viewport.y || viewport.zoom !== document.editor.viewport.zoom)) execute({ type: 'viewport.set', viewport }); }}
    onDragOver={(event) => { event.preventDefault(); event.dataTransfer.dropEffect = 'copy'; }} onDrop={drop}
    proOptions={{ hideAttribution: true }} deleteKeyCode={null}>
    <Controls showInteractive={false} />
  </ReactFlow>{!document.model.entities.length ? <div className="canvas-empty">{t('editor.emptyCanvas')}</div> : null}{pendingRelationSource ? <div className="relation-mode-hint">{t('relation.pickTarget')}</div> : null}<div className="canvas-hint">{t('editor.zoomHint')}</div></div>;
}

export function ModelCanvas(props: CanvasProps): ReactNode { return <ReactFlowProvider><CanvasInner {...props} /></ReactFlowProvider>; }
