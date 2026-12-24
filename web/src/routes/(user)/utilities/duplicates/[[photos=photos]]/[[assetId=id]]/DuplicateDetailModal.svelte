<script lang="ts">
  import type { DuplicateResponseDto } from '@immich/sdk';
  import { Modal, ModalBody } from '@immich/ui';
  import { t } from 'svelte-i18n';
  import DuplicatesCompareControl from './DuplicatesCompareControl.svelte';
  import type { DuplicateReview } from './duplicate-review.svelte.ts';

  interface Props {
    group: DuplicateResponseDto;
    review: DuplicateReview;
    showMore: boolean;
    areShortcutsEnabled: boolean;
    onResolve: () => void;
    onTrashAll: () => void;
    onKeepAll: () => void;
    onStack: () => void;
    onViewSimilar?: () => void;
    onClose: () => void;
  }

  let { showMore = $bindable(), onClose, ...controlProps }: Props = $props();
</script>

<Modal title={$t('duplicates')} size="giant" closeOnBackdropClick {onClose}>
  <ModalBody>
    <DuplicatesCompareControl {...controlProps} bind:showMore />
  </ModalBody>
</Modal>
