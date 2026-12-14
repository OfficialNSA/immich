<script lang="ts">
  import { clickOutside } from '#lib/actions/click-outside.ts';
  import type { ReviewSourceResponseDto } from '@immich/sdk';
  import { Button, Checkbox, Label, Text } from '@immich/ui';
  import { mdiFolderMultipleOutline } from '@mdi/js';
  import { t } from 'svelte-i18n';

  type Props = {
    sources: ReviewSourceResponseDto[];
    excluded: string[];
    onChange: (excluded: string[]) => void;
  };

  const { sources, excluded, onChange }: Props = $props();

  let isOpen = $state(false);

  const included = $derived(sources.filter(({ path }) => !excluded.includes(path)));
  const allIncluded = $derived(included.length === sources.length);

  const toggle = (path: string, checked: boolean) => {
    const next = checked ? excluded.filter((item) => item !== path) : [...excluded, path];
    onChange(next.filter((item) => sources.some((source) => source.path === item)));
  };

  const toId = (index: number) => `review-source-${index}`;
</script>

<div class="relative" {@attach clickOutside({ onOutclick: () => (isOpen = false), onEscape: () => (isOpen = false) })}>
  <Button
    size="small"
    variant={allIncluded ? 'ghost' : 'filled'}
    color={allIncluded ? 'secondary' : 'primary'}
    leadingIcon={mdiFolderMultipleOutline}
    onclick={() => (isOpen = !isOpen)}
    aria-expanded={isOpen}
  >
    {allIncluded
      ? $t('review_sources_all')
      : $t('review_sources_selected', { values: { count: included.length, total: sources.length } })}
  </Button>

  {#if isOpen}
    <div
      class="absolute end-0 top-full z-10 mt-2 flex w-80 flex-col gap-2 rounded-xl border border-gray-200 bg-light p-3 shadow-lg dark:border-gray-700"
    >
      <div class="flex items-center gap-2">
        <Checkbox
          id="review-source-all"
          size="tiny"
          checked={allIncluded}
          disabled={allIncluded}
          onCheckedChange={() => onChange([])}
        />
        <Label for="review-source-all" size="small">{$t('all')}</Label>
      </div>
      <hr class="border-gray-200 dark:border-gray-700" />
      {#each sources as source, index (source.path)}
        {@const checked = !excluded.includes(source.path)}
        <div class="flex items-center gap-2">
          <Checkbox
            id={toId(index)}
            size="tiny"
            {checked}
            disabled={checked && included.length === 1}
            onCheckedChange={(value) => toggle(source.path, value === true)}
          />
          <label for={toId(index)} class="flex min-w-0 grow cursor-pointer flex-col">
            <Text size="small" fontWeight="medium" class="truncate">{source.name}</Text>
            <Text size="tiny" color="muted" class="truncate" title={source.path}>
              {source.libraryName ?? $t('review_source_upload')} · {source.path}
            </Text>
          </label>
          <Text size="tiny" color="muted">{source.count}</Text>
        </div>
      {/each}
    </div>
  {/if}
</div>
