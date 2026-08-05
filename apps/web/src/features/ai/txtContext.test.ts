import { describe, expect, it } from 'vitest';
import { readTxtContext, toTxtContextInput, TxtContextError } from './txtContext.js';

const file = (bytes: Uint8Array, name = 'context.txt') => new File([bytes.slice().buffer as ArrayBuffer], name, { type: 'text/plain' });
describe('TXT reference context', () => {
  it('decodes valid UTF-8 and serializes only a ready file', async () => {
    const ready = await readTxtContext(file(new TextEncoder().encode('客户与账户')), 1024);
    expect(ready).toMatchObject({ status: 'ready', fileName: 'context.txt', characterCount: 5 });
    expect(toTxtContextInput(ready)).toEqual({ source: 'txt', fileName: 'context.txt', content: '客户与账户' });
    expect(toTxtContextInput({ status: 'none' })).toBeUndefined();
  });
  it('rejects extension, blank, invalid UTF-8, and byte overflow', async () => {
    await expect(readTxtContext(file(new Uint8Array([65]), 'context.pdf'), 10)).rejects.toMatchObject({ code: 'AI_FILE_TYPE' } satisfies Partial<TxtContextError>);
    await expect(readTxtContext(file(new TextEncoder().encode('   ')), 10)).rejects.toMatchObject({ code: 'AI_FILE_EMPTY' } satisfies Partial<TxtContextError>);
    await expect(readTxtContext(file(new Uint8Array([0xc3, 0x28])), 10)).rejects.toMatchObject({ code: 'AI_FILE_ENCODING' } satisfies Partial<TxtContextError>);
    await expect(readTxtContext(file(new TextEncoder().encode('12345')), 4)).rejects.toMatchObject({ code: 'AI_FILE_TOO_LARGE' } satisfies Partial<TxtContextError>);
  });
});
