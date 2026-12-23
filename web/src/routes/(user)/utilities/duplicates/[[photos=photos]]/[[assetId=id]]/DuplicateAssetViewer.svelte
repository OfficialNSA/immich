<script lang="ts">
  import Portal from '#lib/elements/Portal.svelte';
  import { assetViewerManager } from '#lib/managers/asset-viewer-manager.svelte.ts';
  import { handlePromiseError } from '#lib/utils.ts';
  import { getNextAsset, getPreviousAsset, navigateToAsset } from '#lib/utils/asset-utils.ts';
  import { navigate } from '#lib/utils/navigation.ts';
  import type { AssetResponseDto } from '@immich/sdk';

  interface Props {
    assets: AssetResponseDto[];
  }

  let { assets }: Props = $props();

  const assetCursor = $derived({
    current: assetViewerManager.asset!,
    nextAsset: getNextAsset(assets, assetViewerManager.asset),
    previousAsset: getPreviousAsset(assets, assetViewerManager.asset),
  });

  const onRandom = async () => {
    if (assets.length === 0) {
      return;
    }
    const asset = assets[Math.floor(Math.random() * assets.length)];
    await navigateToAsset(asset);
    return { id: asset.id };
  };

  const onClose = () => {
    assetViewerManager.showAssetViewer(false);
    handlePromiseError(navigate({ targetRoute: 'current', assetId: null }));
  };
</script>

{#await import('#lib/components/asset-viewer/AssetViewer.svelte') then { default: AssetViewer }}
  <Portal target="body">
    <AssetViewer cursor={assetCursor} showNavigation={assets.length > 1} {onRandom} {onClose} />
  </Portal>
{/await}
