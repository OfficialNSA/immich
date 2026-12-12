<script lang="ts">
  import AlbumListItem from '#lib/components/asset-viewer/AlbumListItem.svelte';
  import { getAllAlbumsQuery } from '#lib/queries/album.query.ts';
  import { createQuery } from '#lib/queries/client.ts';
  import { compareMainAlbums, getMainAlbumPath, isMainAlbum } from '#lib/utils/main-album-utils.ts';
  import { normalizeSearchString } from '#lib/utils/string-utils.ts';
  import { type AlbumResponseDto } from '@immich/sdk';
  import { Button, Input, Modal, ModalBody } from '@immich/ui';
  import { mdiCalendarPlus } from '@mdi/js';
  import { t } from 'svelte-i18n';

  type Props = {
    count: number;
    onClose: (result?: { album?: AlbumResponseDto }) => void;
  };

  const { count, onClose }: Props = $props();

  const query = createQuery(() => getAllAlbumsQuery({ isMain: true }));

  let search = $state('');

  const albums = $derived.by(() => {
    const normalizedSearch = normalizeSearchString(search);
    return (query.data ?? [])
      .filter((album) => isMainAlbum(album))
      .sort(compareMainAlbums)
      .map((album) => ({ album, label: { ...album, albumName: getMainAlbumPath(album) } }))
      .filter(({ label }) => normalizeSearchString(label.albumName).includes(normalizedSearch));
  });
</script>

<Modal title={$t('move_to_main_album_count', { values: { count } })} {onClose} size="small">
  <ModalBody>
    <div class="mb-2 flex max-h-100 flex-col gap-2">
      <Input placeholder={$t('search')} bind:value={search} />
      <Button size="small" variant="ghost" leadingIcon={mdiCalendarPlus} onclick={() => onClose({})}>
        {$t('create_event')}
      </Button>
      <div class="immich-scrollbar overflow-y-auto">
        {#each albums as { album, label } (album.id)}
          <AlbumListItem
            album={label}
            selected={false}
            searchQuery={search}
            onAlbumClick={() => onClose({ album })}
            onMultiSelect={() => onClose({ album })}
          />
        {/each}
      </div>
    </div>
  </ModalBody>
</Modal>
