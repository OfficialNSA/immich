import { eventManager } from '#lib/managers/event-manager.svelte.ts';
import { setDuplicateGroups } from '#lib/queries/duplicate.query.ts';
import { ExecutorQueue } from '#lib/utils/executor-queue.ts';
import type { DuplicateResolveGroupDto, DuplicateResponseDto } from '@immich/sdk';
import { difference, differenceBy, partition } from 'lodash-es';
import { SvelteMap, SvelteSet } from 'svelte/reactivity';

export type DuplicateStackGroup = {
  duplicateId: string;
  assetIds: string[];
};

export type DuplicateActionResult = {
  ids: string[];
  undo?: () => Promise<boolean>;
};

type ProcessedGroup = {
  group: DuplicateResponseDto;
  index: number;
  markedIds?: string[];
};

type HistoryEntry = {
  groups: ProcessedGroup[];
  result: Promise<DuplicateActionResult | undefined>;
};

const MaxHistoryLength = 100;

const selectedIds = new SvelteSet<string>();
const keepAssetIds = new SvelteMap<string, string[]>();
const processedIds = new SvelteSet<string>();
const saveQueue = new ExecutorQueue({ concurrency: 2 });
let history = $state.raw<HistoryEntry[]>([]);
let isUndoing = $state(false);

eventManager.on({
  AuthLogout: () => {
    history = [];
  },
});

export class DuplicateReview {
  #getDuplicates: () => DuplicateResponseDto[];
  #rangeStartId = $state<string>();

  groups = $derived.by(() => this.#getDuplicates().filter(({ duplicateId }) => !processedIds.has(duplicateId)));
  selectedGroups = $derived(this.groups.filter(({ duplicateId }) => selectedIds.has(duplicateId)));

  constructor(getDuplicates: () => DuplicateResponseDto[]) {
    this.#getDuplicates = getDuplicates;
  }

  get isUndoing() {
    return isUndoing;
  }

  get canUndo() {
    return history.length > 0 && !isUndoing;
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

  async process(duplicateIds: string[], action: () => Promise<DuplicateActionResult>) {
    const groupsBefore = this.groups;
    for (const id of duplicateIds) {
      processedIds.add(id);
    }

    const groups = this.#toProcessedGroups(groupsBefore);
    const save = saveQueue.addTask(action);
    const entry: HistoryEntry = { groups, result: save.catch(() => undefined) };
    history = [...history, entry].slice(-MaxHistoryLength);

    let result: DuplicateActionResult = { ids: [] };
    try {
      result = await save;
    } finally {
      for (const id of result.ids) {
        selectedIds.delete(id);
        keepAssetIds.delete(id);
      }
      for (const id of difference(duplicateIds, result.ids)) {
        processedIds.delete(id);
      }
      if (!result.undo) {
        this.#forget(entry, result.ids.length > 0);
      }
    }
  }

  async undo() {
    const entry = history.at(-1);
    if (!entry || isUndoing) {
      return;
    }

    isUndoing = true;
    history = history.slice(0, -1);
    try {
      const result = await entry.result;
      if (!result?.undo) {
        return;
      }

      const isUndone = await result.undo();
      if (!isUndone) {
        history = [...history, entry];
        return;
      }

      const failedIds = difference(
        entry.groups.map(({ group }) => group.duplicateId),
        result.ids,
      );
      const groups = entry.groups.filter(({ group }) => !failedIds.includes(group.duplicateId));
      this.#bringBack(groups);
      return groups[0]?.group.duplicateId;
    } finally {
      isUndoing = false;
    }
  }

  #toProcessedGroups(groupsBefore: DuplicateResponseDto[]): ProcessedGroup[] {
    return groupsBefore
      .map((group, index) => ({ group, index, markedIds: keepAssetIds.get(group.duplicateId) }))
      .filter(({ group }) => processedIds.has(group.duplicateId));
  }

  #forget(entry: HistoryEntry, isPermanent: boolean) {
    const index = history.indexOf(entry);
    history = history.filter((other, otherIndex) => (isPermanent ? otherIndex > index : other !== entry));
  }

  #bringBack(processedGroups: ProcessedGroup[]) {
    const duplicates = differenceBy(
      this.#getDuplicates(),
      processedGroups.map(({ group }) => group),
      'duplicateId',
    );
    const visibleGroups = duplicates.filter(({ duplicateId }) => !processedIds.has(duplicateId));

    for (const { group, index, markedIds } of processedGroups) {
      const nextGroup = visibleGroups[index];
      duplicates.splice(nextGroup ? duplicates.indexOf(nextGroup) : duplicates.length, 0, group);
      visibleGroups.splice(index, 0, group);
      processedIds.delete(group.duplicateId);
      if (markedIds) {
        keepAssetIds.set(group.duplicateId, markedIds);
      }
    }

    setDuplicateGroups(duplicates);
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
