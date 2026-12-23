import { Route } from '#lib/route.ts';
import { factory } from '#test/unit/factories.ts';
import { test } from '#test/unit/fixtures.ts';
import { expect } from 'vitest';
import Page from './+page.svelte';
import { load } from './+page.ts';

const addStack = (localDateTime: string, count: number) =>
  factory.stack({ assets: Array.from({ length: count }, () => factory.asset({ localDateTime })) });

test('lists stacks newest first and unstacks them', async ({ data, router, render, settle, api, app }) => {
  const older = addStack('2020-01-01T12:00:00.000Z', 2);
  const newer = addStack('2024-01-01T12:00:00.000Z', 3);
  data.addStacks([older, newer]);
  await router.goto(Route.stacksUtility());
  await render(Page, load);

  await expect.element(app.stacks.stack(0).getByText(newer.assets[2].originalFileName)).toBeVisible();
  await expect.element(app.stacks.stack(1).getByText(older.assets[1].originalFileName)).toBeVisible();

  await app.stacks.unstackButton(0).click();
  await settle();

  expect(api.deleteStacks).toHaveBeenCalledWith({ body: { ids: [newer.id] } });
  await expect.element(app.stacks.stack(0).getByText(older.assets[0].originalFileName)).toBeVisible();
  await expect.element(app.stacks.stack(1)).not.toBeInTheDocument();
});

test('shows a message without stacks', async ({ router, render, app }) => {
  await router.goto(Route.stacksUtility());
  await render(Page, load);

  await expect.element(app.stacks.emptyMessage).toBeVisible();
});
