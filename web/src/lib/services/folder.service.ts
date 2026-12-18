import { executeMutation } from '#lib/queries/client.ts';
import { excludeFolderMutation, includeFolderMutation } from '#lib/queries/view.query.ts';
import type { TreeNode } from '#lib/utils/tree-utils.ts';
import { type ActionItem } from '@immich/ui';
import { mdiEyeOffOutline, mdiEyeOutline } from '@mdi/js';
import type { MessageFormatter } from 'svelte-i18n';
import { refreshAll } from '$app/navigation';

export const getFolderActions = ($t: MessageFormatter, folder: TreeNode) => {
  const Exclude: ActionItem = {
    title: $t('folder_exclude'),
    icon: mdiEyeOffOutline,
    $if: () => !folder.isExcluded,
    onAction: () => handleExcludeFolder($t, folder),
  };

  const Include: ActionItem = {
    title: $t('folder_include'),
    icon: mdiEyeOutline,
    $if: () => folder.isExcluded,
    onAction: () => handleIncludeFolder(folder),
  };

  return { Exclude, Include };
};

const handleExcludeFolder = ($t: MessageFormatter, folder: TreeNode) =>
  executeMutation(() => excludeFolderMutation(), [{ folderExclusionDto: { path: folder.path } }], {
    confirm: {
      title: $t('folder_exclude'),
      prompt: $t('folder_exclude_confirmation', { values: { folder: folder.value } }),
      confirmText: $t('folder_exclude'),
      confirmColor: 'primary',
    },
    onSuccess: () => void refreshAll(),
  });

const handleIncludeFolder = (folder: TreeNode) =>
  executeMutation(() => includeFolderMutation(), [{ folderExclusionDto: { path: folder.path } }], {
    onSuccess: () => void refreshAll(),
  });
