<script lang="ts">
  import { authManager } from '#lib/managers/auth-manager.svelte.ts';
  import { createQuery, executeMutation } from '#lib/queries/client.ts';
  import { createLibraryMutation, getAllLibrariesQuery, scanLibraryMutation } from '#lib/queries/library.query.ts';
  import { Button, Field, HelperText, Input, Text } from '@immich/ui';
  import { mdiFolderPlusOutline } from '@mdi/js';
  import { t } from 'svelte-i18n';

  const query = createQuery(getAllLibrariesQuery);
  const libraries = $derived(query.data ?? []);

  let importPath = $state('');
  let name = $state('');
  let busy = $state(false);

  const handleAdd = async () => {
    busy = true;
    try {
      const path = importPath.trim();
      await executeMutation(
        createLibraryMutation,
        [{ createLibraryDto: { ownerId: authManager.user.id, name: name.trim() || path, importPaths: [path] } }],
        {
          onSuccess: (library) => {
            importPath = '';
            name = '';
            void executeMutation(scanLibraryMutation, [{ id: library.id }]);
          },
        },
      );
    } finally {
      busy = false;
    }
  };
</script>

<div class="flex flex-col gap-4">
  <p>{$t('onboarding_sources_description')}</p>

  {#if libraries.length > 0}
    <ul class="flex flex-col gap-2">
      {#each libraries as library (library.id)}
        <li class="rounded-xl border border-gray-200 p-3 dark:border-gray-700">
          <Text fontWeight="medium">{library.name}</Text>
          <Text size="tiny" color="muted" class="font-mono">{library.importPaths.join(', ')}</Text>
        </li>
      {/each}
    </ul>
  {/if}

  <div class="flex flex-col gap-3 rounded-xl bg-subtle p-3">
    <Field label={$t('onboarding_sources_path')} required>
      <Input bind:value={importPath} placeholder="/mnt/photos" />
      <HelperText>{$t('onboarding_sources_path_description')}</HelperText>
    </Field>
    <Field label={$t('name')}>
      <Input bind:value={name} />
    </Field>
    <div class="flex justify-end">
      <Button
        size="small"
        leadingIcon={mdiFolderPlusOutline}
        disabled={!importPath.trimStart().startsWith('/') || busy}
        loading={busy}
        onclick={handleAdd}
      >
        {$t('onboarding_sources_add')}
      </Button>
    </div>
  </div>
</div>
