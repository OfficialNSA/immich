<script lang="ts">
  import AlbumCardGroup from '#lib/components/album-page/AlbumCardGroup.svelte';
  import EmptyPlaceholder from '#lib/components/shared-components/EmptyPlaceholder.svelte';
  import { getAllAlbumsQuery } from '#lib/queries/album.query.ts';
  import { createQuery } from '#lib/queries/client.ts';
  import { getEventDate, getSeriesPath, isEventAlbum, isMeetingAlbum } from '#lib/utils/main-album-utils.ts';
  import type { AlbumResponseDto } from '@immich/sdk';
  import { groupBy } from 'lodash-es';
  import { t } from 'svelte-i18n';

  const query = createQuery(() => getAllAlbumsQuery({ isMain: true }));

  type EventItem = { album: AlbumResponseDto; date: string };

  const items = $derived.by((): EventItem[] => {
    const albums = query.data ?? [];
    const meetings = albums.filter((album) => isMeetingAlbum(album));
    const series = groupBy(meetings, (album) => getSeriesPath(album));
    const events = albums
      .filter((album) => isEventAlbum(album) && !isMeetingAlbum(album))
      .map((album) => ({ album, date: getEventDate(album) }));
    const seriesItems = albums.flatMap((album) => {
      const seriesMeetings = album.folderPath ? series[album.folderPath] : undefined;
      if (!seriesMeetings) {
        return [];
      }

      const count = seriesMeetings.length;
      return [
        {
          album: { ...album, albumName: $t('series_album_name', { values: { name: album.albumName, count } }) },
          date:
            seriesMeetings
              .map((meeting) => getEventDate(meeting))
              .toSorted()
              .at(-1) ?? '',
        },
      ];
    });

    return [...events, ...seriesItems].toSorted(
      (a, b) => b.date.localeCompare(a.date) || a.album.albumName.localeCompare(b.album.albumName),
    );
  });

  const groups = $derived(
    Object.entries(groupBy(items, ({ date }) => date.slice(0, 4)))
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([year, yearItems]) => ({ id: `events-${year}`, name: year, albums: yearItems.map(({ album }) => album) })),
  );
</script>

{#if groups.length > 0}
  {#each groups as group (group.id)}
    <AlbumCardGroup albums={group.albums} {group} showDateRange showItemCount />
  {/each}
{:else if !query.isPending}
  <EmptyPlaceholder text={$t('no_events_message')} class="mx-auto mt-10" />
{/if}
