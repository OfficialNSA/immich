<script lang="ts">
  import { createAlbumMutation } from '#lib/queries/album.query.ts';
  import { executeMutation } from '#lib/queries/client.ts';
  import { Route } from '#lib/route.ts';
  import { Field, FormModal, Input } from '@immich/ui';
  import { mdiCalendarPlus } from '@mdi/js';
  import { DateTime } from 'luxon';
  import { t } from 'svelte-i18n';
  import { goto } from '$app/navigation';

  type Props = {
    assetIds?: string[];
    onClose: () => void;
  };

  const { assetIds = [], onClose }: Props = $props();

  let albumName = $state('');
  let eventDate = $state(DateTime.now().toISODate() ?? '');

  const onSubmit = async () => {
    await executeMutation(createAlbumMutation, [{ createAlbumDto: { albumName, eventDate, assetIds } }], {
      onSuccess: (album) => {
        onClose();
        void goto(Route.viewAlbum(album));
      },
    });
  };
</script>

<FormModal
  icon={mdiCalendarPlus}
  title={$t('create_event')}
  submitText={$t('create')}
  size="small"
  disabled={!eventDate}
  {onClose}
  {onSubmit}
>
  <div class="flex flex-col gap-4">
    <Field label={$t('date')} required>
      <Input type="date" bind:value={eventDate} />
    </Field>
    <Field label={$t('name')}>
      <Input bind:value={albumName} />
    </Field>
  </div>
</FormModal>
