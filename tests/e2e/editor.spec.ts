import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';

test('the editor creates a level, tests it with the bot, plays it and exports it', async ({ page, context }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('./editor/');
  await expect(page.getByText('✓ Niveau valide')).toBeVisible();

  // A new level, plus a second crystal in the middle of its straight.
  await page.getByRole('button', { name: 'Nouveau' }).click();
  await page.getByRole('button', { name: 'Cristal' }).click();
  const grid = page.getByTestId('grid');
  const box = await grid.boundingBox();
  if (!box) throw new Error('grid not visible');
  await grid.click({ position: { x: box.width / 2, y: box.height / 2 } });
  await page.keyboard.press('Escape');
  await expect(page.getByText('3 pièces · 2 cristaux')).toBeVisible();

  // A speed pad on the straight, set from the inspector.
  await page.getByRole('button', { name: 'Pad de vitesse' }).click();
  await grid.click({ position: { x: box.width / 2, y: box.height / 2 + 30 } });
  await expect(page.getByRole('heading', { name: 'Pad de vitesse' })).toBeVisible();
  await page.getByLabel('Vitesse').fill('12');
  await page.getByLabel('Vitesse').press('Tab');
  await page.keyboard.press('Escape');
  await expect(page.getByText('1 bonus et malus')).toBeVisible();
  await expect(page.getByText('✓ Niveau valide')).toBeVisible();

  await page.getByRole('button', { name: 'Tester avec le bot' }).click();
  await expect(page.getByRole('status')).toContainText('Bot : terminé', { timeout: 30_000 });

  const [game] = await Promise.all([
    context.waitForEvent('page'),
    page.getByRole('button', { name: 'Jouer ▶' }).click(),
  ]);
  await expect(game.locator('#cr')).toHaveText('0/2');
  await expect(game.locator('#err')).toBeHidden();

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Exporter' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('nouveau.json');
  const exported = JSON.parse(await readFile(await download.path(), 'utf8'));
  expect(exported.entities.filter((e: { type: string }) => e.type === 'crystal')).toHaveLength(2);
  expect(exported.modifiers).toMatchObject([{ type: 'speedPad', speed: 12 }]);
  expect(errors).toEqual([]);
});

test('the editor generates a level and calibrates its par time with the bot', async ({ page }) => {
  await page.goto('./editor/');
  await page.getByRole('button', { name: 'Générer un niveau…' }).click();
  const panel = page.getByRole('group', { name: 'Générer un niveau' });
  await panel.getByLabel('Monde').selectOption('2');
  await panel.getByRole('spinbutton', { name: 'Graine' }).fill('42');
  await panel.getByRole('spinbutton', { name: 'Graine' }).press('Tab');
  await panel.getByLabel('Style').selectOption({ label: 'Lacets' });
  await panel.getByRole('button', { name: 'Réglages fins' }).click();
  const fine = page.getByRole('group', { name: 'Réglages fins' });
  await expect(fine.getByRole('slider')).toHaveCount(13);
  await fine.getByRole('slider', { name: /Embranchements/ }).fill('2');
  await expect(fine.getByRole('button', { name: 'Revenir aux valeurs de la difficulté' })).toBeEnabled();
  await panel.getByRole('button', { name: 'Générer', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('gen-w2-42 (Lacets)', { timeout: 30_000 });
  await expect(page.getByRole('status')).toContainText('temps de référence');
  await expect(page.getByLabel('Identifiant')).toHaveValue('gen-w2-42');
  await expect(page.getByText('✓ Niveau valide')).toBeVisible();
});
