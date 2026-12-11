import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.goto('/tests/browser/scene-snapshot.html');
});

test('exports and restores a scene snapshot through the browser UI', async ({ page }) => {
  const exportedText = await page.locator('textarea[readonly]').inputValue();
  const exported = JSON.parse(exportedText);

  expect(exported.version).toBe(1);
  expect(exported.simTime).toBe(987.625);
  expect(exported.camera).toEqual({
    position: [3.25, 2.5, 7.75],
    target: [-1.5, 1.25, -4],
    fov: 47,
  });
  expect(exported.config.seed).toBe(73129);

  await page.locator('textarea:not([readonly])').fill(exportedText);
  await page.getByRole('button', { name: 'Restore Scene' }).click();

  const restored = await page.evaluate(() => ({
    config: window.__restoredConfig,
    calls: window.__restoreCalls,
  }));

  expect(restored.config).toEqual(exported.config);
  expect(restored.calls.map((call) => call.method)).toEqual([
    'updateConfig',
    'setConfig',
    'setSimTime',
    'applyCameraSnapshot',
  ]);
  expect(restored.calls[2].args).toEqual([987.625]);
  expect(restored.calls[3].args).toEqual([
    [3.25, 2.5, 7.75],
    [-1.5, 1.25, -4],
    47,
    'orbit',
  ]);
  await expect(page.getByRole('heading', { name: 'Scene Configuration Snapshot' })).toHaveCount(0);
});

test('rejects malformed JSON without invoking the restore path', async ({ page }) => {
  await page.locator('textarea:not([readonly])').fill('{not valid json');
  await page.getByRole('button', { name: 'Restore Scene' }).click();

  await expect(page.getByText('Could not parse JSON. Paste a valid exported ATMOSPHERIC scene.')).toBeVisible();
  expect(await page.evaluate(() => window.__restoreCalls)).toEqual([]);
  expect(await page.evaluate(() => window.__restoredConfig)).toBeNull();
});

test('rejects invalid snapshot fields before mutating application state', async ({ page }) => {
  const exportedText = await page.locator('textarea[readonly]').inputValue();
  const invalid = JSON.parse(exportedText);
  invalid.camera.fov = 0;

  await page.locator('textarea:not([readonly])').fill(JSON.stringify(invalid));
  await page.getByRole('button', { name: 'Restore Scene' }).click();

  await expect(page.locator('textarea:not([readonly])').locator('..').getByText(/camera/i)).toBeVisible();
  expect(await page.evaluate(() => window.__restoreCalls)).toEqual([]);
  expect(await page.evaluate(() => window.__restoredConfig)).toBeNull();
});
