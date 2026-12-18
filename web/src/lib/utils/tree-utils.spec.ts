import { TreeNode } from '#lib/utils/tree-utils.ts';

describe('TreeNode', () => {
  describe('fromPaths', () => {
    it('should mark excluded folders without assets', () => {
      const root = TreeNode.fromPaths(['/photos/2024'], ['/photos/junk']);

      const junk = root.traverse('/photos/junk');
      expect(junk.path).toBe('/photos/junk');
      expect(junk.isExcluded).toBe(true);
      expect(junk.hasAssets).toBe(false);
      expect(root.traverse('/photos/2024').isExcluded).toBe(false);
    });
  });

  describe('collapse', () => {
    it('should keep an excluded folder with a single excluded subfolder', () => {
      const root = TreeNode.fromPaths(['/photos/2024'], ['/photos/junk', '/photos/junk/old']);
      root.collapse();

      const junk = root.traverse('/photos/junk');
      expect(junk.isExcluded).toBe(true);
      expect(junk.children.map(({ value }) => value)).toEqual(['old']);
    });
  });
});
