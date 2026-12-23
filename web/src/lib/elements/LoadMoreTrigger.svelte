<script lang="ts">
  import type { Attachment } from 'svelte/attachments';

  interface Props {
    onVisible: () => void;
  }

  let { onVisible }: Props = $props();

  const observeVisibility: Attachment<HTMLElement> = (element) => {
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        onVisible();
      }
    });
    observer.observe(element);
    return () => observer.disconnect();
  };
</script>

<div class="h-8" {@attach observeVisibility}></div>
