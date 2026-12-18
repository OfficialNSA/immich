import { Route } from '#lib/route.ts';
import { factory } from '#test/common/factories.ts';
import { expect, test } from '#test/medium/fixtures.ts';

test.describe('folders', () => {
  test('trashing the only asset in a folder closes the viewer on the folder', async ({ page, data, api, app }) => {
    const asset = factory.asset({ originalPath: '/library/trip/beach.jpg', originalFileName: 'beach.jpg' });
    data.addAssets(asset);
    const folderUrl = Route.folders({ path: '/library/trip' });
    await page.goto(folderUrl);
    await app.timeline.thumbnail(asset).click();
    await app.viewer.waitForAsset(asset);

    await app.viewer.deleteButton.click();

    await expect(page).toHaveURL(folderUrl);
    await expect(app.viewer.root).toHaveCount(0);
    expect(api.deleteAssets).toHaveBeenCalledWith({ body: { ids: [asset.id], force: false } });
  });

  test('trashing an asset from the viewer removes it from the folder', async ({ page, data, api, app }) => {
    const asset = factory.asset({ originalPath: '/library/trip/a.jpg', originalFileName: 'a.jpg' });
    const next = factory.asset({ originalPath: '/library/trip/b.jpg', originalFileName: 'b.jpg' });
    data.addAssets([asset, next]);
    await page.goto(Route.folders({ path: '/library/trip' }));
    await app.timeline.thumbnail(asset).click();
    await app.viewer.waitForAsset(asset);

    await app.viewer.deleteButton.click();
    await app.viewer.waitForAsset(next);
    await app.viewer.backButton.click();

    await expect(app.timeline.thumbnail(next)).toBeVisible();
    await expect(app.timeline.thumbnail(asset)).toHaveCount(0);
    expect(api.deleteAssets).toHaveBeenCalledWith({ body: { ids: [asset.id], force: false } });
  });

  test('back from the viewer restores the folder scroll position', async ({ page, data, app }) => {
    const assets = data.addTimeline({ years: 1 });
    const asset = assets[200];
    await page.goto(Route.folders({ path: '/photos' }));
    await app.timeline.thumbnail(asset).scrollIntoViewIfNeeded();
    const scrollTopBefore = await app.folders.scrollTop();
    await app.timeline.thumbnail(asset).click();
    await app.viewer.waitForAsset(asset);

    await app.viewer.backButton.click();

    await expect(app.viewer.root).toBeHidden();
    await expect.poll(app.folders.currentScrollTop).toBe(scrollTopBefore);
  });

  test('excluding a folder from its menu hides it from Immich', async ({ page, data, api, app }) => {
    const asset = factory.asset({ originalPath: '/library/trip/beach.jpg', originalFileName: 'beach.jpg' });
    data.addAssets([asset, factory.asset({ originalPath: '/library/home/cat.jpg', originalFileName: 'cat.jpg' })]);
    await page.goto(Route.folders({ path: '/library' }));

    await app.folders.folderMenuButton('trip').click();
    await app.folders.menuItem('folder_exclude').click();
    await page.getByRole('dialog').getByRole('button', { name: 'folder_exclude', exact: true }).click();

    expect(api.excludeFolder).toHaveBeenCalledWith({ body: { path: '/library/trip' } });
    await app.folders.folderMenuButton('trip').click();
    await expect(app.folders.menuItem('folder_include')).toBeVisible();
    await expect(app.folders.menuItem('folder_exclude')).toHaveCount(0);
  });

  test('making an excluded folder visible again shows its assets', async ({ page, data, api, app }) => {
    const asset = factory.asset({ originalPath: '/library/trip/beach.jpg', originalFileName: 'beach.jpg' });
    data.addAssets(asset);
    data.excludeFolder('/library/trip');
    await page.goto(Route.folders({ path: '/library/trip' }));
    await expect(app.folders.excludedHint).toBeVisible();
    await expect(app.timeline.thumbnail(asset)).toHaveCount(0);

    await app.folders.includeButton.click();

    expect(api.includeFolder).toHaveBeenCalledWith({ body: { path: '/library/trip' } });
    await expect(app.folders.excludedHint).toHaveCount(0);
    await expect(app.timeline.thumbnail(asset)).toBeVisible();
  });
});
