<script lang="ts">
  import { createQuery } from '#lib/queries/client.ts';
  import { getAssetCaptionQuery } from '#lib/queries/review.query.ts';
  import type { AssetResponseDto } from '@immich/sdk';
  import { Icon, Text } from '@immich/ui';
  import { mdiTextBoxOutline } from '@mdi/js';
  import { t } from 'svelte-i18n';

  type Props = {
    asset: AssetResponseDto;
  };

  const { asset }: Props = $props();

  const query = createQuery(() => getAssetCaptionQuery(asset.id));
  const caption = $derived(query.data?.caption);
</script>

{#if caption}
  <section class="flex gap-3 px-4 pb-2" title={$t('image_caption')}>
    <Icon icon={mdiTextBoxOutline} size="20" class="mt-0.5 shrink-0 text-gray-500" />
    <Text size="small" color="muted">{caption}</Text>
  </section>
{/if}
