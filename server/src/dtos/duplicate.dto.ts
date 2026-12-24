import { createZodDto } from '@immich/nestjs-standard-schema/zod';
import z from 'zod';
import { BulkIdResponseDto } from 'src/dtos/asset-ids.response.dto.js';
import { AssetResponseSchema } from 'src/dtos/asset-response.dto.js';
import { AssetVisibilitySchema } from 'src/enum.js';
import { latitudeSchema, longitudeSchema } from 'src/validation.js';

const DuplicateResolveGroupSchema = z
  .object({
    duplicateId: z.uuidv4(),
    keepAssetIds: z.array(z.uuidv4()).describe('Asset IDs to keep'),
    trashAssetIds: z.array(z.uuidv4()).describe('Asset IDs to trash or delete'),
  })
  .meta({ id: 'DuplicateResolveGroupDto' });

const DuplicateKeptAssetSchema = z
  .object({
    id: z.uuidv4().describe('Kept asset ID'),
    isFavorite: z.boolean().describe('Favorite status before the merge'),
    visibility: AssetVisibilitySchema,
    description: z.string().optional().describe('Description before the merge, if it was merged'),
    rating: z.int().min(-1).max(5).nullish().describe('Rating before the merge, if it was merged'),
    latitude: latitudeSchema.nullish().describe('Latitude before the merge, if it was merged'),
    longitude: longitudeSchema.nullish().describe('Longitude before the merge, if it was merged'),
    addedAlbumIds: z.array(z.uuidv4()).describe('Albums the asset was added to by the merge'),
    addedTagIds: z.array(z.uuidv4()).describe('Tags the asset was given by the merge'),
  })
  .meta({ id: 'DuplicateKeptAssetDto' });

const DuplicateRestoreGroupSchema = z
  .object({
    duplicateId: z.uuidv4(),
    assetIds: z.array(z.uuidv4()).min(1).describe('All asset IDs of the group'),
    keptAsset: DuplicateKeptAssetSchema.optional(),
  })
  .meta({ id: 'DuplicateRestoreGroupDto' });

export class DuplicateResponseDto extends createZodDto({
  duplicateId: z.uuidv4().describe('Duplicate group ID'),
  assets: z.array(AssetResponseSchema).describe('Duplicate assets'),
  suggestedKeepAssetIds: z.array(z.uuidv4()).describe('Suggested asset IDs to keep based on file size and EXIF data'),
}) {}

export class DuplicateResolveGroupDto extends createZodDto(DuplicateResolveGroupSchema) {}

export class DuplicateResolveDto extends createZodDto({
  groups: z.array(DuplicateResolveGroupSchema).min(1).describe('List of duplicate groups to resolve'),
}) {}

export class DuplicateResolveResponseDto extends createZodDto(
  BulkIdResponseDto.schema
    .extend({ keptAsset: DuplicateKeptAssetSchema.optional() })
    .meta({ id: 'DuplicateResolveResponseDto' }),
) {}

export class DuplicateKeptAssetDto extends createZodDto(DuplicateKeptAssetSchema) {}

export class DuplicateRestoreDto extends createZodDto({
  groups: z.array(DuplicateRestoreGroupSchema).min(1).describe('List of duplicate groups to restore'),
}) {}
