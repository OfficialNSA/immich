import { createZodDto } from '@immich/nestjs-standard-schema/zod';
import z from 'zod';

export class FolderExclusionDto extends createZodDto(
  z.object({ path: z.string().trim().min(1).describe('Absolute folder path') }).meta({ id: 'FolderExclusionDto' }),
) {}
