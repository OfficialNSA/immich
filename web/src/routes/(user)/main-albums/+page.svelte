<script lang="ts">
  import { scrollMemory } from '#lib/actions/scroll-memory.svelte.ts';
  import UserPageLayout from '#lib/components/layouts/UserPageLayout.svelte';
  import CreateEventButton from '#lib/components/main-albums/CreateEventButton.svelte';
  import MainAlbumsView from '#lib/components/main-albums/MainAlbumsView.svelte';
  import { Route } from '#lib/route.ts';
  import type { PageData } from './$types';

  interface Props {
    data: PageData;
  }

  let { data }: Props = $props();
</script>

<UserPageLayout title={data.meta.title} {@attach scrollMemory({ routeStartsWith: Route.mainAlbums() })}>
  {#snippet buttons()}
    <CreateEventButton />
  {/snippet}

  <MainAlbumsView />
</UserPageLayout>
