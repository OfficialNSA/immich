import {
  buildEventFolder,
  buildRenamedFolder,
  describeMainFolder,
  getMainFolderPaths,
  getMainFolders,
  parseEventName,
} from 'src/utils/main-folder.js';

const root = '/data/library';
const noLabels = new Set<string>();

describe('main folders', () => {
  describe('describeMainFolder', () => {
    it('should parse a named event folder', () => {
      expect(describeMainFolder('2014/2014-08-05 PR_Bundescamp')).toEqual({
        folderPath: '2014/2014-08-05 PR_Bundescamp',
        albumName: '2014-08-05 PR_Bundescamp',
        event: { date: '2014-08-05', name: 'PR_Bundescamp' },
      });
    });

    it('should use the date for an unnamed event folder', () => {
      expect(describeMainFolder('2014/2014-02-24')).toEqual({
        folderPath: '2014/2014-02-24',
        albumName: '2014-02-24',
        event: { date: '2014-02-24', name: '' },
      });
    });

    it('should not treat a date outside of its year folder as an event', () => {
      expect(describeMainFolder('2014/2015-02-24 Trip').event).toBeNull();
    });

    it('should name other folders after their last segment', () => {
      expect(describeMainFolder('2026/family/kids')).toEqual({
        folderPath: '2026/family/kids',
        albumName: 'kids',
        event: null,
      });
    });

    it('should name the inbox and the root folder', () => {
      expect(describeMainFolder('staging').albumName).toBe('Inbox');
      expect(describeMainFolder('.').albumName).toBe('Bibliothek');
    });
  });

  describe('getMainFolderPaths', () => {
    it('should include every parent below the year folder', () => {
      expect(getMainFolderPaths('2026/family/kids')).toEqual(['2026/family', '2026/family/kids']);
    });

    it('should only use the year folder for files directly inside it', () => {
      expect(getMainFolderPaths('2026')).toEqual(['2026']);
      expect(getMainFolderPaths('2014/2014-08-05 Camp')).toEqual(['2014/2014-08-05 Camp']);
    });

    it('should include the inbox for nested inbox folders', () => {
      expect(getMainFolderPaths('staging/Camera')).toEqual(['staging', 'staging/Camera']);
    });

    it('should use the root folder for files at the top', () => {
      expect(getMainFolderPaths('.')).toEqual(['.']);
    });
  });

  describe('getMainFolders', () => {
    it('should resolve the folders of a file', () => {
      expect(
        getMainFolders(root, `${root}/2014/2014-08-05 Camp/Day 1/a.jpg`, noLabels).map(({ folderPath }) => folderPath),
      ).toEqual(['2014/2014-08-05 Camp', '2014/2014-08-05 Camp/Day 1']);
      expect(getMainFolders(root, `${root}/a.jpg`, noLabels).map(({ folderPath }) => folderPath)).toEqual(['.']);
    });

    it('should skip folders managed by the storage template', () => {
      expect(getMainFolders(root, `${root}/admin/2026/01/a.jpg`, new Set(['admin']))).toEqual([]);
      expect(getMainFolders(root, `${root}/3f1b8a52-6d1c-4a2e-9b0f-2c6a1d7e8f90/2026/a.jpg`, noLabels)).toEqual([]);
    });

    it('should skip files outside of the library', () => {
      expect(getMainFolders(root, '/data/upload/a.jpg', noLabels)).toEqual([]);
    });
  });

  describe('parseEventName', () => {
    it('should split the date from the name', () => {
      expect(parseEventName('2014-08-05 PR_Bundescamp')).toEqual({ date: '2014-08-05', name: 'PR_Bundescamp' });
      expect(parseEventName('2014-08-05')).toEqual({ date: '2014-08-05', name: '' });
    });

    it('should not parse names without a leading date', () => {
      expect(parseEventName('Bundescamp 2014-08-05')).toBeNull();
    });
  });

  describe('buildEventFolder', () => {
    it('should sanitize the name', () => {
      expect(buildEventFolder('2014-08-05', '  ../Camp  ')?.folderPath).toBe('2014/2014-08-05 Camp');
    });

    it('should allow events without a name', () => {
      expect(buildEventFolder('2014-08-05', '')?.folderPath).toBe('2014/2014-08-05');
    });
  });

  describe('buildRenamedFolder', () => {
    it('should rename the last segment', () => {
      expect(buildRenamedFolder('2026/family/kids', 'Kinder')).toEqual({
        folderPath: '2026/family/Kinder',
        albumName: 'Kinder',
        event: null,
      });
    });

    it('should refuse to rename top level folders', () => {
      expect(buildRenamedFolder('2026', 'x')).toBeNull();
      expect(buildRenamedFolder('staging', 'x')).toBeNull();
      expect(buildRenamedFolder('.', 'x')).toBeNull();
    });

    it('should refuse empty names', () => {
      expect(buildRenamedFolder('2026/family', ' / ')).toBeNull();
    });
  });
});
