import { JobName, JobStatus } from 'src/enum.js';
import { CaptionService } from 'src/services/caption.service.js';
import { AuthFactory } from 'test/factories/auth.factory.js';
import { systemConfigStub } from 'test/fixtures/system-config.stub.js';
import { ServiceMocks, makeStream, newTestService } from 'test/utils.js';

describe(CaptionService.name, () => {
  let sut: CaptionService;
  let mocks: ServiceMocks;

  const row = {
    assetId: 'asset-1',
    caption: 'A man and a little girl sitting on a bed.',
    phrases: [
      { phrase: 'A man', boxes: [[0.6, 0, 1, 0.4]] },
      { phrase: 'a little girl', boxes: [[0, 0.1, 0.5, 1]] },
    ],
    faces: [{ name: 'Samira', x1: 0.1, y1: 0.2, x2: 0.2, y2: 0.3 }],
  } as const;

  beforeEach(() => {
    ({ sut, mocks } = newTestService(CaptionService));
    mocks.caption.getForRender.mockResolvedValue([row as any]);
  });

  describe('getCaption', () => {
    it('should return the caption with names', async () => {
      const auth = AuthFactory.create();
      mocks.access.asset.checkOwnerAccess.mockResolvedValue(new Set(['asset-1']));

      await expect(sut.getCaption(auth, 'asset-1')).resolves.toEqual({
        caption: 'A man and Samira sitting on a bed.',
      });
    });

    it('should return null without a caption', async () => {
      const auth = AuthFactory.create();
      mocks.access.asset.checkOwnerAccess.mockResolvedValue(new Set(['asset-1']));
      mocks.caption.getForRender.mockResolvedValue([]);

      await expect(sut.getCaption(auth, 'asset-1')).resolves.toEqual({ caption: null });
    });
  });

  describe('handleQueueCaption', () => {
    it('should skip when captions are disabled', async () => {
      mocks.systemMetadata.get.mockResolvedValue(systemConfigStub.machineLearningDisabled);

      await expect(sut.handleQueueCaption({})).resolves.toBe(JobStatus.Skipped);
      expect(mocks.caption.streamForCaption).not.toHaveBeenCalled();
    });

    it('should queue assets without grounding', async () => {
      mocks.caption.streamForCaption.mockReturnValue(makeStream([{ id: 'asset-1', caption: null }]));

      await expect(sut.handleQueueCaption({})).resolves.toBe(JobStatus.Success);
      expect(mocks.caption.deleteAllCaptions).not.toHaveBeenCalled();
      expect(mocks.job.queueAll).toHaveBeenCalledWith([{ name: JobName.Caption, data: { id: 'asset-1' } }]);
    });

    it('should delete all captions when forced', async () => {
      mocks.caption.streamForCaption.mockReturnValue(makeStream([]));

      await sut.handleQueueCaption({ force: true });

      expect(mocks.caption.deleteAllCaptions).toHaveBeenCalled();
      expect(mocks.caption.streamForCaption).toHaveBeenCalledWith(true);
    });
  });

  describe('handleCaption', () => {
    it('should fail without a preview', async () => {
      mocks.assetJob.getForOcr.mockResolvedValue(void 0);

      await expect(sut.handleCaption({ id: 'asset-1' })).resolves.toBe(JobStatus.Failed);
    });

    it('should caption and ground a new photo', async () => {
      mocks.assetJob.getForOcr.mockResolvedValue({ previewFile: '/preview.jpg', visibility: 'timeline' } as any);
      mocks.caption.getForRender.mockResolvedValue([]);
      mocks.machineLearning.caption.mockResolvedValue({ caption: ' A dog. ', phrases: [] });

      await expect(sut.handleCaption({ id: 'asset-1' })).resolves.toBe(JobStatus.Success);
      expect(mocks.machineLearning.caption).toHaveBeenCalledWith('/preview.jpg', {
        modelName: 'Florence-2-base',
        grounding: true,
        caption: undefined,
      });
      expect(mocks.caption.upsertCaption).toHaveBeenCalledWith('asset-1', 'A dog.', []);
      expect(mocks.job.queue).toHaveBeenCalledWith({ name: JobName.CaptionSearch, data: { id: 'asset-1' } });
    });

    it('should reuse an existing caption for grounding', async () => {
      mocks.assetJob.getForOcr.mockResolvedValue({ previewFile: '/preview.jpg', visibility: 'timeline' } as any);
      mocks.machineLearning.caption.mockResolvedValue({ caption: row.caption, phrases: [] });

      await sut.handleCaption({ id: 'asset-1' });

      expect(mocks.machineLearning.caption).toHaveBeenCalledWith(
        '/preview.jpg',
        expect.objectContaining({ caption: row.caption }),
      );
    });
  });

  describe('handleCaptionSearch', () => {
    it('should embed the caption with names', async () => {
      mocks.caption.getSearchText.mockResolvedValue(void 0);
      mocks.machineLearning.encodeCaptionText.mockResolvedValue('[0.1]');

      await expect(sut.handleCaptionSearch({ id: 'asset-1' })).resolves.toBe(JobStatus.Success);
      expect(mocks.machineLearning.encodeCaptionText).toHaveBeenCalledWith('A man and Samira sitting on a bed.', {
        modelName: 'multilingual-e5-small',
        prefix: 'passage',
      });
      expect(mocks.caption.upsertSearch).toHaveBeenCalledWith('asset-1', 'A man and Samira sitting on a bed.', '[0.1]');
    });

    it('should skip when the text did not change', async () => {
      mocks.caption.getSearchText.mockResolvedValue({ text: 'A man and Samira sitting on a bed.' });

      await expect(sut.handleCaptionSearch({ id: 'asset-1' })).resolves.toBe(JobStatus.Skipped);
      expect(mocks.machineLearning.encodeCaptionText).not.toHaveBeenCalled();
    });

    it('should skip without a caption', async () => {
      mocks.caption.getForRender.mockResolvedValue([]);

      await expect(sut.handleCaptionSearch({ id: 'asset-1' })).resolves.toBe(JobStatus.Skipped);
    });
  });

  describe('events', () => {
    it('should update search texts after a person was renamed', async () => {
      await sut.onPersonNameChange({ personGroupId: 'person-1' });

      expect(mocks.job.queue).toHaveBeenCalledWith({
        name: JobName.CaptionSearchQueueAll,
        data: { personGroupId: 'person-1' },
      });
    });

    it('should update search texts after faces were assigned', async () => {
      mocks.caption.getAssetIdsForFaces.mockResolvedValue(['asset-1']);

      await sut.onFacesAssign({ faceIds: ['face-1'] });

      expect(mocks.job.queueAll).toHaveBeenCalledWith([{ name: JobName.CaptionSearch, data: { id: 'asset-1' } }]);
    });
  });
});
