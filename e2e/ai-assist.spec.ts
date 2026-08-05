import { expect, test } from '@playwright/test';

test('generates, reviews, applies, undoes, redoes, and saves a proposal', async ({ page }) => {
  await page.goto('/domains/ai-e2e/model');
  await expect(page.getByRole('button', { name: 'AI Assist' })).toBeVisible();
  await page.getByRole('button', { name: 'AI Assist' }).click();
  await expect(page.getByRole('heading', { name: 'AI-assisted modeling' })).toBeVisible();
  await expect(page.getByText('People, companies, and employment relationships.')).toBeVisible();
  await page.locator('input[type="file"]').setInputFiles({ name: 'reference.txt', mimeType: 'text/plain', buffer: Buffer.from('Person works for a company.', 'utf8') });
  await expect(page.getByText(/reference\.txt/)).toBeVisible();
  await page.getByRole('button', { name: 'Generate suggestions' }).click();
  await expect(page.getByRole('heading', { name: 'Review AI suggestions' })).toBeVisible();
  const entitiesTab = page.getByRole('tab', { name: /^Entities/ });
  const relationsTab = page.getByRole('tab', { name: /^Relations/ });
  const rulesTab = page.getByRole('tab', { name: /^Rules/ });
  await expect(entitiesTab).toHaveAttribute('aria-selected', 'true');
  await relationsTab.click();
  await expect(relationsTab).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('WORKS_FOR', { exact: true }).first()).toBeVisible();
  await rulesTab.click();
  await expect(rulesTab).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('Relation cardinality', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Apply selected' }).click();
  await expect(page.getByText(/Added 2 entities, 3 attributes, 1 relations, and 2 rules/)).toBeVisible();
  await expect(page.getByText('Unsaved changes')).toBeVisible();
  const undo = page.getByRole('button', { name: 'Undo' }); const redo = page.getByRole('button', { name: 'Redo' });
  await expect(undo).toBeEnabled(); await undo.click();
  await expect(redo).toBeEnabled();
  await redo.click();
  await expect(page.getByText('Person', { exact: true }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText(/Saved revision 1/)).toBeVisible();
});

test('rejects invalid TXT before starting a model request', async ({ page }) => {
  await page.goto('/domains/ai-e2e/model');
  await page.getByRole('button', { name: 'AI Assist' }).click();
  await page.locator('input[type="file"]').setInputFiles({ name: 'reference.pdf', mimeType: 'application/pdf', buffer: Buffer.from('not a text upload') });
  await expect(page.getByText('Choose a file with a .txt extension.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Generate suggestions' })).toBeEnabled();
});
