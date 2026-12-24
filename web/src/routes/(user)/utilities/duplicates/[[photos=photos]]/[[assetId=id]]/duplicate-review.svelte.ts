import { ExecutorQueue } from '#lib/utils/executor-queue.ts';
import type { DuplicateResolveGroupDto, DuplicateResponseDto } from '@immich/sdk';
import { difference, partition } from 'lodash-es';
import { SvelteMap, SvelteSet } from 'svelte/reactivity';

export type DuplicateStackGroup = {
  duplicateId: string;
  assetIds: string[];
};

const selectedIds = new SvelteSet<string>();
const keepAssetIds = new SvelteMap<string, string[]>();
const processedIds = new SvelteSet<string>();
const saveQueue = new ExecutorQueue({ concurrency: 2 });

export class DuplicateReview {
  #getDuplicates: () => DuplicateResponseDto[];
  #rangeStartId = $state<string>();

  groups = $derived.by(() => this.#getDuplicates().filter(({ duplicateId }) => !processedIds.has(duplicateId)));
  selectedGroups = $derived(this.groups.filter(({ duplicateId }) => selectedIds.has(duplicateId)));

  constructor(getDuplicates: () => DuplicateResponseDto[]) {
    this.#getDuplicates = getDuplicates;
  }

  isSelected(duplicateId: string) {
    return selectedIds.has(duplicateId);
  }

  toggleSelected(duplicateId: string) {
    this.#setSelected([duplicateId], !this.isSelected(duplicateId));
    this.#rangeStartId = duplicateId;
  }

  toggleRange(endId: string) {
    this.#setSelected(this.getRange(endId), !this.isSelected(endId));
    this.#rangeStartId = endId;
  }

  getRange(endId: string) {
    const ids = this.groups.map(({ duplicateId }) => duplicateId);
    const endIndex = ids.indexOf(endId);
    const startIndex = this.#rangeStartId === undefined ? -1 : ids.indexOf(this.#rangeStartId);
    if (startIndex === -1 || endIndex === -1) {
      return [endId];
    }
    return ids.slice(Math.min(startIndex, endIndex), Math.max(startIndex, endIndex) + 1);
  }

  selectAll() {
    this.#setSelected(
      this.groups.map(({ duplicateId }) => duplicateId),
      true,
    );
    this.#rangeStartId = undefined;
  }

  clearSelection() {
    selectedIds.clear();
    this.#rangeStartId = undefined;
  }

  getKeepAssetIds({ duplicateId, suggestedKeepAssetIds, assets }: DuplicateResponseDto) {
    const markedIds = keepAssetIds.get(duplicateId);
    if (markedIds) {
      return markedIds;
    }
    return suggestedKeepAssetIds.length > 0 ? suggestedKeepAssetIds : assets.slice(0, 1).map(({ id }) => id);
  }

  setKeepAssetIds({ duplicateId }: DuplicateResponseDto, assetIds: string[]) {
    keepAssetIds.set(duplicateId, assetIds);
  }

  toggleKeep(group: DuplicateResponseDto, assetId: string) {
    const keepIds = this.getKeepAssetIds(group);
    this.setKeepAssetIds(
      group,
      keepIds.includes(assetId) ? keepIds.filter((id) => id !== assetId) : [...keepIds, assetId],
    );
  }

  toResolveGroup(group: DuplicateResponseDto): DuplicateResolveGroupDto {
    const { keepIds, otherIds } = this.#splitAssetIds(group);
    return { duplicateId: group.duplicateId, keepAssetIds: keepIds, trashAssetIds: otherIds };
  }

  toStackGroup(group: DuplicateResponseDto): DuplicateStackGroup {
    const { keepIds, otherIds } = this.#splitAssetIds(group);
    return { duplicateId: group.duplicateId, assetIds: [...keepIds, ...otherIds] };
  }

  async process(duplicateIds: string[], action: () => Promise<string[]>) {
    for (const id of duplicateIds) {
      processedIds.add(id);
    }

    let succeededIds: string[] = [];
    try {
      succeededIds = await saveQueue.addTask(action);
    } finally {
      for (const id of succeededIds) {
        selectedIds.delete(id);
        keepAssetIds.delete(id);
      }
      for (const id of difference(duplicateIds, succeededIds)) {
        processedIds.delete(id);
      }
    }
  }

  #setSelected(duplicateIds: string[], isSelected: boolean) {
    for (const id of duplicateIds) {
      if (isSelected) {
        selectedIds.add(id);
      } else {
        selectedIds.delete(id);
      }
    }
  }

  #splitAssetIds(group: DuplicateResponseDto) {
    const markedIds = this.getKeepAssetIds(group);
    const assetIds = group.assets.map(({ id }) => id);
    const [keepIds, otherIds] = partition(assetIds, (id) => markedIds.includes(id));
    return { keepIds, otherIds };
  }
}
