import { describe, expect, it } from 'vitest';
import enUS from './en-US.json';
import zhCN from './zh-CN.json';

function keys(value: unknown, prefix = ''): string[] {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return [prefix];
  return Object.entries(value).flatMap(([key, child]) => keys(child, prefix ? `${prefix}.${key}` : key));
}

describe('locale resources', () => {
  it('keeps en-US and zh-CN translation key sets identical', () => {
    expect(keys(zhCN).sort()).toEqual(keys(enUS).sort());
  });
});
