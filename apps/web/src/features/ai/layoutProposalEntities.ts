import dagre from 'dagre';
import type { DomainDocument, ProposalApplyPlan } from '@nexonto/domain';

const nodeSize = (attributeCount: number) => ({ width: 220, height: 120 + Math.min(attributeCount, 6) * 22 });
export function layoutProposalEntities(document: DomainDocument, plan: ProposalApplyPlan): Record<string, { x: number; y: number }> {
  if (!plan.entities.length) return {};
  const graph = new dagre.graphlib.Graph(); graph.setDefaultEdgeLabel(() => ({})); graph.setGraph({ rankdir: 'LR', nodesep: 60, ranksep: 90 });
  const newIds = new Set(plan.entities.map((entity) => entity.id));
  for (const entity of plan.entities) graph.setNode(entity.id, nodeSize(entity.attributes.length));
  for (const relation of plan.relations) if (newIds.has(relation.sourceEntityId) && newIds.has(relation.targetEntityId)) graph.setEdge(relation.sourceEntityId, relation.targetEntityId);
  dagre.layout(graph);
  let maxExistingX = -140;
  for (const entity of document.model.entities) { const position = document.editor.nodePositions[entity.id]; if (position) maxExistingX = Math.max(maxExistingX, position.x + nodeSize(entity.attributes.length).width); }
  const raw = plan.entities.map((entity) => { const node = graph.node(entity.id) as { x: number; y: number; width: number; height: number }; return { id: entity.id, x: node.x - node.width / 2, y: node.y - node.height / 2 }; });
  const minX = Math.min(...raw.map((item) => item.x)); const minY = Math.min(...raw.map((item) => item.y)); const originX = document.model.entities.length ? maxExistingX + 80 : 80;
  return Object.fromEntries(raw.map((item) => [item.id, { x: item.x - minX + originX, y: item.y - minY + 80 }]));
}
