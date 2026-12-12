<script lang="ts">
  import AlbumCardGroup from '#lib/components/album-page/AlbumCardGroup.svelte';
  import EmptyPlaceholder from '#lib/components/shared-components/EmptyPlaceholder.svelte';
  import { getAllAlbumsQuery } from '#lib/queries/album.query.ts';
  import { createQuery } from '#lib/queries/client.ts';
  import { compareEventsDescending, getEventYear } from '#lib/utils/main-album-utils.ts';
  import { groupBy } from 'lodash-es';
  import { t } from 'svelte-i18n';

  const query = createQuery(() => getAllAlbumsQuery({ isEvent: true }));

  const groups = $derived(
    Object.entries(groupBy([...(query.data ?? [])].sort(compareEventsDescending), getEventYear))
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([year, albums]) => ({ id: `events-${year}`, name: year, albums })),
  );
</script>

{#if groups.length > 0}
  {#each groups as group (group.id)}
    <AlbumCardGroup albums={group.albums} {group} showDateRange showItemCount />
  {/each}
{:else if !query.isPending}
  <EmptyPlaceholder text={$t('no_events_message')} class="mx-auto mt-10" />
{/if}
