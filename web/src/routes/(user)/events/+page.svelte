<script lang="ts">
  import { scrollMemory } from '#lib/actions/scroll-memory.svelte.ts';
  import UserPageLayout from '#lib/components/layouts/UserPageLayout.svelte';
  import CreateEventButton from '#lib/components/main-albums/CreateEventButton.svelte';
  import EventsView from '#lib/components/main-albums/EventsView.svelte';
  import { Route } from '#lib/route.ts';
  import type { PageData } from './$types';

  interface Props {
    data: PageData;
  }

  let { data }: Props = $props();
</script>

<UserPageLayout title={data.meta.title} {@attach scrollMemory({ routeStartsWith: Route.events() })}>
  {#snippet buttons()}
    <CreateEventButton />
  {/snippet}

  <EventsView />
</UserPageLayout>
