import path from 'node:path';
import sanitize from 'sanitize-filename';
import { StorageCore } from 'src/cores/storage.core.js';
import { StorageFolder } from 'src/enum.js';

const EVENT_FOLDER_PATTERN = /^(?<year>\d{4})\/(?<date>\k<year>-\d{2}-\d{2})(?: (?<name>[^/]+))?$/;

const MEETING_FOLDER_PATTERN = /^(?<year>\d{4})\/(?<series>[^/]+)\/(?<date>\k<year>-\d{2}-\d{2})(?: (?<name>[^/]+))?$/;

const DATE_PREFIX_PATTERN = /^\d{4}-\d{2}-\d{2}/;

const EVENT_NAME_PATTERN = /^(?<date>\d{4}-\d{2}-\d{2})(?: (?<name>.*))?$/;

const USER_ID_FOLDER_PATTERN = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;

export const INBOX_FOLDER = 'staging';

export const ROOT_FOLDER = '.';

const ROOT_ALBUM_NAME = 'Bibliothek';

export type EventInfo = { date: string; name: string; series?: string };

export type MainFolder = { folderPath: string; albumName: string; event: EventInfo | null };

export const getFolderSyncRoot = () => StorageCore.getBaseFolder(StorageFolder.Library);

export const isUserManagedFolder = (folderPath: string, storageLabels: Set<string>) => {
  const [topFolder] = folderPath.split('/', 1);
  return USER_ID_FOLDER_PATTERN.test(topFolder) || storageLabels.has(topFolder);
};

export const toFolderPath = (root: string, directory: string) =>
  path.relative(root, directory).split(path.sep).join('/') || ROOT_FOLDER;

const parseMeetingFolder = (folderPath: string): EventInfo | null => {
  const groups = MEETING_FOLDER_PATTERN.exec(folderPath)?.groups;
  if (!groups || DATE_PREFIX_PATTERN.test(groups.series)) {
    return null;
  }

  return { date: groups.date, name: groups.name?.trim() ?? '', series: groups.series };
};

export const parseEventFolder = (folderPath: string): EventInfo | null => {
  const groups = EVENT_FOLDER_PATTERN.exec(folderPath)?.groups;
  if (!groups) {
    return parseMeetingFolder(folderPath);
  }

  return { date: groups.date, name: groups.name?.trim() ?? '' };
};

export const parseEventName = (albumName: string): EventInfo | null => {
  const groups = EVENT_NAME_PATTERN.exec(albumName.trim())?.groups;
  if (!groups) {
    return null;
  }

  return { date: groups.date, name: groups.name?.trim() ?? '' };
};

export const describeMainFolder = (folderPath: string): MainFolder => {
  if (folderPath === ROOT_FOLDER) {
    return { folderPath, albumName: ROOT_ALBUM_NAME, event: null };
  }

  const event = parseEventFolder(folderPath);
  if (event) {
    return { folderPath, albumName: path.posix.basename(folderPath), event };
  }

  return { folderPath, albumName: path.posix.basename(folderPath), event: null };
};

export const getMainFolderPaths = (folderPath: string): string[] => {
  if (folderPath === ROOT_FOLDER) {
    return [ROOT_FOLDER];
  }

  const segments = folderPath.split('/');
  const paths = segments.length === 1 ? [segments[0]] : [];
  for (let depth = 2; depth <= segments.length; depth++) {
    paths.push(segments.slice(0, depth).join('/'));
  }

  return paths;
};

const isInboxFolder = (folderPath: string) => folderPath.split('/', 1)[0] === INBOX_FOLDER;

const isOutsideRoot = (folderPath: string) => folderPath.startsWith('..') || path.isAbsolute(folderPath);

export const isLibraryTreeFile = (root: string, filePath: string, storageLabels: Set<string>) => {
  const folderPath = toFolderPath(root, path.dirname(filePath));
  return !isOutsideRoot(folderPath) && !isUserManagedFolder(folderPath, storageLabels);
};

export const isMainFolderPath = (folderPath: string, storageLabels: Set<string>) =>
  folderPath === ROOT_FOLDER ||
  (!isOutsideRoot(folderPath) && !isInboxFolder(folderPath) && !isUserManagedFolder(folderPath, storageLabels));

export const getMainFolders = (root: string, originalPath: string, storageLabels: Set<string>): MainFolder[] => {
  const folderPath = toFolderPath(root, path.dirname(originalPath));
  if (!isMainFolderPath(folderPath, storageLabels)) {
    return [];
  }

  return getMainFolderPaths(folderPath).map((mainFolder) => describeMainFolder(mainFolder));
};

export const isRenamableFolder = (folderPath: string) => folderPath.includes('/');

export const getFolderDepth = (folderPath: string) => (folderPath === ROOT_FOLDER ? 0 : folderPath.split('/').length);

const cleanFolderName = (name: string) => sanitize(name.replaceAll(/\s+/g, ' ')).trim().replace(/^\.+/, '').trim();

export const toSeriesName = (name: string) => {
  const cleanName = cleanFolderName(name);
  return DATE_PREFIX_PATTERN.test(cleanName) ? '' : cleanName;
};

export const buildEventFolder = (date: string, name: string, series?: string): MainFolder | null => {
  const cleanName = cleanFolderName(name);
  const seriesName = series === undefined ? '' : toSeriesName(series);
  if (series !== undefined && !seriesName) {
    return null;
  }

  const parent = seriesName ? `${date.slice(0, 4)}/${seriesName}` : date.slice(0, 4);
  const folder = describeMainFolder(`${parent}/${date}${cleanName ? ` ${cleanName}` : ''}`);
  return folder.event && folder.event.series === (seriesName || undefined) ? folder : null;
};

export const getSeriesFolder = (folderPath: string) => {
  const event = parseMeetingFolder(folderPath);
  return event ? path.posix.dirname(folderPath) : null;
};

export const buildRenamedFolder = (folderPath: string, name: string): MainFolder | null => {
  const cleanName = cleanFolderName(name);
  if (!cleanName || !isRenamableFolder(folderPath)) {
    return null;
  }

  return describeMainFolder(`${path.posix.dirname(folderPath)}/${cleanName}`);
};

export const toSortFolder = (folderPath: string, storageLabels: Set<string>): MainFolder | null => {
  const segments = folderPath
    .split('/')
    .map((segment) => cleanFolderName(segment))
    .filter((segment) => segment.length > 0);
  if (segments.length === 0) {
    return null;
  }

  const cleanPath = segments.join('/');
  return isMainFolderPath(cleanPath, storageLabels) ? describeMainFolder(cleanPath) : null;
};
