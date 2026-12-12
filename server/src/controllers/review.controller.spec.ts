import request from 'supertest';
import { ReviewController } from 'src/controllers/review.controller.js';
import { CaptionService } from 'src/services/caption.service.js';
import { ReviewService } from 'src/services/review.service.js';
import { ControllerContext, controllerSetup, mockBaseService } from 'test/utils.js';

describe(ReviewController.name, () => {
  let ctx: ControllerContext;
  const service = mockBaseService(ReviewService);
  const captionService = mockBaseService(CaptionService);

  beforeAll(async () => {
    ctx = await controllerSetup(ReviewController, [
      { provide: ReviewService, useValue: service },
      { provide: CaptionService, useValue: captionService },
    ]);
    return () => ctx.close();
  });

  beforeEach(() => {
    service.resetAllMocks();
    captionService.resetAllMocks();
    ctx.reset();
  });

  describe('POST /review/analyze', () => {
    it('should be an authenticated route', async () => {
      await request(ctx.getHttpServer()).post('/review/analyze');
      expect(ctx.authenticate).toHaveBeenCalled();
    });

    it('should require at least one asset', async () => {
      const { status } = await request(ctx.getHttpServer()).post('/review/analyze').send({ assetIds: [] });
      expect(status).toBe(400);
    });

    it('should require uuids', async () => {
      const { status } = await request(ctx.getHttpServer())
        .post('/review/analyze')
        .send({ assetIds: ['123'] });
      expect(status).toBe(400);
    });
  });

  describe('POST /review/sort', () => {
    it('should be an authenticated route', async () => {
      await request(ctx.getHttpServer()).post('/review/sort');
      expect(ctx.authenticate).toHaveBeenCalled();
    });

    it('should require a folder path', async () => {
      const { status } = await request(ctx.getHttpServer())
        .post('/review/sort')
        .send({ assetIds: ['3fe388e4-2078-44d7-b36c-39d9dee3a657'] });
      expect(status).toBe(400);
    });
  });

  describe('GET /review/captions/:id', () => {
    it('should require a uuid', async () => {
      const { status } = await request(ctx.getHttpServer()).get('/review/captions/123');
      expect(status).toBe(400);
    });
  });
});
