import { Route } from '#lib/route.ts';
import type { MockData } from '#test/common/data.ts';
import { factory } from '#test/unit/factories.ts';
import { test } from '#test/unit/fixtures.ts';
import { AssetVisibility } from '@immich/sdk';
import { expect } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import Page from './+page.svelte';
import { load } from './+page.ts';

test('stacking puts the asset chosen to keep first', async ({ data, router, render, settle, api, app }) => {
  const assets = [factory.asset(), factory.asset(), factory.asset()];
  data.addDuplicates(assets);
  await router.goto(Route.duplicatesUtility());
  await render(Page, load);

  await app.duplicates.keepToggle(0).click();
  await app.duplicates.keepToggle(1).click();
  await app.duplicates.stackButton.click();
  await settle();

  expect(api.createStack).toHaveBeenCalledWith({ body: { assetIds: [assets[1].id, assets[0].id, assets[2].id] } });
  expect(api.updateAssets).toHaveBeenCalledWith({
    body: { ids: [assets[1].id, assets[0].id, assets[2].id], duplicateId: null },
  });
  await expect.element(app.duplicates.emptyMessage).toBeVisible();
});

test('resolving a group trashes the rest and shows the next', async ({ data, router, render, settle, api, app }) => {
  const first = [factory.asset(), factory.asset()];
  data.addDuplicates(first).addDuplicates([factory.asset(), factory.asset()]);
  const [{ duplicateId }] = data.duplicateList();
  await router.goto(Route.duplicatesUtility());
  await render(Page, load);

  await app.duplicates.trashButton.click();
  await settle();

  expect(api.resolveDuplicates).toHaveBeenCalledWith({
    body: { groups: [{ duplicateId, keepAssetIds: [first[0].id], trashAssetIds: [first[1].id] }] },
  });
  await expect.element(app.duplicates.groupPosition(1, 1)).toBeVisible();
});

test('a group that fails to resolve stays', async ({ data, router, render, settle, api, logger, app }) => {
  data.addDuplicates([factory.asset(), factory.asset()]);
  api.on({ resolveDuplicates: ({ body }) => ({ json: [{ id: body.groups[0].duplicateId, success: false }] }) });
  await router.goto(Route.duplicatesUtility());
  await render(Page, load);

  await app.duplicates.trashButton.click();
  await settle();

  expect(api.resolveDuplicates).toHaveBeenCalled();
  expect(logger.error).toHaveBeenCalledWith(/handleError/);
  await expect.element(app.duplicates.groupPosition(1, 1)).toBeVisible();
});

test('a group that fails to stack stays', async ({ data, router, render, settle, api, logger, app }) => {
  data.addDuplicates([factory.asset(), factory.asset()]).addDuplicates([factory.asset(), factory.asset()]);
  api.on({ updateAssets: () => ({ status: 500, json: { message: 'Unable to update', statusCode: 500 } }) });
  await router.goto(Route.duplicatesUtility());
  await render(Page, load);

  await app.duplicates.stackButton.click();
  await settle();
  await settle();

  expect(api.createStack).toHaveBeenCalled();
  expect(api.updateAssets).toHaveBeenCalled();
  expect(logger.error).toHaveBeenCalledWith(/handleError/);
  await expect.element(app.duplicates.groupPosition(1, 2)).toBeVisible();
});

test('deduplicate all keeps the suggested assets', async ({ data, router, render, settle, api, app }) => {
  const groups = [
    [factory.asset(), factory.asset()],
    [factory.asset(), factory.asset()],
  ];
  data.addDuplicates(groups[0]).addDuplicates(groups[1]);
  const duplicateIds = data.duplicateList().map(({ duplicateId }) => duplicateId);
  await router.goto(Route.duplicatesUtility());
  await render(Page, load);

  await app.duplicates.deduplicateAllButton.click();
  await app.confirmButton.click();
  await settle();

  expect(api.resolveDuplicates).toHaveBeenCalledWith({
    body: {
      groups: groups.map((assets, index) => ({
        duplicateId: duplicateIds[index],
        keepAssetIds: [assets[0].id],
        trashAssetIds: [assets[1].id],
      })),
    },
  });
  await expect.element(app.duplicates.emptyMessage).toBeVisible();
});

test('keep all clears every group without trashing', async ({ data, router, render, settle, api, app }) => {
  data.addDuplicates([factory.asset(), factory.asset()]).addDuplicates([factory.asset(), factory.asset()]);
  const ids = data.duplicateList().map(({ duplicateId }) => duplicateId);
  await router.goto(Route.duplicatesUtility());
  await render(Page, load);

  await app.duplicates.keepAllButton.click();
  await app.confirmButton.click();
  await settle();

  expect(api.deleteDuplicates).toHaveBeenCalledWith({ body: { ids } });
  expect(api.resolveDuplicates).not.toHaveBeenCalled();
  await expect.element(app.duplicates.emptyMessage).toBeVisible();
});

test('the list resolves the ticked groups with the marked pictures', async ({
  data,
  router,
  render,
  settle,
  api,
  app,
}) => {
  const groups = [
    [factory.asset(), factory.asset()],
    [factory.asset(), factory.asset(), factory.asset()],
    [factory.asset(), factory.asset()],
  ];
  for (const assets of groups) {
    data.addDuplicates(assets);
  }
  const duplicateIds = data.duplicateList().map(({ duplicateId }) => duplicateId);
  await router.goto(Route.duplicatesUtility({ view: 'list' }));
  await render(Page, load);

  await app.duplicates.list.keepToggle(1, 2).click();
  await app.duplicates.list.groupCheckbox(0).click();
  await app.duplicates.list.groupCheckbox(1).click();
  await app.duplicates.list.deduplicateSelectedButton.click();
  await app.confirmButton.click();
  await settle();

  expect(api.resolveDuplicates).toHaveBeenCalledWith({
    body: {
      groups: [
        { duplicateId: duplicateIds[0], keepAssetIds: [groups[0][0].id], trashAssetIds: [groups[0][1].id] },
        {
          duplicateId: duplicateIds[1],
          keepAssetIds: [groups[1][0].id, groups[1][2].id],
          trashAssetIds: [groups[1][1].id],
        },
      ],
    },
  });
  await expect.element(app.duplicates.list.groupCheckbox(0)).toBeVisible();
  await expect.element(app.duplicates.list.groupCheckbox(1)).not.toBeInTheDocument();
});

test('shift-click ticks a range in the list and keeps it', async ({ data, router, render, settle, api, app }) => {
  data
    .addDuplicates([factory.asset(), factory.asset()])
    .addDuplicates([factory.asset(), factory.asset()])
    .addDuplicates([factory.asset(), factory.asset()]);
  const ids = data.duplicateList().map(({ duplicateId }) => duplicateId);
  await router.goto(Route.duplicatesUtility({ view: 'list' }));
  await render(Page, load);

  await app.duplicates.list.groupCheckbox(0).click();
  await app.duplicates.list.groupCheckbox(2).click({ modifiers: ['Shift'] });
  await app.duplicates.list.keepSelectedButton.click();
  await app.confirmButton.click();
  await settle();

  expect(api.deleteDuplicates).toHaveBeenCalledWith({ body: { ids } });
  expect(api.resolveDuplicates).not.toHaveBeenCalled();
  await expect.element(app.duplicates.emptyMessage).toBeVisible();
});

test('clicking a list row ticks it and stacking puts the kept picture first', async ({
  data,
  router,
  render,
  settle,
  api,
  app,
}) => {
  const groups = [
    [factory.asset(), factory.asset()],
    [factory.asset(), factory.asset()],
  ];
  data.addDuplicates(groups[0]).addDuplicates(groups[1]);
  await router.goto(Route.duplicatesUtility({ view: 'list' }));
  await render(Page, load);

  await app.duplicates.list.keepToggle(1, 1).click();
  await app.duplicates.list.keepToggle(1, 0).click();
  await app.duplicates.list.groupRow(0).click({ position: { x: 6, y: 6 } });
  await app.duplicates.list.groupRow(1).click({ position: { x: 6, y: 6 } });
  await app.duplicates.list.groupRow(1).click({ position: { x: 6, y: 6 } });
  await expect.element(app.duplicates.list.groupCheckbox(1)).not.toBeChecked();
  await app.duplicates.list.groupRow(1).click({ position: { x: 6, y: 6 } });
  await app.duplicates.list.stackSelectedButton.click();
  await settle();

  expect(api.createStack).toHaveBeenCalledWith({ body: { assetIds: [groups[0][0].id, groups[0][1].id] } });
  expect(api.createStack).toHaveBeenCalledWith({ body: { assetIds: [groups[1][1].id, groups[1][0].id] } });
  expect(api.updateAssets).toHaveBeenCalledWith({
    body: { ids: [groups[0][0].id, groups[0][1].id, groups[1][1].id, groups[1][0].id], duplicateId: null },
  });
  await expect.element(app.duplicates.emptyMessage).toBeVisible();
});

test('the list shows the folder and date of each picture', async ({ data, router, render }) => {
  const base = factory.asset();
  const asset = {
    ...base,
    originalPath: '/photos/holiday/IMG_0001.jpg',
    exifInfo: { ...base.exifInfo, dateTimeOriginal: '2022-10-23T15:45:00.000Z', timeZone: 'UTC' },
  };
  data.addDuplicates([asset, factory.asset()]);
  await router.goto(Route.duplicatesUtility({ view: 'list' }));
  await render(Page, load);

  await expect.element(page.getByText('/photos/holiday', { exact: true })).toBeVisible();
  await expect.element(page.getByText(/23.*2022|2022.*23/).first()).toBeVisible();
});

const addGroups = (data: MockData, count: number) => {
  const groups = Array.from({ length: count }, () => [factory.asset(), factory.asset()]);
  for (const assets of groups) {
    data.addDuplicates(assets);
  }
  return groups;
};

test('ticked groups and marks survive the detail dialog and the compare view', async ({
  data,
  router,
  render,
  app,
}) => {
  addGroups(data, 3);
  await router.goto(Route.duplicatesUtility({ view: 'list' }));
  await render(Page, load);

  await app.duplicates.list.groupCheckbox(0).click();
  await app.duplicates.list.groupCheckbox(2).click();
  await app.duplicates.list.viewGroupButton(1).click();
  await app.duplicates.dialogKeepToggle(1).click();
  await app.duplicates.dialogCloseButton.click();

  await expect.element(app.duplicates.dialog).not.toBeInTheDocument();
  await expect.element(app.duplicates.list.keepToggle(1, 1)).toHaveAttribute('aria-pressed', 'true');
  await expect.element(app.duplicates.list.groupCheckbox(0)).toBeChecked();

  await app.duplicates.compareViewButton.click();
  await expect.element(app.duplicates.groupPosition(1, 3)).toBeVisible();
  await app.duplicates.listViewButton.click();

  await expect.element(app.duplicates.list.groupCheckbox(0)).toBeChecked();
  await expect.element(app.duplicates.list.groupCheckbox(1)).not.toBeChecked();
  await expect.element(app.duplicates.list.groupCheckbox(2)).toBeChecked();
  await expect.element(app.duplicates.list.keepToggle(1, 1)).toHaveAttribute('aria-pressed', 'true');
});

test('card actions move the next card under the pointer before the server answers', async ({
  data,
  router,
  render,
  settle,
  api,
  app,
}) => {
  const groups = addGroups(data, 4);
  const ids = data.duplicateList().map(({ duplicateId }) => duplicateId);
  const { promise: answer, resolve: sendAnswer } = Promise.withResolvers<void>();
  api.on({
    resolveDuplicates: async ({ body }) => {
      await answer;
      return { json: data.resolveDuplicates(body) };
    },
  });
  await router.goto(Route.duplicatesUtility({ view: 'list' }));
  await render(Page, load);
  const getButtonTop = () => app.duplicates.list.trashGroupButton(0).element().getBoundingClientRect().top;
  await app.duplicates.list.trashGroupButton(0).hover();
  const top = getButtonTop();

  await app.duplicates.list.trashGroupButton(0).click();
  await expect.element(app.duplicates.list.groupRow(2)).toBeVisible();
  await expect.element(app.duplicates.list.groupRow(3)).not.toBeInTheDocument();
  expect(getButtonTop()).toBe(top);
  await app.duplicates.list.trashGroupButton(0).click();
  await expect.element(app.duplicates.list.groupRow(2)).not.toBeInTheDocument();
  expect(getButtonTop()).toBe(top);

  sendAnswer();
  await settle();
  for (const index of [0, 1]) {
    expect(api.resolveDuplicates).toHaveBeenCalledWith({
      body: {
        groups: [
          { duplicateId: ids[index], keepAssetIds: [groups[index][0].id], trashAssetIds: [groups[index][1].id] },
        ],
      },
    });
  }
  await expect.element(app.duplicates.list.groupRow(1)).toBeVisible();
  await expect.element(app.duplicates.list.groupRow(2)).not.toBeInTheDocument();
});

test('a card returns ticked when its action fails', async ({ data, router, render, settle, api, logger, app }) => {
  addGroups(data, 2);
  api.on({ resolveDuplicates: ({ body }) => ({ json: [{ id: body.groups[0].duplicateId, success: false }] }) });
  await router.goto(Route.duplicatesUtility({ view: 'list' }));
  await render(Page, load);

  await app.duplicates.list.groupCheckbox(0).click();
  await app.duplicates.list.trashGroupButton(0).click();
  await settle();

  expect(api.resolveDuplicates).toHaveBeenCalled();
  expect(logger.error).toHaveBeenCalledWith(/handleError/);
  await expect.element(app.duplicates.list.groupRow(1)).toBeVisible();
  await expect.element(app.duplicates.list.groupCheckbox(0)).toBeChecked();
});

test('card actions keep and stack a single group', async ({ data, router, render, settle, api, app }) => {
  const groups = addGroups(data, 2);
  const [{ duplicateId }] = data.duplicateList();
  await router.goto(Route.duplicatesUtility({ view: 'list' }));
  await render(Page, load);

  await app.duplicates.list.keepGroupButton(0).click();
  await settle();
  await app.duplicates.list.stackGroupButton(0).click();
  await settle();
  await settle();

  const assetIds = groups[1].map(({ id }) => id);
  expect(api.deleteDuplicates).toHaveBeenCalledWith({ body: { ids: [duplicateId] } });
  expect(api.createStack).toHaveBeenCalledWith({ body: { assetIds } });
  expect(api.updateAssets).toHaveBeenCalledWith({ body: { ids: assetIds, duplicateId: null } });
  await expect.element(app.duplicates.emptyMessage).toBeVisible();
});

test('ctrl and shift tick cards even when a picture is clicked', async ({ data, router, render, app }) => {
  addGroups(data, 5);
  await router.goto(Route.duplicatesUtility({ view: 'list' }));
  await render(Page, load);

  await app.duplicates.list.keepToggle(0, 1).click({ modifiers: ['Control'] });
  await app.duplicates.list.keepToggle(2, 1).click({ modifiers: ['Control'] });
  await app.duplicates.list.keepToggle(4, 1).click({ modifiers: ['Shift'] });

  for (const [index, isChecked] of [true, false, true, true, true].entries()) {
    const checkbox = expect.element(app.duplicates.list.groupCheckbox(index));
    await (isChecked ? checkbox : checkbox.not).toBeChecked();
    await expect.element(app.duplicates.list.keepToggle(index, 1)).toHaveAttribute('aria-pressed', 'false');
  }
});

test('escape closes the detail dialog without unticking cards', async ({ data, router, render, app }) => {
  addGroups(data, 2);
  await router.goto(Route.duplicatesUtility({ view: 'list' }));
  await render(Page, load);
  await app.duplicates.list.groupCheckbox(0).click();

  await app.duplicates.list.viewGroupButton(1).click();
  await expect.element(app.duplicates.dialog).toBeVisible();
  await userEvent.keyboard('{Escape}');

  await expect.element(app.duplicates.dialog).not.toBeInTheDocument();
  await expect.element(app.duplicates.list.groupCheckbox(0)).toBeChecked();
});

test('escape dismisses a confirmation without unticking cards', async ({ data, router, render, api, app }) => {
  addGroups(data, 2);
  await router.goto(Route.duplicatesUtility({ view: 'list' }));
  await render(Page, load);
  await app.duplicates.list.groupCheckbox(0).click();

  await app.duplicates.list.keepSelectedButton.click();
  await expect.element(app.duplicates.dialog).toBeVisible();
  await userEvent.keyboard('{Escape}');

  await expect.element(app.duplicates.dialog).not.toBeInTheDocument();
  await expect.element(app.duplicates.list.groupCheckbox(0)).toBeChecked();
  expect(api.deleteDuplicates).not.toHaveBeenCalled();
});

test('the compare view moves on at once and saves every group in the background', async ({
  data,
  router,
  render,
  settle,
  api,
  app,
}) => {
  const groups = addGroups(data, 5);
  const ids = data.duplicateList().map(({ duplicateId }) => duplicateId);
  const { promise: answer, resolve: sendAnswer } = Promise.withResolvers<void>();
  api.on({
    resolveDuplicates: async ({ body }) => {
      await answer;
      return { json: data.resolveDuplicates(body) };
    },
  });
  await router.goto(Route.duplicatesUtility());
  await render(Page, load);

  for (const remaining of [4, 3, 2, 1]) {
    await app.duplicates.trashButton.click();
    await expect.element(app.duplicates.groupPosition(1, remaining)).toBeVisible();
  }
  expect(api.resolveDuplicates.calls).toHaveLength(2);

  sendAnswer();
  await expect.poll(() => api.resolveDuplicates.calls.length).toBe(4);
  await settle();
  for (const [index, [kept, trashed]] of groups.slice(0, 4).entries()) {
    expect(api.resolveDuplicates).toHaveBeenCalledWith({
      body: { groups: [{ duplicateId: ids[index], keepAssetIds: [kept.id], trashAssetIds: [trashed.id] }] },
    });
  }
  await expect.element(app.duplicates.groupPosition(1, 1)).toBeVisible();
});

test('a trashes every picture whatever is marked, s keeps all and d stacks', async ({
  data,
  router,
  render,
  settle,
  api,
  app,
}) => {
  const groups = addGroups(data, 4);
  const ids = data.duplicateList().map(({ duplicateId }) => duplicateId);
  await router.goto(Route.duplicatesUtility());
  await render(Page, load);

  for (const [index, key] of ['a', 's', 'd'].entries()) {
    await userEvent.keyboard(key);
    await expect.element(app.duplicates.groupPosition(1, 3 - index)).toBeVisible();
  }
  await settle();
  await settle();

  expect(api.resolveDuplicates.calls).toHaveLength(1);
  expect(api.resolveDuplicates).toHaveBeenCalledWith({
    body: {
      groups: [{ duplicateId: ids[0], keepAssetIds: [], trashAssetIds: groups[0].map(({ id }) => id) }],
    },
  });
  expect(api.deleteDuplicates).toHaveBeenCalledWith({ body: { ids: [ids[1]] } });
  const stackedIds = groups[2].map(({ id }) => id);
  expect(api.createStack).toHaveBeenCalledWith({ body: { assetIds: stackedIds } });
  expect(api.updateAssets).toHaveBeenCalledWith({ body: { ids: stackedIds, duplicateId: null } });
});

test('a held key, a removed shortcut and a key behind a dialog trash nothing', async ({
  data,
  router,
  render,
  settle,
  api,
  app,
}) => {
  addGroups(data, 3);
  await router.goto(Route.duplicatesUtility());
  await render(Page, load);

  dispatchEvent(new KeyboardEvent('keydown', { key: 'a', repeat: true }));
  await userEvent.keyboard('{Shift>}c{/Shift}{Shift>}s{/Shift}{ArrowRight}');
  await app.duplicates.keyboardShortcutsButton.click();
  await expect.element(app.duplicates.dialog).toBeVisible();
  await userEvent.keyboard('a');
  await settle();
  await userEvent.keyboard('{Escape}');
  await expect.element(app.duplicates.dialog).not.toBeInTheDocument();

  await expect.element(app.duplicates.groupPosition(1, 3)).toBeInTheDocument();
  expect(api.resolveDuplicates).not.toHaveBeenCalled();
  expect(api.createStack).not.toHaveBeenCalled();
});

test('e takes back one action after the other and shows the group again', async ({
  data,
  router,
  render,
  settle,
  api,
  app,
}) => {
  const groups = addGroups(data, 4);
  const assetIds = groups.map((assets) => assets.map(({ id }) => id));
  const ids = data.duplicateList().map(({ duplicateId }) => duplicateId);
  const keptAsset = {
    id: assetIds[0][1],
    isFavorite: false,
    visibility: AssetVisibility.Timeline,
    addedAlbumIds: [],
    addedTagIds: [],
  };
  api.on({ resolveDuplicates: ({ body }) => ({ json: [{ ...data.resolveDuplicates(body)[0], keptAsset }] }) });
  await router.goto(Route.duplicatesUtility());
  await render(Page, load);

  await app.duplicates.keepToggle(0).click();
  await app.duplicates.keepToggle(1).click();
  await app.duplicates.trashButton.click();
  await expect.element(app.duplicates.groupPosition(1, 3)).toBeVisible();
  await userEvent.keyboard('s');
  await expect.element(app.duplicates.groupPosition(1, 2)).toBeVisible();
  await userEvent.keyboard('d');
  await expect.element(app.duplicates.groupPosition(1, 1)).toBeVisible();

  for (const [remaining, index] of [
    [2, 2],
    [3, 1],
    [4, 0],
  ]) {
    await userEvent.keyboard('e');
    await expect.element(app.duplicates.groupPosition(1, remaining)).toBeVisible();
    await expect.element(page.getByText(groups[index][0].originalFileName).first()).toBeInTheDocument();
  }
  await settle();

  expect(api.createStack).toHaveBeenCalled();
  expect(api.updateAssets).toHaveBeenCalled();
  expect(api.deleteDuplicates).toHaveBeenCalled();
  expect(api.resolveDuplicates).toHaveBeenCalled();
  expect(api.deleteStacks).toHaveBeenCalled();
  expect(api.restoreDuplicates).toHaveBeenCalled();
  expect(api.restoreDuplicates.calls.map(({ body }) => body)).toEqual([
    { groups: [{ duplicateId: ids[2], assetIds: assetIds[2] }] },
    { groups: [{ duplicateId: ids[1], assetIds: assetIds[1] }] },
    { groups: [{ duplicateId: ids[0], assetIds: assetIds[0].toReversed(), keptAsset }] },
  ]);
  await expect.element(app.duplicates.keepToggle(1)).toHaveAttribute('aria-pressed', 'true');
});

test('a failed undo can be repeated', async ({ data, router, render, settle, api, logger, app }) => {
  addGroups(data, 2);
  await router.goto(Route.duplicatesUtility());
  await render(Page, load);
  await userEvent.keyboard('s');
  await settle();
  expect(api.deleteDuplicates).toHaveBeenCalled();

  api.on({ restoreDuplicates: () => ({ status: 500, json: { message: 'Unable to restore', statusCode: 500 } }) });
  await app.duplicates.undoButton.click();
  await settle();
  expect(logger.error).toHaveBeenCalledWith(/handleError/);
  await expect.element(app.duplicates.groupPosition(1, 1)).toBeVisible();

  api.on({
    restoreDuplicates: ({ body }) => {
      data.restoreDuplicates(body);
      return { status: 204 };
    },
  });
  await app.duplicates.undoButton.click();
  await settle();
  expect(api.restoreDuplicates).toHaveBeenCalled();
  expect(api.restoreDuplicates.calls).toHaveLength(2);
  await expect.element(app.duplicates.groupPosition(1, 2)).toBeVisible();
});

test('a permanent deletion cannot be undone', async ({ data, router, render, settle, api, app }) => {
  data.userConfig.trash.enabled = false;
  addGroups(data, 3);
  await router.goto(Route.duplicatesUtility());
  await render(Page, load);

  await userEvent.keyboard('s');
  await settle();
  await expect.element(app.duplicates.undoButton).toBeEnabled();
  await userEvent.keyboard('a');
  await app.duplicates.dialog.getByRole('button', { name: 'permanently_delete', exact: true }).click();
  await settle();

  expect(api.deleteDuplicates).toHaveBeenCalled();
  expect(api.resolveDuplicates).toHaveBeenCalled();
  await expect.element(app.duplicates.undoButton).toBeDisabled();
});
