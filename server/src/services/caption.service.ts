import { Injectable } from '@nestjs/common';
import { OnEvent, OnJob } from 'src/decorators.js';
import { AuthDto } from 'src/dtos/auth.dto.js';
import { AssetVisibility, JobName, JobStatus, Permission, QueueName } from 'src/enum.js';
import type { ArgOf } from 'src/repositories/event.repository.js';
import { BaseService } from 'src/services/base.service.js';
import type { JobOf } from 'src/types.js';
import { renderCaption } from 'src/utils/caption.js';
import { batched, isCaptionEnabled } from 'src/utils/misc.js';

@Injectable()
export class CaptionService extends BaseService {
  async getCaption(auth: AuthDto, id: string) {
    await this.requireAccess({ auth, permission: Permission.AssetRead, ids: [id] });
    const [row] = await this.captionRepository.getForRender([id]);
    return { caption: row ? renderCaption(row.caption, row.phrases, row.faces) : null };
  }

  async getRenderedCaptions(assetIds: string[]) {
    const rows = await this.captionRepository.getForRender(assetIds);
    return new Map(rows.map((row) => [row.assetId, renderCaption(row.caption, row.phrases, row.faces)]));
  }

  @OnJob({ name: JobName.CaptionQueueAll, queue: QueueName.Caption })
  async handleQueueCaption({ force }: JobOf<JobName.CaptionQueueAll>): Promise<JobStatus> {
    const { machineLearning } = await this.getConfig({ withCache: false });
    if (!isCaptionEnabled(machineLearning)) {
      return JobStatus.Skipped;
    }

    if (force) {
      await this.captionRepository.deleteAllCaptions();
    }

    for await (const assets of batched(this.captionRepository.streamForCaption(force))) {
      await this.jobRepository.queueAll(assets.map(({ id }) => ({ name: JobName.Caption, data: { id } })));
    }

    return JobStatus.Success;
  }

  @OnJob({ name: JobName.Caption, queue: QueueName.Caption })
  async handleCaption({ id }: JobOf<JobName.Caption>): Promise<JobStatus> {
    const { machineLearning } = await this.getConfig({ withCache: true });
    if (!isCaptionEnabled(machineLearning)) {
      return JobStatus.Skipped;
    }

    const asset = await this.assetJobRepository.getForOcr(id);
    if (!asset?.previewFile) {
      return JobStatus.Failed;
    }

    if (asset.visibility === AssetVisibility.Hidden) {
      return JobStatus.Skipped;
    }

    const [existing] = await this.captionRepository.getForRender([id]);
    const { caption, phrases } = await this.machineLearningRepository.caption(asset.previewFile, {
      modelName: machineLearning.caption.modelName,
      grounding: true,
      caption: existing?.caption,
    });
    await this.captionRepository.upsertCaption(id, caption.trim(), phrases);
    await this.jobRepository.queue({ name: JobName.CaptionSearch, data: { id } });
    return JobStatus.Success;
  }

  @OnJob({ name: JobName.CaptionSearchQueueAll, queue: QueueName.Caption })
  async handleQueueCaptionSearch(data: JobOf<JobName.CaptionSearchQueueAll>): Promise<JobStatus> {
    const { machineLearning } = await this.getConfig({ withCache: false });
    if (!isCaptionEnabled(machineLearning)) {
      return JobStatus.Skipped;
    }

    for await (const assets of batched(this.captionRepository.streamForCaptionSearch(data?.personGroupId))) {
      await this.jobRepository.queueAll(assets.map(({ id }) => ({ name: JobName.CaptionSearch, data: { id } })));
    }

    return JobStatus.Success;
  }

  @OnJob({ name: JobName.CaptionSearch, queue: QueueName.Caption })
  async handleCaptionSearch({ id }: JobOf<JobName.CaptionSearch>): Promise<JobStatus> {
    const { machineLearning } = await this.getConfig({ withCache: true });
    if (!isCaptionEnabled(machineLearning)) {
      return JobStatus.Skipped;
    }

    const [row] = await this.captionRepository.getForRender([id]);
    if (!row) {
      return JobStatus.Skipped;
    }

    const text = renderCaption(row.caption, row.phrases, row.faces);
    const current = await this.captionRepository.getSearchText(id);
    if (current?.text === text) {
      return JobStatus.Skipped;
    }

    const embedding = await this.machineLearningRepository.encodeCaptionText(text, {
      modelName: machineLearning.caption.searchModelName,
      prefix: 'passage',
    });
    await this.captionRepository.upsertSearch(id, text, embedding);
    return JobStatus.Success;
  }

  @OnEvent({ name: 'PersonNameChange' })
  async onPersonNameChange({ personGroupId }: ArgOf<'PersonNameChange'>) {
    await this.jobRepository.queue({ name: JobName.CaptionSearchQueueAll, data: { personGroupId } });
  }

  @OnEvent({ name: 'FacesAssign' })
  async onFacesAssign({ faceIds }: ArgOf<'FacesAssign'>) {
    const assetIds = await this.captionRepository.getAssetIdsForFaces(faceIds);
    await this.jobRepository.queueAll(assetIds.map((id) => ({ name: JobName.CaptionSearch, data: { id } })));
  }
}
