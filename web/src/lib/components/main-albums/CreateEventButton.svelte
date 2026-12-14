<script lang="ts">
  import { authManager } from '#lib/managers/auth-manager.svelte.ts';
  import EventCreateModal from '#lib/modals/EventCreateModal.svelte';
  import { Button, modalManager } from '@immich/ui';
  import { mdiCalendarPlus } from '@mdi/js';
  import { t } from 'svelte-i18n';
</script>

{#if authManager.user.isAdmin}
  <Button
    size="small"
    variant="ghost"
    color="secondary"
    leadingIcon={mdiCalendarPlus}
    onclick={() => modalManager.show(EventCreateModal, {})}
  >
    {$t('create_event')}
  </Button>
{/if}
