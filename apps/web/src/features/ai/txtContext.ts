import type { TxtContextInput } from '@nexonto/contracts';

export type TxtContextErrorCode = 'AI_FILE_TYPE' | 'AI_FILE_EMPTY' | 'AI_FILE_TOO_LARGE' | 'AI_FILE_ENCODING' | 'AI_FILE_READ';
export class TxtContextError extends Error {
  constructor(public readonly code: TxtContextErrorCode) { super(code); this.name = 'TxtContextError'; }
}
export type TxtFileState =
  | { status: 'none' }
  | { status: 'reading'; fileName: string }
  | { status: 'error'; code: TxtContextErrorCode; fileName?: string }
  | { status: 'ready'; fileName: string; sizeBytes: number; characterCount: number; content: string };

export async function readTxtContext(file: File, maxBytes: number): Promise<Extract<TxtFileState, { status: 'ready' }>> {
  if (!file.name.toLocaleLowerCase('en-US').endsWith('.txt') || /[\\/\u0000-\u001f]/.test(file.name)) throw new TxtContextError('AI_FILE_TYPE');
  if (file.size <= 0) throw new TxtContextError('AI_FILE_EMPTY');
  if (file.size > maxBytes) throw new TxtContextError('AI_FILE_TOO_LARGE');
  let bytes: ArrayBuffer;
  try { bytes = await file.arrayBuffer(); } catch { throw new TxtContextError('AI_FILE_READ'); }
  let content: string;
  try { content = new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { throw new TxtContextError('AI_FILE_ENCODING'); }
  if (!content.trim()) throw new TxtContextError('AI_FILE_EMPTY');
  const sizeBytes = new TextEncoder().encode(content).byteLength;
  if (sizeBytes > maxBytes) throw new TxtContextError('AI_FILE_TOO_LARGE');
  return { status: 'ready', fileName: file.name, sizeBytes, characterCount: [...content].length, content };
}

export const toTxtContextInput = (state: TxtFileState): TxtContextInput | undefined => state.status === 'ready' ? { source: 'txt', fileName: state.fileName, content: state.content } : undefined;
