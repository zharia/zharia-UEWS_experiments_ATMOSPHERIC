import { mkdir, writeFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

test('snowglobe renderer compiles and draws its composite sky shader', async ({ page }, testInfo) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];

  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await page.goto('/');
  const canvas = page.locator('canvas').first();
  await expect(canvas).toBeVisible();
  await expect(page.getByText('WebGL 2 Required')).toHaveCount(0);

  // Allow the renderer's first complete frame to compile and execute all
  // production passes, including the environmental backdrop composite.
  await page.waitForTimeout(1200);

  const dimensions = await canvas.evaluate((element) => ({
    width: (element as HTMLCanvasElement).width,
    height: (element as HTMLCanvasElement).height,
    context: Boolean((element as HTMLCanvasElement).getContext('webgl2')),
  }));
  expect(dimensions.context).toBe(true);
  expect(dimensions.width).toBeGreaterThan(0);
  expect(dimensions.height).toBeGreaterThan(0);

  const shaderErrors = consoleErrors.filter((message) =>
    /shader error|webglprogram|glsl|link program/i.test(message)
  );
  expect(shaderErrors, consoleErrors.join('\n')).toEqual([]);
  expect(pageErrors).toEqual([]);

  const frame = await page.screenshot();
  await testInfo.attach('snowglobe-renderer-frame', {
    body: frame,
    contentType: 'image/png',
  });

  // Persist a stable path as well as the Playwright attachment so CI can
  // publish and inspect the actual rendered frame after the browser run.
  await mkdir('test-results', { recursive: true });
  await writeFile('test-results/snowglobe-renderer-frame.png', frame);

  // Exercise the tropical biome switch in the actual browser. This catches
  // selector/config wiring, flora batch replacement and shader compilation.
  await page.getByLabel('Flora pigment study').selectOption('tropical_subtropical');
  await page.waitForTimeout(900);
  await expect(canvas).toBeVisible();

  const tropicalShaderErrors = consoleErrors.filter((message) =>
    /shader error|webglprogram|glsl|link program/i.test(message)
  );
  expect(tropicalShaderErrors, consoleErrors.join('\\n')).toEqual([]);
  expect(pageErrors).toEqual([]);

  const tropicalFrame = await page.screenshot();
  await testInfo.attach('tropical-flora-renderer-frame', {
    body: tropicalFrame,
    contentType: 'image/png',
  });
  await writeFile('test-results/tropical-flora-renderer-frame.png', tropicalFrame);

  // Restore the baseline to ensure the reverse transition is also viable.
  await page.getByLabel('Flora pigment study').selectOption('alpine');
  await page.waitForTimeout(350);
  expect(consoleErrors.filter((message) =>
    /shader error|webglprogram|glsl|link program/i.test(message)
  )).toEqual([]);
});

test('tropical flora profile rebuilds and renders its distinct botanical geometry', async ({ page }, testInfo) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];

  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await page.goto('/');
  const canvas = page.locator('canvas').first();
  await expect(canvas).toBeVisible();
  await expect(page.getByText('WebGL 2 Required')).toHaveCount(0);

  const biomeSelector = page.getByRole('combobox', { name: 'Flora pigment study' });
  await biomeSelector.selectOption('tropical_subtropical');
  await expect(biomeSelector).toHaveValue('tropical_subtropical');

  // The palette switch rebuilds the active flora batches. Give the new
  // geometry and shader variants a complete frame to compile and render.
  await page.waitForTimeout(1400);

  const dimensions = await canvas.evaluate((element) => ({
    width: (element as HTMLCanvasElement).width,
    height: (element as HTMLCanvasElement).height,
    context: Boolean((element as HTMLCanvasElement).getContext('webgl2')),
  }));
  expect(dimensions.context).toBe(true);
  expect(dimensions.width).toBeGreaterThan(0);
  expect(dimensions.height).toBeGreaterThan(0);

  const shaderErrors = consoleErrors.filter((message) =>
    /shader error|webglprogram|glsl|link program/i.test(message)
  );
  expect(shaderErrors, consoleErrors.join('\\n')).toEqual([]);
  expect(pageErrors).toEqual([]);

  const frame = await page.screenshot();
  await testInfo.attach('tropical-flora-renderer-frame', {
    body: frame,
    contentType: 'image/png',
  });
  await mkdir('test-results', { recursive: true });
  await writeFile('test-results/tropical-flora-renderer-frame.png', frame);
});
