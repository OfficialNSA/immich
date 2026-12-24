<script lang="ts">
  import { getAlbumsByAssetQuery } from '#lib/queries/album.query.ts';
  import { queryClient } from '#lib/queries/client.ts';
  import { getAssetMediaUrl } from '#lib/utils.ts';
  import type { DuplicateResponseDto } from '@immich/sdk';

  interface Props {
    groups: DuplicateResponseDto[];
  }

  let { groups }: Props = $props();

  const assetIds = $derived(groups.flatMap(({ assets }) => assets.map(({ id }) => id)));

  $effect(() => {
    for (const id of assetIds) {
      void queryClient.prefetchQuery(getAlbumsByAssetQuery(id));
    }
  });
</script>

<div hidden>
  {#each assetIds as id (id)}
    <img src={getAssetMediaUrl({ id })} alt="" fetchpriority="low" />
  {/each}
</div>
