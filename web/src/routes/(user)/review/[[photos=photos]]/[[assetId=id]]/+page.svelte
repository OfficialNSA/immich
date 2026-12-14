<script lang="ts">
  import ActionMenuItem from '#lib/components/ActionMenuItem.svelte';
  import UserPageLayout, { headerId } from '#lib/components/layouts/UserPageLayout.svelte';
  import EmptyPlaceholder from '#lib/components/shared-components/EmptyPlaceholder.svelte';
  import ButtonContextMenu from '#lib/components/shared-components/context-menu/ButtonContextMenu.svelte';
  import GalleryViewer from '#lib/components/shared-components/gallery-viewer/GalleryViewer.svelte';
  import TreeBreadcrumbs from '#lib/components/shared-components/tree/TreeBreadcrumbs.svelte';
  import TreeItemThumbnails from '#lib/components/shared-components/tree/TreeItemThumbnails.svelte';
  import TreeItems from '#lib/components/shared-components/tree/TreeItems.svelte';
  import AssetSelectControlBar from '#lib/components/timeline/AssetSelectControlBar.svelte';
  import Timeline from '#lib/components/timeline/Timeline.svelte';
  import DeleteAssetsAction from '#lib/components/timeline/actions/DeleteAssetsAction.svelte';
  import DownloadAction from '#lib/components/timeline/actions/DownloadAction.svelte';
  import SelectAllAction from '#lib/components/timeline/actions/SelectAllAction.svelte';
  import { QueryParameter } from '#lib/constants.ts';
  import SkipLink from '#lib/elements/SkipLink.svelte';
  import { assetMultiSelectManager } from '#lib/managers/asset-multi-select-manager.svelte.ts';
  import { authManager } from '#lib/managers/auth-manager.svelte.ts';
  import { TimelineManager } from '#lib/managers/timeline-manager/timeline-manager.svelte.ts';
  import type { Viewport } from '#lib/managers/timeline-manager/types.ts';
  import ReviewAnalyzeModal from '#lib/modals/ReviewAnalyzeModal.svelte';
  import { createQuery } from '#lib/queries/client.ts';
  import {
    getReviewFolderAssetsQuery,
    getReviewFoldersQuery,
    getReviewSourcesQuery,
    invalidateReview,
  } from '#lib/queries/review.query.ts';
  import { Route } from '#lib/route.ts';
  import { getAssetBulkActions } from '#lib/services/asset.service.ts';
  import { toTimelineAsset } from '#lib/utils/timeline-util.ts';
  import { TreeNode, joinPaths } from '#lib/utils/tree-utils.ts';
  import { AssetVisibility } from '@immich/sdk';
  import {
    ActionButton,
    Button,
    ButtonGroup,
    CommandPaletteDefaultProvider,
    IconButton,
    Text,
    modalManager,
    type ActionItem,
  } from '@immich/ui';
  import {
    mdiDotsVertical,
    mdiFolder,
    mdiFolderHome,
    mdiFolderOutline,
    mdiSelectAll,
    mdiTextBoxSearchOutline,
    mdiTimelineClockOutline,
  } from '@mdi/js';
  import { t } from 'svelte-i18n';
  import { persisted } from 'svelte-persisted-store';
  import { afterNavigate, goto } from '$app/navigation';
  import { page } from '$app/state';
  import type { PageData } from './$types';
  import ReviewSourceFilter from './ReviewSourceFilter.svelte';

  type Props = {
    data: PageData;
  };

  const { data }: Props = $props();

  let timelineManager = $state<TimelineManager>() as TimelineManager;

  const isFolderView = $derived(page.url.searchParams.get('view') === 'folders');
  const folderPath = $derived(page.url.searchParams.get(QueryParameter.PATH) ?? '');

  const excludedSources = persisted<string[]>('review-excluded-sources', []);
  const sourcesQuery = createQuery(() => getReviewSourcesQuery());
  const sources = $derived(sourcesQuery.data ?? []);
  const includedPaths = $derived(sources.map(({ path }) => path).filter((path) => !$excludedSources.includes(path)));
  const isFiltered = $derived(includedPaths.length > 0 && includedPaths.length < sources.length);

  const options = $derived({
    visibility: AssetVisibility.Timeline,
    isSorted: false,
    withStacked: true,
    ...(isFiltered ? { folderPaths: includedPaths } : {}),
  });

  const foldersQuery = createQuery(() => ({ ...getReviewFoldersQuery(), enabled: isFolderView }));

  const roots = $derived.by(() => {
    const names = sources.map(({ name }) => name);
    return sources
      .map((source) => ({
        path: source.path,
        label: (names.indexOf(source.name) === names.lastIndexOf(source.name)
          ? source.name
          : `${source.name} (${source.libraryName ?? $t('review_source_upload')})`
        ).replaceAll('/', '-'),
      }))
      .toSorted((a, b) => b.path.length - a.path.length);
  });

  const toDisplayPath = (path: string) => {
    const root = roots.find((root) => path === root.path || path.startsWith(`${root.path}/`));
    return root ? root.label + path.slice(root.path.length) : path;
  };

  const toRealPath = (displayPath: string) => {
    const [label, ...rest] = displayPath.split('/');
    const root = roots.find((root) => root.label === label);
    return root ? [root.path, ...rest].join('/') : displayPath;
  };

  const tree = $derived(foldersQuery.data ? TreeNode.fromPaths(foldersQuery.data.map(toDisplayPath)) : undefined);
  const folderNode = $derived(tree?.traverse(folderPath));
  const folderAssetsQuery = createQuery(() => ({
    ...getReviewFolderAssetsQuery(toRealPath(folderNode?.path ?? '')),
    enabled: isFolderView && !!folderNode?.hasAssets,
  }));
  const folderAssets = $derived(folderNode?.hasAssets ? (folderAssetsQuery.data ?? []) : []);

  const viewport: Viewport = $state({ width: 0, height: 0 });

  const getFolderLink = (path: string) => Route.review({ view: 'folders', ...(path ? { path } : {}) });

  afterNavigate(({ from, to }) => {
    if (from?.url.search !== to?.url.search && from?.url.pathname === to?.url.pathname) {
      assetMultiSelectManager.clear();
    }
  });

  const handleSelectAllFolderAssets = () => {
    assetMultiSelectManager.selectAssets(folderAssets.map((asset) => toTimelineAsset(asset)));
  };

  const handleAnalyze = async () => {
    const assetIds = assetMultiSelectManager.assets.map(({ id }) => id);
    const result = (await modalManager.show(ReviewAnalyzeModal, { assetIds })) as { sortedIds: string[] } | undefined;
    if (!result || result.sortedIds.length === 0) {
      return;
    }

    timelineManager?.removeAssets(result.sortedIds);
    assetMultiSelectManager.clear();
  };

  const Analyze: ActionItem = $derived({
    title: $t('review_analyze'),
    icon: mdiTextBoxSearchOutline,
    shortcuts: [{ key: 'r' }],
    $if: () => authManager.user.isAdmin && assetMultiSelectManager.isAllUserOwned,
    onAction: () => handleAnalyze(),
  });
</script>

<UserPageLayout hideNavbar={assetMultiSelectManager.selectionActive} title={data.meta.title} scrollbar={false}>
  {#snippet buttons()}
    <div class="flex items-center gap-2">
      {#if !isFolderView && sources.length > 1}
        <ReviewSourceFilter
          {sources}
          excluded={$excludedSources}
          onChange={(excluded) => excludedSources.set(excluded)}
        />
      {/if}
      <ButtonGroup
        size="small"
        items={[
          { value: 'timeline', label: $t('timeline'), icon: mdiTimelineClockOutline },
          { value: 'folders', label: $t('folders'), icon: mdiFolderOutline },
        ]}
        value={isFolderView ? 'folders' : 'timeline'}
        onValueChange={(value) => goto(value === 'folders' ? getFolderLink('') : Route.review())}
      />
    </div>
  {/snippet}

  {#if isFolderView}
    <div class="flex h-full gap-2">
      <section class="hidden w-64 shrink-0 overflow-y-auto border-e pe-2 immich-scrollbar md:block">
        <SkipLink target={`#${headerId}`} text={$t('skip_to_folders')} breakpoint="md" />
        <Text class="my-3 ps-4" size="small">{$t('explorer')}</Text>
        {#if tree}
          <TreeItems
            icons={{ default: mdiFolderOutline, active: mdiFolder }}
            {tree}
            active={folderNode?.path ?? ''}
            getLink={getFolderLink}
          />
        {/if}
      </section>

      <div class="flex min-w-0 grow flex-col">
        {#if folderNode}
          <TreeBreadcrumbs node={folderNode} icon={mdiFolderHome} title={$t('folders')} getLink={getFolderLink} />
          <section class="mt-2 grow overflow-auto immich-scrollbar">
            <TreeItemThumbnails
              items={folderNode.children}
              icon={mdiFolder}
              onClick={(name) => goto(getFolderLink(joinPaths(folderNode.path, name)))}
            />
            {#if folderAssets.length > 0}
              <div bind:clientHeight={viewport.height} bind:clientWidth={viewport.width} class="mt-2">
                <GalleryViewer
                  assets={folderAssets}
                  assetInteraction={assetMultiSelectManager}
                  {viewport}
                  showAssetName={true}
                  pageHeaderOffset={54}
                />
              </div>
            {/if}
            {#if tree && tree.size === 0}
              <EmptyPlaceholder text={$t('review_empty_message')} class="mx-auto mt-10" />
            {/if}
          </section>
        {/if}
      </div>
    </div>
  {:else}
    <Timeline
      enableRouting={true}
      bind:timelineManager
      {options}
      assetInteraction={assetMultiSelectManager}
      withStacked
    >
      {#snippet empty()}
        <EmptyPlaceholder text={$t('review_empty_message')} class="mx-auto mt-10" />
      {/snippet}
    </Timeline>
  {/if}
</UserPageLayout>

{#if assetMultiSelectManager.selectionActive}
  <AssetSelectControlBar>
    {const Actions = $derived(getAssetBulkActions($t))}
    <CommandPaletteDefaultProvider name={$t('assets')} actions={[Analyze, ...Object.values(Actions)]} />

    <ActionButton action={Analyze} />
    {#if isFolderView}
      <IconButton
        shape="round"
        color="secondary"
        variant="ghost"
        aria-label={$t('select_all')}
        icon={mdiSelectAll}
        onclick={handleSelectAllFolderAssets}
      />
    {:else}
      <SelectAllAction {timelineManager} assetInteraction={assetMultiSelectManager} />
    {/if}
    <ActionButton action={Actions.AddToAlbum} />

    {#if assetMultiSelectManager.isAllUserOwned}
      <ActionButton action={Actions.Favorite} />
      <ActionButton action={Actions.Unfavorite} />

      <ButtonContextMenu icon={mdiDotsVertical} title={$t('menu')}>
        <DownloadAction menuItem />
        <ActionMenuItem action={Actions.ChangeDate} />
        <ActionMenuItem action={Actions.ChangeDescription} />
        <ActionMenuItem action={Actions.ChangeLocation} />
        <ActionMenuItem action={Actions.Archive} />
        <ActionMenuItem action={Actions.Tag} />
        <DeleteAssetsAction
          menuItem
          onAssetDelete={(assetIds) => {
            timelineManager?.removeAssets(assetIds);
            void invalidateReview();
          }}
          onUndoDelete={(assets) => timelineManager?.upsertAssets(assets)}
        />
        <hr />
        <ActionMenuItem action={Actions.RegenerateThumbnailJob} />
        <ActionMenuItem action={Actions.RefreshMetadataJob} />
      </ButtonContextMenu>
    {:else}
      <DownloadAction />
    {/if}
  </AssetSelectControlBar>
{/if}
