<script lang="ts">
  import { getAssetInfoQuery } from '#lib/queries/asset.query.ts';
  import { createQuery } from '#lib/queries/client.ts';
  import { locale } from '#lib/stores/preferences.store.ts';
  import { getAssetMediaUrl, getAssetPlaybackUrl } from '#lib/utils.ts';
  import { AssetMediaSize, AssetTypeEnum } from '@immich/sdk';
  import { Icon, IconButton, Text } from '@immich/ui';
  import { mdiCheckCircle, mdiChevronLeft, mdiChevronRight, mdiClose } from '@mdi/js';
  import { DateTime } from 'luxon';
  import { t } from 'svelte-i18n';

  type Props = {
    assetIds: string[];
    assetId: string;
    title: string;
    isSelected: (id: string) => boolean;
    onToggle: (id: string) => void;
    onNavigate: (id: string) => void;
    onClose: () => void;
  };

  const { assetIds, assetId, title, isSelected, onToggle, onNavigate, onClose }: Props = $props();

  const index = $derived(assetIds.indexOf(assetId));
  const selected = $derived(isSelected(assetId));
  const infoQuery = createQuery(() => getAssetInfoQuery({ id: assetId }));
  const info = $derived(infoQuery.data?.id === assetId ? infoQuery.data : undefined);
  const isVideo = $derived(info?.type === AssetTypeEnum.Video);

  const takenAt = $derived(
    info
      ? DateTime.fromISO(info.localDateTime, { zone: 'utc' })
          .setLocale($locale)
          .toLocaleString(DateTime.DATETIME_MED_WITH_WEEKDAY)
      : '',
  );

  const go = (offset: number) => {
    const next = assetIds[index + offset];
    if (next) {
      onNavigate(next);
    }
  };

  const onkeydown = (event: KeyboardEvent) => {
    const actions: Record<string, () => void> = {
      Escape: onClose,
      ArrowLeft: () => go(-1),
      ArrowRight: () => go(1),
      ' ': () => onToggle(assetId),
    };
    const action = actions[event.key];
    if (!action) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    action();
  };
</script>

<svelte:window onkeydowncapture={onkeydown} />

<div class="fixed inset-0 z-1000 flex flex-col bg-black/95 text-white" role="dialog" aria-label={title}>
  <div class="flex items-center gap-3 p-3">
    <IconButton
      icon={mdiClose}
      variant="ghost"
      color="secondary"
      shape="round"
      aria-label={$t('close')}
      onclick={onClose}
      class="text-white"
    />
    <div class="flex min-w-0 grow flex-col">
      <Text fontWeight="semi-bold" class="truncate text-white">{title}</Text>
      <Text size="tiny" class="truncate text-white/70">
        {index + 1} / {assetIds.length}
        {#if info}
          · {takenAt} · {info.originalFileName}
        {/if}
      </Text>
    </div>
    <button
      type="button"
      role="checkbox"
      aria-checked={selected}
      class="flex items-center gap-2 rounded-full px-3 py-1.5 hover:bg-white/10"
      onclick={() => onToggle(assetId)}
    >
      {#if selected}
        <div class="rounded-full bg-[#D9DCEF] dark:bg-[#232932]">
          <Icon icon={mdiCheckCircle} size="24" class="text-primary" />
        </div>
      {:else}
        <Icon icon={mdiCheckCircle} size="24" class="text-white/60" />
      {/if}
      <span class="text-sm">{selected ? $t('selected') : $t('review_preview_not_selected')}</span>
    </button>
  </div>

  <div class="relative flex min-h-0 grow items-center justify-center px-14 pb-6">
    {#key assetId}
      {#if isVideo}
        <video
          src={getAssetPlaybackUrl({ id: assetId })}
          poster={getAssetMediaUrl({ id: assetId, size: AssetMediaSize.Preview })}
          controls
          autoplay
          class="max-h-full max-w-full"
        >
          <track kind="captions" />
        </video>
      {:else}
        <img
          src={getAssetMediaUrl({ id: assetId, size: AssetMediaSize.Preview })}
          alt={info?.originalFileName ?? ''}
          class={['max-h-full max-w-full object-contain transition-opacity', !selected && 'opacity-50']}
        />
      {/if}
    {/key}

    {#if index > 0}
      <div class="absolute start-2 top-1/2 -translate-y-1/2">
        <IconButton
          icon={mdiChevronLeft}
          variant="ghost"
          color="secondary"
          shape="round"
          size="large"
          aria-label={$t('previous')}
          onclick={() => go(-1)}
          class="text-white"
        />
      </div>
    {/if}
    {#if index < assetIds.length - 1}
      <div class="absolute end-2 top-1/2 -translate-y-1/2">
        <IconButton
          icon={mdiChevronRight}
          variant="ghost"
          color="secondary"
          shape="round"
          size="large"
          aria-label={$t('next')}
          onclick={() => go(1)}
          class="text-white"
        />
      </div>
    {/if}
  </div>
</div>
