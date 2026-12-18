import request from 'supertest';
import { ViewController } from 'src/controllers/view.controller.js';
import { ViewService } from 'src/services/view.service.js';
import { ControllerContext, controllerSetup, mockBaseService } from 'test/utils.js';

describe(ViewController.name, () => {
  let ctx: ControllerContext;
  const service = mockBaseService(ViewService);

  beforeAll(async () => {
    ctx = await controllerSetup(ViewController, [{ provide: ViewService, useValue: service }]);
    return () => ctx.close();
  });

  beforeEach(() => {
    service.resetAllMocks();
    ctx.reset();
  });

  describe('GET /view/folder/exclusions', () => {
    it('should be an authenticated route', async () => {
      await request(ctx.getHttpServer()).get('/view/folder/exclusions');
      expect(ctx.authenticate).toHaveBeenCalled();
    });
  });

  describe('PUT /view/folder/exclusions', () => {
    it('should be an authenticated route', async () => {
      await request(ctx.getHttpServer()).put('/view/folder/exclusions').send({ path: '/photos/junk' });
      expect(ctx.authenticate).toHaveBeenCalled();
    });

    it('should require a path', async () => {
      const { status } = await request(ctx.getHttpServer()).put('/view/folder/exclusions').send({ path: ' ' });
      expect(status).toBe(400);
    });

    it('should exclude the folder', async () => {
      const { status } = await request(ctx.getHttpServer())
        .put('/view/folder/exclusions')
        .send({ path: '/photos/junk' });
      expect(status).toBe(204);
      expect(service.excludeFolder).toHaveBeenCalledWith(undefined, { path: '/photos/junk' });
    });
  });

  describe('DELETE /view/folder/exclusions', () => {
    it('should be an authenticated route', async () => {
      await request(ctx.getHttpServer()).delete('/view/folder/exclusions').send({ path: '/photos/junk' });
      expect(ctx.authenticate).toHaveBeenCalled();
    });

    it('should include the folder', async () => {
      const { status } = await request(ctx.getHttpServer())
        .delete('/view/folder/exclusions')
        .send({ path: '/photos/junk' });
      expect(status).toBe(204);
      expect(service.includeFolder).toHaveBeenCalledWith(undefined, { path: '/photos/junk' });
    });
  });
});
