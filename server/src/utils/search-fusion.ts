const RECIPROCAL_RANK_CONSTANT = 60;

export const fuseRankings = (rankings: string[][], constant = RECIPROCAL_RANK_CONSTANT): string[] => {
  const scores = new Map<string, number>();
  for (const ranking of rankings) {
    for (const [index, id] of ranking.entries()) {
      scores.set(id, (scores.get(id) ?? 0) + 1 / (constant + index + 1));
    }
  }

  return scores
    .entries()
    .toArray()
    .toSorted(([, a], [, b]) => b - a)
    .map(([id]) => id);
};
