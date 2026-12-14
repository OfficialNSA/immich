import type { AlbumResponseDto } from '@immich/sdk';
import { groupBy } from 'lodash-es';

const EVENT_FOLDER_PATTERN = /^(\d{4})\/\1-\d{2}-\d{2}(?: [^/]+)?$/;

const MEETING_FOLDER_PATTERN = /^(\d{4})\/(?!\d{4}-\d{2}-\d{2})[^/]+\/\1-\d{2}-\d{2}(?: [^/]+)?$/;

const YEAR_FOLDER_PATTERN = /^\d{4}$/;

export const ROOT_FOLDER = '.';

type MainAlbum = AlbumResponseDto & { folderPath: string };

export type MainAlbumGroup = { id: string; name: string; albums: AlbumResponseDto[] };

export const isMainAlbum = (album: AlbumResponseDto): album is MainAlbum => typeof album.folderPath === 'string';

export const isMeetingAlbum = (album: AlbumResponseDto): album is MainAlbum =>
  isMainAlbum(album) && MEETING_FOLDER_PATTERN.test(album.folderPath);

export const isEventAlbum = (album: AlbumResponseDto) =>
  isMainAlbum(album) && (EVENT_FOLDER_PATTERN.test(album.folderPath) || MEETING_FOLDER_PATTERN.test(album.folderPath));

export const getSeriesPath = (album: AlbumResponseDto) =>
  isMeetingAlbum(album) ? album.folderPath.slice(0, album.folderPath.lastIndexOf('/')) : null;

export const getSeriesMeetings = (series: AlbumResponseDto, albums: AlbumResponseDto[]) =>
  isMainAlbum(series) ? albums.filter((album) => getSeriesPath(album) === series.folderPath) : [];

export const isRenamableMainAlbum = (album: AlbumResponseDto) => isMainAlbum(album) && album.folderPath.includes('/');

export const getEventDate = (album: AlbumResponseDto) =>
  isEventAlbum(album) ? (album.folderPath?.split('/').at(-1)?.slice(0, 10) ?? '') : '';

export const getEventYear = (album: AlbumResponseDto) => getEventDate(album).slice(0, 4);

export const compareEventsDescending = (a: AlbumResponseDto, b: AlbumResponseDto) =>
  getEventDate(b).localeCompare(getEventDate(a)) || a.albumName.localeCompare(b.albumName);

export const getMainAlbumPath = (album: MainAlbum) =>
  album.folderPath === ROOT_FOLDER ? album.albumName : album.folderPath.replaceAll('/', ' / ');

const getGroupLabel = (album: MainAlbum) => {
  const segments = album.folderPath.split('/');
  return segments.length > 2 ? segments.slice(1).join(' / ') : album.albumName;
};

const getTopFolder = (folderPath: string) => folderPath.split('/', 1)[0];

const getGroupRank = (topFolder: string) => {
  if (YEAR_FOLDER_PATTERN.test(topFolder)) {
    return 1;
  }

  return topFolder === ROOT_FOLDER ? 3 : 2;
};

const compareTopFolders = (a: string, b: string) =>
  getGroupRank(a) - getGroupRank(b) || (getGroupRank(a) === 1 ? b.localeCompare(a) : a.localeCompare(b));

export const compareMainAlbums = (a: MainAlbum, b: MainAlbum) =>
  compareTopFolders(getTopFolder(a.folderPath), getTopFolder(b.folderPath)) || a.folderPath.localeCompare(b.folderPath);

export const groupMainAlbums = (albums: AlbumResponseDto[], names: { library: string }): MainAlbumGroup[] => {
  const sorted = albums
    .filter((album): album is MainAlbum => isMainAlbum(album) && !MEETING_FOLDER_PATTERN.test(album.folderPath))
    .sort(compareMainAlbums);
  return Object.entries(groupBy(sorted, (album) => getTopFolder(album.folderPath)))
    .sort(([a], [b]) => compareTopFolders(a, b))
    .map(([topFolder, groupAlbums]) => ({
      id: `main-albums-${topFolder}`,
      name: topFolder === ROOT_FOLDER ? names.library : topFolder,
      albums: groupAlbums.map((album) => ({ ...album, albumName: getGroupLabel(album) })),
    }));
};
