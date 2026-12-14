import request from 'supertest';
import { CalendarController } from 'src/controllers/calendar.controller.js';
import { CalendarService } from 'src/services/calendar.service.js';
import { ControllerContext, controllerSetup, mockBaseService } from 'test/utils.js';

describe(CalendarController.name, () => {
  let ctx: ControllerContext;
  const service = mockBaseService(CalendarService);

  beforeAll(async () => {
    ctx = await controllerSetup(CalendarController, [{ provide: CalendarService, useValue: service }]);
    return () => ctx.close();
  });

  beforeEach(() => {
    service.resetAllMocks();
    ctx.reset();
  });

  describe('GET /calendars', () => {
    it('should be an authenticated route', async () => {
      await request(ctx.getHttpServer()).get('/calendars');
      expect(ctx.authenticate).toHaveBeenCalled();
    });
  });

  describe('POST /calendars', () => {
    it('should require a url or a file', async () => {
      const { status } = await request(ctx.getHttpServer()).post('/calendars').send({ name: 'Familie' });
      expect(status).toBe(400);
    });

    it('should reject other protocols', async () => {
      const { status } = await request(ctx.getHttpServer())
        .post('/calendars')
        .send({ name: 'Familie', url: 'file:///etc/passwd' });
      expect(status).toBe(400);
    });

    it('should accept webcal addresses', async () => {
      const { status } = await request(ctx.getHttpServer())
        .post('/calendars')
        .send({ name: 'Familie', url: 'webcal://example.com/basic.ics' });
      expect(status).not.toBe(400);
      expect(service.create).toHaveBeenCalled();
    });
  });

  describe('DELETE /calendars/:id', () => {
    it('should require a uuid', async () => {
      const { status } = await request(ctx.getHttpServer()).delete('/calendars/123');
      expect(status).toBe(400);
    });
  });
});
