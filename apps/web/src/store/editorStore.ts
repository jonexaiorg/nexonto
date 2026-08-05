import { applyPatches, enablePatches, produceWithPatches, type Patch } from 'immer';
import { create } from 'zustand';
import { applyCommand, type DomainCommand, type DomainDocument } from '@nexonto/domain';

enablePatches();
export type Selection = { kind: 'entity' | 'relation' | 'constraint'; id: string } | null;
interface HistoryEntry { redo: Patch[]; undo: Patch[] }
interface EditorState {
  savedDocument: DomainDocument | undefined;
  workingDocument: DomainDocument | undefined;
  selection: Selection;
  past: HistoryEntry[];
  future: HistoryEntry[];
  dirty: boolean;
  initialize: (document: DomainDocument) => void;
  execute: (command: DomainCommand, selection?: Selection) => void;
  undo: () => void;
  redo: () => void;
  select: (selection: Selection) => void;
  markSaved: (revision: number, savedAt: string) => void;
  reset: () => void;
}

export const useEditorStore = create<EditorState>((set, get) => ({
  savedDocument: undefined, workingDocument: undefined, selection: null, past: [], future: [], dirty: false,
  initialize: (document) => set({ savedDocument: structuredClone(document), workingDocument: structuredClone(document), selection: null, past: [], future: [], dirty: false }),
  execute: (command, selection) => {
    const current = get().workingDocument; if (!current) return;
    const [next, redo, undo] = produceWithPatches(current, () => applyCommand(current, command));
    if (!redo.length) { if (selection !== undefined) set({ selection }); return; }
    set((state) => ({ workingDocument: next, selection: selection === undefined ? state.selection : selection, past: [...state.past, { redo, undo }].slice(-50), future: [], dirty: true }));
  },
  undo: () => {
    const state = get(); const entry = state.past.at(-1); if (!entry || !state.workingDocument) return;
    set({ workingDocument: applyPatches(state.workingDocument, entry.undo), past: state.past.slice(0, -1), future: [entry, ...state.future].slice(0, 50), dirty: true, selection: null });
  },
  redo: () => {
    const state = get(); const entry = state.future[0]; if (!entry || !state.workingDocument) return;
    set({ workingDocument: applyPatches(state.workingDocument, entry.redo), past: [...state.past, entry].slice(-50), future: state.future.slice(1), dirty: true, selection: null });
  },
  select: (selection) => set({ selection }),
  markSaved: (revision, savedAt) => {
    const current = get().workingDocument; if (!current) return;
    const document = structuredClone(current); document.revision = revision; document.savedAt = savedAt;
    set({ workingDocument: document, savedDocument: structuredClone(document), dirty: false });
  },
  reset: () => set({ savedDocument: undefined, workingDocument: undefined, selection: null, past: [], future: [], dirty: false }),
}));
