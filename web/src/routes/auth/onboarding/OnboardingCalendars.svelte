<script lang="ts">
  import CalendarManager from '#lib/components/calendars/CalendarManager.svelte';
  import { t } from 'svelte-i18n';
</script>

<div class="flex flex-col gap-4">
  <p>{$t('onboarding_calendars_description')}</p>
  <CalendarManager />
</div>
