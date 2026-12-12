<script lang="ts">
  import AlbumCardGroup from '#lib/components/album-page/AlbumCardGroup.svelte';
  import EmptyPlaceholder from '#lib/components/shared-components/EmptyPlaceholder.svelte';
  import { getAllAlbumsQuery } from '#lib/queries/album.query.ts';
  import { createQuery } from '#lib/queries/client.ts';
  import { groupMainAlbums } from '#lib/utils/main-album-utils.ts';
  import { t } from 'svelte-i18n';

  const query = createQuery(() => getAllAlbumsQuery({ isMain: true }));

  const groups = $derived(groupMainAlbums(query.data ?? [], { inbox: $t('inbox'), library: $t('library') }));
</script>

{#if groups.length > 0}
  {#each groups as group (group.id)}
    <AlbumCardGroup albums={group.albums} {group} showDateRange showItemCount />
  {/each}
{:else if !query.isPending}
  <EmptyPlaceholder text={$t('no_main_albums_message')} class="mx-auto mt-10" />
{/if}
