import { Route } from '#lib/route.ts';
import { factory } from '#test/common/factories.ts';
import { expect, test } from '#test/medium/fixtures.ts';

test('arrow keys move between the assets of a duplicate group', async ({ page, data, app }) => {
  const [first, second] = [factory.asset(), factory.asset()];
  data.addDuplicates([first, second]);
  await page.goto(Route.duplicatesUtility());

  await app.duplicates.viewButton.first().click();
  await expect(app.viewer.root).toBeVisible();
  const viewedAssetId = () => new URL(page.url()).pathname.split('/').at(-1);
  const initial = viewedAssetId();
  expect([first.id, second.id]).toContain(initial);

  await page.keyboard.press('ArrowRight');
  await expect.poll(viewedAssetId).not.toBe(initial);
  await page.keyboard.press('ArrowLeft');
  await expect.poll(viewedAssetId).toBe(initial);
});

test('viewing a picture from the detail dialog returns to the list with its ticked cards', async ({
  page,
  data,
  app,
}) => {
  data.addDuplicates([factory.asset(), factory.asset()]);
  data.addDuplicates([factory.asset(), factory.asset()]);
  await page.goto(Route.duplicatesUtility({ view: 'list' }));
  const cards = page.getByTestId('duplicate-group');
  await cards.nth(0).getByRole('checkbox').click();

  await cards.nth(1).getByRole('button', { name: 'view', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'view', exact: true }).first().click();
  await expect(app.viewer.root).toBeVisible();
  await expect(dialog).not.toBeVisible();
  await page.keyboard.press('Escape');

  await expect(app.viewer.root).not.toBeVisible();
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: /^close$/i }).click();

  await expect(dialog).not.toBeVisible();
  await expect(cards.nth(0).getByRole('checkbox')).toBeChecked();
  await expect(cards.nth(1).getByRole('checkbox')).not.toBeChecked();
});
