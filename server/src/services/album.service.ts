import { BadRequestException, Injectable } from '@nestjs/common';
import path from 'node:path';
import { ASSET_VISIBILITY_DEPENDENT_PATHS } from 'src/constants.js';
import {
  AddUsersDto,
  AlbumResponseDto,
  AlbumStatisticsResponseDto,
  AlbumsAddAssetsDto,
  AlbumsAddAssetsResponseDto,
  CreateAlbumDto,
  GetAlbumsDto,
  MapAlbumDto,
  UpdateAlbumDto,
  UpdateAlbumUserDto,
  mapAlbum,
} from 'src/dtos/album.dto.js';
import { BulkIdErrorReason, BulkIdResponseDto, BulkIdsDto } from 'src/dtos/asset-ids.response.dto.js';
import { AuthDto, isMetadataHidden } from 'src/dtos/auth.dto.js';
import { MapMarkerResponseDto } from 'src/dtos/map.dto.js';
import { AlbumUserRole, AssetOrder, AssetStatus, DatabaseLock, Permission } from 'src/enum.js';
import { AlbumAssetCount } from 'src/repositories/album.repository.js';
import { Resource } from 'src/resource-paths.js';
import { BaseService } from 'src/services/base.service.js';
import { addAssets, removeAssets } from 'src/utils/asset.util.js';
import { asDateTimeString } from 'src/utils/date.js';
import { MainAlbumReconciler } from 'src/utils/main-album-reconciler.js';
import { MainFolderFiles } from 'src/utils/main-folder-files.js';
import {
  INBOX_FOLDER,
  MainFolder,
  buildEventFolder,
  buildRenamedFolder,
  describeMainFolder,
  getFolderSyncRoot,
  parseEventName,
} from 'src/utils/main-folder.js';
import { findOrFail } from 'src/utils/misc.js';
import { getPreferences } from 'src/utils/preferences.js';

const getUserIds = (album: { albumUsers: { user: { id: string } }[] }) => album.albumUsers.map(({ user }) => user.id);

const mapAlbumMetadata = (metadata?: AlbumAssetCount) => ({
  startDate: asDateTimeString(metadata?.startDate ?? undefined),
  endDate: asDateTimeString(metadata?.endDate ?? undefined),
  assetCount: metadata?.assetCount ?? 0,
  // lastModifiedAssetTimestamp is only used in mobile app, please remove if not need
  lastModifiedAssetTimestamp: asDateTimeString(metadata?.lastModifiedAssetTimestamp ?? undefined),
});

@Injectable()
export class AlbumService extends BaseService {
  async getStatistics(auth: AuthDto): Promise<AlbumStatisticsResponseDto> {
    const [owned, shared, notShared] = await Promise.all([
      this.albumRepository.getAll(auth.user.id, { isOwned: true }),
      this.albumRepository.getAll(auth.user.id, { isShared: true }),
      this.albumRepository.getAll(auth.user.id, { isOwned: true, isShared: false }),
    ]);

    return {
      owned: owned.length,
      shared: shared.length,
      notShared: notShared.length,
    };
  }

  async getAll({ user: { id: ownerId } }: AuthDto, { assetId, ...rest }: GetAlbumsDto): Promise<AlbumResponseDto[]> {
    await this.albumRepository.updateThumbnails();

    const albums = assetId
      ? await this.albumRepository.getByAssetId(ownerId, assetId)
      : await this.albumRepository.getAll(ownerId, rest);

    if (albums.length === 0) {
      return [];
    }

    // Get asset count for each album. Then map the result to an object:
    // { [albumId]: assetCount }
    const results = await this.albumRepository.getMetadataForIds(albums.map((album) => album.id));
    const albumMetadata: Record<string, AlbumAssetCount> = {};
    for (const metadata of results) {
      albumMetadata[metadata.albumId] = metadata;
    }

    return albums.map((album) => ({
      ...mapAlbum(album),
      sharedLinks: undefined,
      ...mapAlbumMetadata(albumMetadata[album.id]),
    }));
  }

  async get(auth: AuthDto, id: string): Promise<AlbumResponseDto> {
    await this.requireAccess({ auth, permission: Permission.AlbumRead, ids: [id] });
    await this.albumRepository.updateThumbnails();
    const album = await this.findOrFail(id, auth.user.id);

    const hasSharedUsers = album.albumUsers && album.albumUsers.length > 1;
    const hasSharedLink = album.sharedLinks && album.sharedLinks.length > 0;
    const isShared = hasSharedUsers || hasSharedLink;

    return {
      ...(await this.mapWithMetadata(album, auth)),
      contributorCounts:
        isShared && !auth.sharedLink ? await this.albumRepository.getContributorCounts(album.id) : undefined,
    };
  }

  async getMapMarkers(auth: AuthDto, id: string): Promise<MapMarkerResponseDto[]> {
    await this.requireAccess({ auth, permission: Permission.AlbumRead, ids: [id] });

    if (isMetadataHidden(auth)) {
      return [];
    }

    return this.mapRepository.getAlbumMapMarkers(id);
  }

  async create(auth: AuthDto, dto: CreateAlbumDto): Promise<AlbumResponseDto> {
    if (dto.eventDate) {
      return this.createEvent(auth, dto.eventDate, dto);
    }

    const albumUsers = (dto.albumUsers || []).filter(({ userId }) => userId !== auth.user.id);

    for (const { userId } of albumUsers) {
      const exists = await this.userRepository.get(userId, {});
      if (!exists) {
        this.logger.debug('Album creation failed: user not found');
        throw new BadRequestException('Invalid user');
      }
    }

    const allowedAssetIdsSet = await this.checkAccess({
      auth,
      permission: Permission.AssetShare,
      ids: dto.assetIds || [],
    });
    const assetIds = [...allowedAssetIdsSet].map((id) => id);

    const userMetadata = await this.userRepository.getMetadata(auth.user.id);

    const album = await this.albumRepository.create(
      {
        albumName: dto.albumName,
        description: dto.description,
        albumThumbnailAssetId: assetIds[0] || null,
        order: getPreferences(userMetadata).albums.defaultAssetOrder,
      },
      assetIds,
      [{ userId: auth.user.id, role: AlbumUserRole.Owner }, ...albumUsers],
      auth.user.id,
    );
    this.resourceRepository.send({
      userIds: [auth.user.id, ...albumUsers.map(({ userId }) => userId)],
      changed: [Resource.albums()],
    });

    for (const { userId } of albumUsers) {
      await this.eventRepository.emit('AlbumInvite', { id: album.id, userId, senderName: auth.user.name });
    }

    return this.mapWithMetadata(album);
  }

  async update(auth: AuthDto, id: string, dto: UpdateAlbumDto): Promise<AlbumResponseDto> {
    await this.requireAccess({ auth, permission: Permission.AlbumUpdate, ids: [id] });

    const album = await this.findOrFail(id, auth.user.id);

    if (dto.albumThumbnailAssetId) {
      const results = await this.albumRepository.getAssetIds(id, [dto.albumThumbnailAssetId]);
      if (results.size === 0) {
        throw new BadRequestException('Invalid album thumbnail');
      }
    }
    const albumName =
      album.folderPath && (dto.albumName !== undefined || dto.eventDate !== undefined)
        ? await this.renameMainAlbum(album, album.folderPath, dto)
        : dto.albumName;

    const updatedAlbum = await this.albumRepository.update(
      album.id,
      {
        id: album.id,
        albumName,
        description: dto.description,
        albumThumbnailAssetId: dto.albumThumbnailAssetId,
        isActivityEnabled: dto.isActivityEnabled,
        isPinned: dto.isPinned,
        order: dto.order,
      },
      auth.user.id,
    );
    this.resourceRepository.send({ userIds: getUserIds(album), changed: [Resource.album({ id })] });

    return this.mapWithMetadata(updatedAlbum);
  }

  async delete(auth: AuthDto, id: string): Promise<void> {
    await this.requireAccess({ auth, permission: Permission.AlbumDelete, ids: [id] });
    const album = await this.findOrFail(id, auth.user.id);

    if (album.folderPath) {
      await this.trashMainAlbumAssets(auth, id);
      await this.removeMainFolderIfEmpty(album.folderPath);
    }

    await this.deleteAlbumWithSubfolders(album);
  }

  async dissolve(auth: AuthDto, id: string): Promise<void> {
    await this.requireAccess({ auth, permission: Permission.AlbumDelete, ids: [id] });
    const album = await this.findOrFail(id, auth.user.id);
    if (!album.folderPath) {
      throw new BadRequestException('Only main albums can be dissolved');
    }

    const assetIds = await this.albumRepository.getAllAssetIds(id);
    const allowedIds = [...(await this.checkAccess({ auth, permission: Permission.AssetUpdate, ids: assetIds }))];
    const admin = await this.userRepository.getAdmin();
    const staging = path.join(getFolderSyncRoot(), INBOX_FOLDER);
    const movedIds = await this.placeAssets(allowedIds, admin?.id, staging);
    if (admin && movedIds.length > 0) {
      await this.reconcileMainAlbums(admin.id, movedIds);
    }

    const remaining = assetIds.length - movedIds.length;
    if (remaining > 0) {
      throw new BadRequestException(`${remaining} asset(s) could not be moved out of the main album`);
    }

    await this.removeMainFolderIfEmpty(album.folderPath);
    await this.deleteAlbumWithSubfolders(album);
    this.resourceRepository.send({
      userIds: [auth.user.id],
      changed: [Resource.assets(), ...ASSET_VISIBILITY_DEPENDENT_PATHS],
    });
  }

  private async removeMainFolderIfEmpty(folderPath: string) {
    const folder = path.join(getFolderSyncRoot(), folderPath);
    try {
      await this.storageRepository.removeEmptyDirs(folder, true);
    } catch (error) {
      this.logger.warn(`Unable to remove folder ${folder}: ${error}`);
      return;
    }

    if (await this.storageRepository.checkFileExists(folder)) {
      this.logger.warn(`Folder ${folder} still contains files and was kept`);
    } else {
      this.logger.log(`Removed folder ${folder}`);
    }
  }

  private async deleteAlbumWithSubfolders(album: Awaited<ReturnType<AlbumService['findOrFail']>>) {
    const { id } = album;
    const subfolderAlbums = album.folderPath ? await this.albumRepository.getSubfolderAlbums(album.folderPath) : [];
    for (const subfolderAlbum of subfolderAlbums) {
      await this.albumRepository.delete(subfolderAlbum.id);
    }

    await this.albumRepository.delete(id);
    this.resourceRepository.send({
      userIds: getUserIds(album),
      changed: [Resource.albumStatistics()],
      deleted: [Resource.album({ id }), ...subfolderAlbums.map((subfolderAlbum) => Resource.album(subfolderAlbum))],
    });
    for (const [userId, sharedLinks] of Map.groupBy(album.sharedLinks, ({ userId }) => userId)) {
      this.resourceRepository.send({
        userIds: [userId],
        deleted: sharedLinks.map((link) => Resource.sharedLink(link)),
      });
    }
  }

  async addAssets(auth: AuthDto, id: string, dto: BulkIdsDto): Promise<BulkIdResponseDto[]> {
    const album = await this.findOrFail(id, auth.user.id);
    await this.requireAccess({ auth, permission: Permission.AlbumAssetCreate, ids: [id] });

    if (album.folderPath) {
      return this.addAssetsToMainAlbum(auth, album, dto.ids);
    }

    const results = await addAssets(
      auth,
      { access: this.accessRepository, bulk: this.albumRepository },
      { parentId: id, assetIds: dto.ids, permission: Permission.AssetShare },
    );

    const { id: firstNewAssetId } = results.find(({ success }) => success) || {};
    if (firstNewAssetId) {
      await this.albumRepository.update(
        id,
        {
          id,
          updatedAt: new Date(),
          albumThumbnailAssetId: album.albumThumbnailAssetId ?? firstNewAssetId,
        },
        auth.user.id,
      );

      const userIds = getUserIds(album);
      this.resourceRepository.send({ userIds, changed: [Resource.album({ id })] });
      const recipientIds = userIds.filter((userId) => userId !== auth.user.id);
      await this.eventRepository.emit('AlbumUpdate', { id, userIds, recipientIds });
    }

    return results;
  }

  async addAssetsToAlbums(auth: AuthDto, dto: AlbumsAddAssetsDto): Promise<AlbumsAddAssetsResponseDto> {
    const results: AlbumsAddAssetsResponseDto = {
      success: false,
      error: BulkIdErrorReason.DUPLICATE,
    };

    const allowedAlbumIds = await this.checkAccess({
      auth,
      permission: Permission.AlbumAssetCreate,
      ids: dto.albumIds,
    });
    if (allowedAlbumIds.size === 0) {
      results.error = BulkIdErrorReason.NO_PERMISSION;
      return results;
    }

    const allowedAssetIds = await this.checkAccess({ auth, permission: Permission.AssetShare, ids: dto.assetIds });
    if (allowedAssetIds.size === 0) {
      results.error = BulkIdErrorReason.NO_PERMISSION;
      return results;
    }

    const mainAlbums: { album: MapAlbumDto; assetIds: string[] }[] = [];
    const albumAssetValues: { albumId: string; assetId: string }[] = [];
    const events: { id: string; userIds: string[]; recipientIds: string[] }[] = [];
    for (const albumId of allowedAlbumIds) {
      const existingAssetIds = await this.albumRepository.getAssetIds(albumId, [...allowedAssetIds]);
      const notPresentAssetIds = [...allowedAssetIds.difference(existingAssetIds)];
      if (notPresentAssetIds.length === 0) {
        continue;
      }
      const album = await this.findOrFail(albumId, auth.user.id);
      if (album.folderPath) {
        mainAlbums.push({ album, assetIds: notPresentAssetIds });
        continue;
      }

      results.error = undefined;
      results.success = true;

      for (const assetId of notPresentAssetIds) {
        albumAssetValues.push({ albumId, assetId });
      }
      await this.albumRepository.update(
        albumId,
        {
          id: albumId,
          updatedAt: new Date(),
          albumThumbnailAssetId: album.albumThumbnailAssetId ?? notPresentAssetIds[0],
        },
        auth.user.id,
      );
      const userIds = getUserIds(album);
      const recipientIds = userIds.filter((userId) => userId !== auth.user.id);
      events.push({ id: albumId, userIds, recipientIds });
    }

    if (mainAlbums.length > 1) {
      throw new BadRequestException('Assets can only be moved to one main album');
    }

    for (const { album, assetIds } of mainAlbums) {
      const eventResults = await this.addAssetsToMainAlbum(auth, album, assetIds);
      if (eventResults.every(({ success }) => !success)) {
        continue;
      }

      results.error = undefined;
      results.success = true;
    }

    await this.albumRepository.addAssetIdsToAlbums(albumAssetValues);
    for (const event of events) {
      this.resourceRepository.send({ userIds: event.userIds, changed: [Resource.album(event)] });
      await this.eventRepository.emit('AlbumUpdate', event);
    }

    return results;
  }

  async removeAssets(auth: AuthDto, id: string, dto: BulkIdsDto): Promise<BulkIdResponseDto[]> {
    await this.requireAccess({ auth, permission: Permission.AlbumAssetDelete, ids: [id] });

    const album = await this.findOrFail(id, auth.user.id);
    if (album.folderPath) {
      return this.removeAssetsFromMainAlbum(auth, album, dto.ids);
    }

    const results = await removeAssets(
      auth,
      { access: this.accessRepository, bulk: this.albumRepository },
      { parentId: id, assetIds: dto.ids, canAlwaysRemove: Permission.AlbumDelete },
    );

    const removedIds = results.filter(({ success }) => success).map(({ id }) => id);
    if (removedIds.length > 0) {
      if (album.albumThumbnailAssetId && removedIds.includes(album.albumThumbnailAssetId)) {
        await this.albumRepository.updateThumbnails();
      }

      const userIds = getUserIds(album);
      this.resourceRepository.send({ userIds, changed: [Resource.album({ id })] });
      await this.eventRepository.emit('AlbumUpdate', { id, userIds, recipientIds: [] });
    }

    return results;
  }

  async addUsers(auth: AuthDto, id: string, { albumUsers }: AddUsersDto): Promise<AlbumResponseDto> {
    await this.requireAccess({ auth, permission: Permission.AlbumShare, ids: [id] });

    const album = await this.findOrFail(id, auth.user.id);
    const addedUserIds: string[] = [];

    for (const { userId, role } of albumUsers) {
      if (role === AlbumUserRole.Owner) {
        throw new BadRequestException('Cannot add another owner');
      }

      const exists = album.albumUsers.some(({ user: { id } }) => id === userId);
      if (exists) {
        continue;
      }

      const user = await this.userRepository.get(userId, {});
      if (!user) {
        this.logger.debug('Adding user to album failed: user not found');
        throw new BadRequestException('Invalid user');
      }

      await this.albumUserRepository.create({ userId, albumId: id, role });
      addedUserIds.push(userId);
      await this.eventRepository.emit('AlbumInvite', { id, userId, senderName: auth.user.name });
    }

    if (addedUserIds.length > 0) {
      this.resourceRepository.send({
        userIds: [...getUserIds(album), ...addedUserIds],
        changed: [Resource.album({ id }), Resource.albumStatistics()],
      });
    }

    return this.mapWithMetadata(await this.findOrFail(id, auth.user.id));
  }

  async removeUser(auth: AuthDto, id: string, userId: string): Promise<void> {
    const album = await this.findOrFail(id, auth.user.id);

    const exists = album.albumUsers.find(({ user: { id } }) => id === userId);
    if (!exists) {
      throw new BadRequestException('Album not shared with user');
    }

    if (
      exists.role === AlbumUserRole.Owner &&
      album.albumUsers.filter(({ role }) => role === AlbumUserRole.Owner).length === 1
    ) {
      throw new BadRequestException('Cannot remove the last album owner');
    }

    // non-admin can remove themselves
    if (auth.user.id !== userId) {
      await this.requireAccess({ auth, permission: Permission.AlbumShare, ids: [id] });
    }

    await this.albumUserRepository.delete({ albumId: id, userId });
    this.resourceRepository.send({
      userIds: getUserIds(album),
      changed: [Resource.album({ id }), Resource.albumStatistics()],
    });
  }

  async updateUser(auth: AuthDto, id: string, userId: string, dto: UpdateAlbumUserDto): Promise<void> {
    await this.requireAccess({ auth, permission: Permission.AlbumShare, ids: [id] });

    const album = await this.findOrFail(id, userId);
    const owner = album.albumUsers[0];

    if (owner.user.id === userId) {
      throw new BadRequestException('User is owner');
    }

    await this.albumUserRepository.update({ albumId: id, userId }, { role: dto.role });
    this.resourceRepository.send({ userIds: getUserIds(album), changed: [Resource.album({ id })] });
  }

  private async createEvent(auth: AuthDto, eventDate: string, dto: CreateAlbumDto): Promise<AlbumResponseDto> {
    const admin = await this.userRepository.getAdmin();
    if (admin?.id !== auth.user.id) {
      throw new BadRequestException('Only the admin can create events');
    }

    const target = this.toEventFolder(eventDate, dto.albumName);
    const album = await this.databaseRepository.withLock(DatabaseLock.FolderSyncEvents, async () => {
      await this.requireFreeFolder(target.folderPath);
      this.storageRepository.mkdirSync(path.join(getFolderSyncRoot(), target.folderPath));
      return this.albumRepository.create(
        {
          albumName: target.albumName,
          description: dto.description,
          folderPath: target.folderPath,
          order: AssetOrder.Asc,
        },
        [],
        [{ userId: auth.user.id, role: AlbumUserRole.Owner }],
        auth.user.id,
      );
    });

    if (dto.assetIds && dto.assetIds.length > 0) {
      await this.addAssetsToMainAlbum(auth, album, dto.assetIds);
    }

    this.resourceRepository.send({ userIds: [auth.user.id], changed: [Resource.albums()] });

    return this.mapWithMetadata(await this.findOrFail(album.id, auth.user.id));
  }

  private toEventFolder(date: string, name: string, series?: string) {
    const target = buildEventFolder(date, name, series);
    if (!target) {
      throw new BadRequestException('Invalid event date or name');
    }

    return target;
  }

  private async requireFreeFolder(folderPath: string) {
    const existing = await this.albumRepository.getByFolderPath(folderPath);
    if (existing) {
      throw new BadRequestException('A main album with this folder already exists');
    }
  }

  private getRenameTarget(album: MapAlbumDto, folderPath: string, dto: UpdateAlbumDto): MainFolder | null {
    const current = describeMainFolder(folderPath);
    if (current.event) {
      if (dto.albumName === undefined || dto.albumName === album.albumName) {
        return dto.eventDate ? this.toEventFolder(dto.eventDate, current.event.name, current.event.series) : null;
      }

      const typed = parseEventName(dto.albumName);
      return this.toEventFolder(
        dto.eventDate ?? typed?.date ?? current.event.date,
        typed ? typed.name : dto.albumName,
        current.event.series,
      );
    }

    if (dto.eventDate !== undefined) {
      throw new BadRequestException('Only events have a date');
    }

    if (dto.albumName === undefined || dto.albumName === album.albumName) {
      return null;
    }

    const target = buildRenamedFolder(folderPath, dto.albumName);
    if (!target) {
      throw new BadRequestException('This main album cannot be renamed');
    }

    return target;
  }

  private async renameMainAlbum(album: MapAlbumDto, folderPath: string, dto: UpdateAlbumDto): Promise<string> {
    const target = this.getRenameTarget(album, folderPath, dto);
    if (!target || target.folderPath === folderPath) {
      return target?.albumName ?? album.albumName;
    }

    await this.databaseRepository.withLock(DatabaseLock.FolderSyncEvents, async () => {
      await this.requireFreeFolder(target.folderPath);

      const root = getFolderSyncRoot();
      const oldFolder = path.join(root, folderPath);
      const newFolder = path.join(root, target.folderPath);
      if (await this.storageRepository.checkFileExists(newFolder)) {
        throw new BadRequestException('A folder with this name already exists');
      }

      if (await this.storageRepository.checkFileExists(oldFolder)) {
        this.storageRepository.mkdirSync(path.dirname(newFolder));
        await this.storageRepository.rename(oldFolder, newFolder);
        await this.assetRepository.replacePathPrefix(`${oldFolder}/`, `${newFolder}/`);
      } else {
        this.storageRepository.mkdirSync(newFolder);
      }

      this.logger.log(`Renamed folder ${folderPath} to ${target.folderPath}`);
      await this.albumRepository.replaceFolderPathPrefix(folderPath, target.folderPath);
      await this.albumRepository.updateFolder(album.id, {
        folderPath: target.folderPath,
        albumName: target.albumName,
      });
    });

    return target.albumName;
  }

  private async trashMainAlbumAssets(auth: AuthDto, albumId: string) {
    const assetIds = await this.albumRepository.getAllAssetIds(albumId);
    const allowedIds = [...(await this.checkAccess({ auth, permission: Permission.AssetDelete, ids: assetIds }))];
    if (allowedIds.length === 0) {
      return;
    }

    const { trash } = await this.getConfig({ withCache: true });
    const isForce = !trash.enabled;
    await this.assetRepository.updateAll(allowedIds, {
      deletedAt: new Date(),
      status: isForce ? AssetStatus.Deleted : AssetStatus.Trashed,
    });
    this.resourceRepository.send({
      userIds: [auth.user.id],
      changed: [Resource.assets(), ...ASSET_VISIBILITY_DEPENDENT_PATHS],
    });
    await this.eventRepository.emit(isForce ? 'AssetDeleteAll' : 'AssetTrashAll', {
      assetIds: allowedIds,
      userId: auth.user.id,
    });
  }

  private createMainFolderFiles() {
    return new MainFolderFiles({
      assetRepository: this.assetRepository,
      assetJobRepository: this.assetJobRepository,
      cryptoRepository: this.cryptoRepository,
      jobRepository: this.jobRepository,
      reviewRepository: this.reviewRepository,
      storageRepository: this.storageRepository,
      userRepository: this.userRepository,
      storageCore: this.storageCore,
      logger: this.logger,
    });
  }

  private async placeAssets(ids: Iterable<string>, ownerId: string | undefined, folder: string) {
    const placedIds: string[] = [];
    if (!ownerId) {
      return placedIds;
    }

    const files = this.createMainFolderFiles();
    for (const id of ids) {
      const placedId = await files.place(id, ownerId, folder);
      if (placedId) {
        placedIds.push(placedId);
      }
    }

    return placedIds;
  }

  private async reconcileMainAlbums(ownerId: string, assetIds: string[]) {
    const reconciler = new MainAlbumReconciler({
      albumRepository: this.albumRepository,
      databaseRepository: this.databaseRepository,
      storageRepository: this.storageRepository,
      userRepository: this.userRepository,
      logger: this.logger,
    });
    const changedAlbumIds = await reconciler.reconcile(
      ownerId,
      await this.assetRepository.getMainAlbumMemberships(assetIds),
    );
    if (changedAlbumIds.length > 0) {
      this.resourceRepository.send({
        userIds: [ownerId],
        changed: [Resource.albums(), ...changedAlbumIds.map((id) => Resource.album({ id }))],
      });
    }
  }

  private async addAssetsToMainAlbum(auth: AuthDto, album: MapAlbumDto, ids: string[]): Promise<BulkIdResponseDto[]> {
    const allowedIds = await this.checkAccess({ auth, permission: Permission.AssetUpdate, ids });
    const admin = await this.userRepository.getAdmin();
    const folder = path.join(getFolderSyncRoot(), album.folderPath!);
    const movedIds = await this.placeAssets(allowedIds, admin?.id, folder);

    if (admin && movedIds.length > 0) {
      await this.reconcileMainAlbums(admin.id, movedIds);
      await this.albumRepository.update(
        album.id,
        { id: album.id, updatedAt: new Date(), albumThumbnailAssetId: album.albumThumbnailAssetId ?? movedIds[0] },
        auth.user.id,
      );
      await this.notifyAlbumAssetsChanged(auth, album);
    }

    return this.toBulkResults(ids, allowedIds, movedIds);
  }

  private async removeAssetsFromMainAlbum(
    auth: AuthDto,
    album: MapAlbumDto,
    ids: string[],
  ): Promise<BulkIdResponseDto[]> {
    const allowedIds = await this.checkAccess({ auth, permission: Permission.AssetUpdate, ids });
    const memberIds = await this.albumRepository.getAssetIds(album.id, [...allowedIds]);
    const admin = await this.userRepository.getAdmin();
    const inbox = path.join(getFolderSyncRoot(), INBOX_FOLDER);
    const movedIds = await this.placeAssets(memberIds, admin?.id, inbox);

    if (admin && movedIds.length > 0) {
      await this.reconcileMainAlbums(admin.id, movedIds);

      if (album.albumThumbnailAssetId && movedIds.includes(album.albumThumbnailAssetId)) {
        await this.albumRepository.updateThumbnails();
      }

      await this.notifyAlbumAssetsChanged(auth, album);
    }

    return this.toBulkResults(ids, allowedIds, movedIds, memberIds);
  }

  private toBulkResults(
    ids: string[],
    allowedIds: Set<string>,
    movedIds: string[],
    candidateIds: Set<string> = allowedIds,
  ): BulkIdResponseDto[] {
    const moved = new Set(movedIds);
    return ids.map((id) => {
      if (moved.has(id)) {
        return { id, success: true };
      }

      if (!allowedIds.has(id)) {
        return { id, success: false, error: BulkIdErrorReason.NO_PERMISSION };
      }

      if (!candidateIds.has(id)) {
        return { id, success: false, error: BulkIdErrorReason.NOT_FOUND };
      }

      return { id, success: false, error: BulkIdErrorReason.UNKNOWN };
    });
  }

  private async notifyAlbumAssetsChanged(auth: AuthDto, album: MapAlbumDto) {
    const userIds = getUserIds({ albumUsers: album.albumUsers ?? [] });
    this.resourceRepository.send({
      userIds,
      changed: [Resource.album({ id: album.id }), Resource.assets()],
    });
    const recipientIds = userIds.filter((userId) => userId !== auth.user.id);
    await this.eventRepository.emit('AlbumUpdate', { id: album.id, userIds, recipientIds });
  }

  private findOrFail(id: string, authUserId: string) {
    return findOrFail(() => this.albumRepository.getById(id, authUserId), 'Album');
  }

  private async mapWithMetadata(album: MapAlbumDto, auth?: AuthDto): Promise<AlbumResponseDto> {
    const [metadata] = await this.albumRepository.getMetadataForIds([album.id]);
    return { ...mapAlbum(album, { auth }), ...mapAlbumMetadata(metadata) };
  }
}
