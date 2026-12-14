<script lang="ts">
  import BottomInfo from '#lib/components/shared-components/side-bar/BottomInfo.svelte';
  import Sidebar from '#lib/components/sidebar/Sidebar.svelte';
  import { authManager } from '#lib/managers/auth-manager.svelte.ts';
  import { createPreloadedQuery } from '#lib/queries/client.ts';
  import { getUserConfigQuery } from '#lib/queries/config-user.query.ts';
  import { Route } from '#lib/route.ts';
  import { albumsNavExpanded, mainAlbumsNavExpanded } from '#lib/stores/preferences.store.ts';
  import { NavbarGroup, NavbarItem } from '@immich/ui';
  import {
    mdiAccount,
    mdiAccountMultiple,
    mdiAccountMultipleOutline,
    mdiAccountOutline,
    mdiArchiveArrowDown,
    mdiArchiveArrowDownOutline,
    mdiCalendarMonth,
    mdiCalendarMonthOutline,
    mdiCards,
    mdiCardsOutline,
    mdiFolderMultipleImage,
    mdiFolderOutline,
    mdiHeart,
    mdiHeartOutline,
    mdiImageAlbum,
    mdiImageMultiple,
    mdiImageMultipleOutline,
    mdiInboxArrowDown,
    mdiInboxArrowDownOutline,
    mdiLink,
    mdiLock,
    mdiLockOutline,
    mdiMagnify,
    mdiMap,
    mdiMapOutline,
    mdiTagMultipleOutline,
    mdiToolbox,
    mdiToolboxOutline,
    mdiTrashCan,
    mdiTrashCanOutline,
    mdiUploadOutline,
  } from '@mdi/js';
  import { t } from 'svelte-i18n';
  import { fly } from 'svelte/transition';

  const query = createPreloadedQuery(getUserConfigQuery);
  const config = $derived(query.data);
</script>

<Sidebar ariaLabel={$t('primary')}>
  <NavbarItem
    title={$t('review')}
    href={Route.review()}
    icon={mdiInboxArrowDownOutline}
    activeIcon={mdiInboxArrowDown}
  />

  <NavbarItem
    title={$t('timeline')}
    href={Route.photos()}
    icon={mdiImageMultipleOutline}
    activeIcon={mdiImageMultiple}
  />

  <NavbarItem title={$t('explore')} href={Route.explore()} icon={mdiMagnify} />

  {#if config.map.enabled}
    <NavbarItem title={$t('map')} href={Route.map()} icon={mdiMapOutline} activeIcon={mdiMap} />
  {/if}

  {#if authManager.preferences.memories.enabled && authManager.preferences.memories.sidebarWeb}
    <NavbarItem title={$t('memories')} href={Route.memories()} icon={mdiCardsOutline} activeIcon={mdiCards} />
  {/if}

  {#if authManager.preferences.people.enabled && authManager.preferences.people.sidebarWeb}
    <NavbarItem title={$t('people')} href={Route.people()} icon={mdiAccountOutline} activeIcon={mdiAccount} />
  {/if}

  {#if authManager.preferences.sharedLinks.enabled && authManager.preferences.sharedLinks.sidebarWeb}
    <NavbarItem title={$t('shared_links')} href={Route.sharedLinks()} icon={mdiLink} />
  {/if}

  <NavbarItem
    title={$t('sharing')}
    href={Route.sharing()}
    icon={mdiAccountMultipleOutline}
    activeIcon={mdiAccountMultiple}
  />

  <NavbarGroup title={$t('library')} size="tiny" />

  <NavbarItem title={$t('favorites')} href={Route.favorites()} icon={mdiHeartOutline} activeIcon={mdiHeart} />

  <NavbarItem
    title={$t('albums')}
    href={Route.mainAlbums()}
    icon={{ icon: mdiImageAlbum, flipped: true }}
    isActive={() => false}
    bind:expanded={$albumsNavExpanded}
  >
    {#snippet items()}
      <div in:fly={{ y: -20 }}>
        <NavbarItem
          title={$t('main_albums')}
          href={Route.mainAlbums()}
          icon={mdiFolderMultipleImage}
          class="ps-8"
          bind:expanded={$mainAlbumsNavExpanded}
        >
          {#snippet items()}
            <NavbarItem
              title={$t('events')}
              href={Route.events()}
              icon={mdiCalendarMonthOutline}
              activeIcon={mdiCalendarMonth}
              class="ps-14"
            />
          {/snippet}
        </NavbarItem>
        <NavbarItem
          title={$t('secondary_albums')}
          href={Route.albums()}
          icon={mdiImageMultipleOutline}
          activeIcon={mdiImageMultiple}
          class="ps-8"
        />
      </div>
    {/snippet}
  </NavbarItem>

  {#if authManager.preferences.tags.enabled && authManager.preferences.tags.sidebarWeb}
    <NavbarItem title={$t('tags')} href={Route.tags()} icon={{ icon: mdiTagMultipleOutline, flipped: true }} />
  {/if}

  {#if authManager.preferences.recentlyAdded.sidebarWeb}
    <NavbarItem
      title={$t('recently_added')}
      href={Route.recentlyAdded()}
      icon={{ icon: mdiUploadOutline, flipped: true }}
    />
  {/if}

  {#if authManager.preferences.folders.enabled && authManager.preferences.folders.sidebarWeb}
    <NavbarItem title={$t('folders')} href={Route.folders()} icon={{ icon: mdiFolderOutline, flipped: true }} />
  {/if}

  <NavbarItem title={$t('utilities')} href={Route.utilities()} icon={mdiToolboxOutline} activeIcon={mdiToolbox} />

  <NavbarItem
    title={$t('archive')}
    href={Route.archive()}
    icon={mdiArchiveArrowDownOutline}
    activeIcon={mdiArchiveArrowDown}
  />

  <NavbarItem title={$t('locked_folder')} href={Route.locked()} icon={mdiLockOutline} activeIcon={mdiLock} />

  {#if config.trash.enabled}
    <NavbarItem title={$t('trash')} href={Route.trash()} icon={mdiTrashCanOutline} activeIcon={mdiTrashCan} />
  {/if}

  <BottomInfo />
</Sidebar>
