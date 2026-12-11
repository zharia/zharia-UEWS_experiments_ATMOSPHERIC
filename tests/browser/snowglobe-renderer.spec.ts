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

  await testInfo.attach('snowglobe-renderer-frame', {
    body: await page.screenshot(),
    contentType: 'image/png',
  });
});
