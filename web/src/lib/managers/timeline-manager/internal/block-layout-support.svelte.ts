import type { TimelineManager } from '../timeline-manager.svelte';
import type { TimelineMonth } from '../timeline-month.svelte';

export const BLOCK_GAP = 4;
export const BLOCK_MONTH_LINE = 28;
export const BLOCK_DAY_LINE = 24;

export type BlockGeometry = {
  columns: number;
  size: number;
  step: number;
};

export const getBlockGeometry = (timelineManager: TimelineManager): BlockGeometry => {
  const width = timelineManager.viewportWidth;
  const columns = Math.max(1, Math.floor((width + BLOCK_GAP) / (timelineManager.rowHeight + BLOCK_GAP)));
  const size = Math.max(1, (width - (columns - 1) * BLOCK_GAP) / columns);
  return { columns, size, step: size + BLOCK_GAP };
};

const getDayStartRows = (month: TimelineMonth, start: number, columns: number) => {
  if (!month.isLoaded) {
    return;
  }

  const rows = new Set<number>();
  let index = start;
  for (const timelineDay of month.timelineDays) {
    if (timelineDay.viewerAssets.length > 0) {
      rows.add(Math.floor(index / columns));
    }
    index += timelineDay.viewerAssets.length;
  }

  return rows;
};

const getRowTops = (
  month: TimelineMonth,
  start: number,
  hasNextMonth: boolean,
  { columns, step }: BlockGeometry,
): { rowTops: Map<number, number>; height: number; firstRow: number } => {
  const count = month.assetsCount;
  const rowTops = new Map<number, number>();
  const firstRow = Math.floor(start / columns);
  if (count === 0) {
    return { rowTops, height: 0, firstRow };
  }

  const end = start + count;
  const lastRow = Math.floor((end - 1) / columns);
  const startsInSharedRow = start % columns !== 0;
  const nextStartsInLastRow = hasNextMonth && end % columns !== 0;
  const dayStartRows = getDayStartRows(month, start, columns);

  if (startsInSharedRow) {
    rowTops.set(firstRow, -step);
  }

  let height = 0;
  for (let row = startsInSharedRow ? firstRow + 1 : firstRow; row <= lastRow; row++) {
    const monthStarts = (row === firstRow && !startsInSharedRow) || (row === lastRow && nextStartsInLastRow);
    const dayStarts = dayStartRows ? dayStartRows.has(row) : true;
    let strip = 0;
    if (monthStarts) {
      strip = BLOCK_MONTH_LINE + BLOCK_DAY_LINE;
    } else if (dayStarts) {
      strip = BLOCK_DAY_LINE;
    }

    rowTops.set(row, height + strip);
    height += strip + step;
  }

  return { rowTops, height, firstRow };
};

const layoutMonth = (
  month: TimelineMonth,
  start: number,
  hasNextMonth: boolean,
  geometry: BlockGeometry,
  noDefer: boolean,
) => {
  const { rowTops, height, firstRow } = getRowTops(month, start, hasNextMonth, geometry);
  const { columns, step, size } = geometry;
  month.blockStart = start;
  month.blockLabel =
    month.assetsCount > 0
      ? {
          top: (rowTops.get(firstRow) ?? 0) - BLOCK_MONTH_LINE - BLOCK_DAY_LINE,
          left: (start % columns) * step,
          width: Math.min(month.assetsCount, columns - (start % columns)) * step - BLOCK_GAP,
        }
      : undefined;

  if (month.isLoaded) {
    let index = start;
    for (const timelineDay of month.timelineDays) {
      const dayFirstRow = Math.floor(index / columns);
      timelineDay.layoutBlock(index, columns, size, BLOCK_GAP, rowTops, noDefer);
      timelineDay.row = dayFirstRow;
      timelineDay.col = index % columns;
      timelineDay.start = 0;
      timelineDay.top = rowTops.get(dayFirstRow) ?? 0;
      index += timelineDay.viewerAssets.length;
    }
  }

  month.height = height;
  month.isHeightActual = month.isLoaded;
};

export const updateBlockGeometry = (timelineManager: TimelineManager, month: TimelineMonth, noDefer: boolean) => {
  const geometry = getBlockGeometry(timelineManager);
  const months = timelineManager.months;
  const position = months.indexOf(month);
  if (position === -1) {
    return;
  }

  let start = 0;
  for (let i = 0; i < position; i++) {
    start += months[i].assetsCount;
  }

  layoutMonth(month, start, position < months.length - 1, geometry, noDefer);

  let next = start + month.assetsCount;
  for (let i = position + 1; i < months.length; i++) {
    const following = months[i];
    if (following.blockStart === next) {
      break;
    }

    layoutMonth(following, next, i < months.length - 1, geometry, noDefer);
    next += following.assetsCount;
  }
};
