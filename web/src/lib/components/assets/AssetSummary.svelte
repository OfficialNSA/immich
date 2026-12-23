<script lang="ts">
  import { locale } from '#lib/stores/preferences.store.ts';
  import { getAssetMediaUrl } from '#lib/utils.ts';
  import { getAssetResolution, getFileSize } from '#lib/utils/asset-utils.ts';
  import { getDateTime } from '#lib/utils/duplicate-utils.ts';
  import { getAltText } from '#lib/utils/thumbnail-util.ts';
  import { toTimelineAsset } from '#lib/utils/timeline-util.ts';
  import type { AssetResponseDto } from '@immich/sdk';
  import { Icon } from '@immich/ui';
  import { mdiCalendar, mdiFolderOutline } from '@mdi/js';
  import { DateTime } from 'luxon';
  import type { Snippet } from 'svelte';
  import { t } from 'svelte-i18n';

  interface Props {
    asset: AssetResponseDto;
    imageClass?: string;
    badge?: Snippet;
  }

  let { asset, imageClass = '', badge }: Props = $props();

  const folder = $derived(asset.originalPath.slice(0, asset.originalPath.lastIndexOf('/')) || '/');
  const date = $derived(getDateTime(asset).toLocaleString(DateTime.DATETIME_MED, { locale: $locale }));
</script>

<span class="flex w-48 flex-col gap-2">
  <span
    class="relative block h-36 w-48 overflow-hidden rounded-xl bg-gray-200 transition dark:bg-gray-900 {imageClass}"
  >
    <img
      src={getAssetMediaUrl({ id: asset.id })}
      alt={$getAltText(toTimelineAsset(asset))}
      loading="lazy"
      draggable="false"
      class="size-full object-contain"
    />
    {@render badge?.()}
  </span>
  <span class="flex flex-col gap-1 px-0.5 text-xs/tight">
    <span class="truncate font-medium">{asset.originalFileName}</span>
    <span class="flex items-center gap-1 text-gray-600 dark:text-gray-300">
      <Icon icon={mdiCalendar} size="12" class="shrink-0" aria-label={$t('date')} />
      <span class="truncate">{date}</span>
    </span>
    <span class="flex h-[2lh] items-start gap-1 text-gray-600 dark:text-gray-300">
      <Icon icon={mdiFolderOutline} size="12" class="mt-px shrink-0" aria-label={$t('path')} />
      <span class="line-clamp-2 break-all">{folder}</span>
    </span>
    <span class="truncate text-gray-500 dark:text-gray-400">
      {getFileSize(asset)} · {getAssetResolution(asset) || $t('unknown')}
    </span>
  </span>
</span>
