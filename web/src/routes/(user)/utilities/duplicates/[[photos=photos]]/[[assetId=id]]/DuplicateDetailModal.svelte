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
    onResolve: () => void;
    onStack: () => void;
    onClose: () => void;
  }

  let { group, review, showMore = $bindable(), onResolve, onStack, onClose }: Props = $props();
</script>

<Modal title={$t('duplicates')} size="giant" closeOnBackdropClick {onClose}>
  <ModalBody>
    <DuplicatesCompareControl {group} {review} bind:showMore {onResolve} {onStack} />
  </ModalBody>
</Modal>
