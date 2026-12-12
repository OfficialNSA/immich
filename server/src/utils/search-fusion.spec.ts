import { describe, expect, it } from 'vitest';
import { fuseRankings } from 'src/utils/search-fusion.js';

describe(fuseRankings.name, () => {
  it('should keep a single ranking in order', () => {
    expect(fuseRankings([['a', 'b', 'c']])).toEqual(['a', 'b', 'c']);
  });

  it('should rank items found by both rankings first', () => {
    expect(
      fuseRankings([
        ['a', 'b', 'c'],
        ['c', 'd'],
      ]),
    ).toEqual(['c', 'a', 'b', 'd']);
  });

  it('should handle empty rankings', () => {
    expect(fuseRankings([[], ['a']])).toEqual(['a']);
    expect(fuseRankings([])).toEqual([]);
  });
});
