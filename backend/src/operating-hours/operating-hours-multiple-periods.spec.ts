import { BadRequestException } from '@nestjs/common';
import { OperatingHoursService } from './operating-hours.service';
import { WeekDay } from './entities/operating-hour.entity';

describe('OperatingHoursService — Múltiplos períodos por dia e fuso America/Sao_Paulo', () => {
  let service: OperatingHoursService;
  let hoursRepo: any;
  let periodsRepo: any;
  let auditLogsService: any;
  let realtimeGateway: any;
  let storedHours: any[];

  beforeEach(() => {
    storedHours = [
      { id: 'h-0', dayOfWeek: WeekDay.SUNDAY, isOpen: false, openTime: null, closeTime: null, periods: [] },
      {
        id: 'h-1',
        dayOfWeek: WeekDay.MONDAY,
        isOpen: true,
        openTime: '08:00',
        closeTime: '18:00',
        periods: [
          { id: 'p-1', openTime: '08:00', closeTime: '12:00', sortOrder: 0 },
          { id: 'p-2', openTime: '15:00', closeTime: '18:00', sortOrder: 1 },
        ],
      },
      {
        id: 'h-2',
        dayOfWeek: WeekDay.TUESDAY,
        isOpen: true,
        openTime: '08:00',
        closeTime: '18:00',
        periods: [{ id: 'p-3', openTime: '08:00', closeTime: '18:00', sortOrder: 0 }],
      },
      { id: 'h-3', dayOfWeek: WeekDay.WEDNESDAY, isOpen: false, openTime: null, closeTime: null, periods: [] },
      {
        id: 'h-4',
        dayOfWeek: WeekDay.THURSDAY,
        isOpen: true,
        openTime: '09:00',
        closeTime: '17:00',
        periods: [
          { id: 'p-4', openTime: '09:00', closeTime: '11:30', sortOrder: 0 },
          { id: 'p-5', openTime: '14:00', closeTime: '17:00', sortOrder: 1 },
        ],
      },
      {
        id: 'h-5',
        dayOfWeek: WeekDay.FRIDAY,
        isOpen: true,
        openTime: '08:00',
        closeTime: '12:00',
        periods: [{ id: 'p-6', openTime: '08:00', closeTime: '12:00', sortOrder: 0 }],
      },
      { id: 'h-6', dayOfWeek: WeekDay.SATURDAY, isOpen: false, openTime: null, closeTime: null, periods: [] },
    ];

    hoursRepo = {
      count: jest.fn().mockResolvedValue(7),
      find: jest.fn(async () => storedHours),
      findOne: jest.fn(async ({ where: { dayOfWeek } }: any) =>
        storedHours.find((h) => h.dayOfWeek === dayOfWeek),
      ),
      create: jest.fn((data: any) => data),
      save: jest.fn(async (entity: any) => {
        const idx = storedHours.findIndex((h) => h.dayOfWeek === entity.dayOfWeek);
        if (idx >= 0) {
          storedHours[idx] = { ...storedHours[idx], ...entity };
          return storedHours[idx];
        }
        storedHours.push(entity);
        return entity;
      }),
    };

    periodsRepo = {
      delete: jest.fn(async ({ operatingHourId }: any) => {
        const h = storedHours.find((x) => x.id === operatingHourId);
        if (h) h.periods = [];
      }),
      create: jest.fn((data: any) => data),
      save: jest.fn(async (items: any[]) => {
        if (items.length > 0) {
          const h = storedHours.find((x) => x.id === items[0].operatingHourId);
          if (h) h.periods = items;
        }
        return items;
      }),
    };

    auditLogsService = { register: jest.fn().mockResolvedValue(undefined) };
    realtimeGateway = { emitToAll: jest.fn() };

    service = new OperatingHoursService(
      hoursRepo,
      auditLogsService,
      periodsRepo,
      undefined,
      realtimeGateway,
    );
  });

  describe('Validação e ordenação automática de períodos', () => {
    it('deve aceitar múltiplos períodos fora de ordem e salvá-los ordenados cronologicamente', async () => {
      const updated = await service.updateAll({
        hours: [
          {
            dayOfWeek: WeekDay.MONDAY,
            isOpen: true,
            periods: [
              { openTime: '15:00', closeTime: '18:00' },
              { openTime: '08:00', closeTime: '12:00' },
            ],
          },
        ],
      });

      const monday = updated.find((h) => h.dayOfWeek === WeekDay.MONDAY)!;
      expect(monday.isOpen).toBe(true);
      expect(monday.openTime).toBe('08:00');
      expect(monday.closeTime).toBe('18:00');
      expect(monday.periods.map((p) => `${p.openTime}-${p.closeTime}`)).toEqual([
        '08:00-12:00',
        '15:00-18:00',
      ]);
      expect(realtimeGateway.emitToAll).toHaveBeenCalledWith(
        'operating-hours.updated',
        expect.any(Object),
      );
      expect(auditLogsService.register).toHaveBeenCalled();
    });

    it('deve rejeitar períodos sobrepostos', async () => {
      await expect(
        service.updateAll({
          hours: [
            {
              dayOfWeek: WeekDay.MONDAY,
              isOpen: true,
              periods: [
                { openTime: '08:00', closeTime: '13:00' },
                { openTime: '12:00', closeTime: '18:00' },
              ],
            },
          ],
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('deve rejeitar períodos duplicados', async () => {
      await expect(
        service.updateAll({
          hours: [
            {
              dayOfWeek: WeekDay.MONDAY,
              isOpen: true,
              periods: [
                { openTime: '08:00', closeTime: '12:00' },
                { openTime: '08:00', closeTime: '12:00' },
              ],
            },
          ],
        }),
      ).rejects.toThrow('Período duplicado');
    });

    it('deve rejeitar abertura maior ou igual ao encerramento e horários inválidos', async () => {
      await expect(
        service.updateAll({
          hours: [
            {
              dayOfWeek: WeekDay.TUESDAY,
              isOpen: true,
              periods: [{ openTime: '14:00', closeTime: '12:00' }],
            },
          ],
        }),
      ).rejects.toThrow('anterior ao horário de encerramento');

      await expect(
        service.updateAll({
          hours: [
            {
              dayOfWeek: WeekDay.TUESDAY,
              isOpen: true,
              periods: [{ openTime: '25:00', closeTime: '26:00' }],
            },
          ],
        }),
      ).rejects.toThrow('Horário inválido');
    });

    it('deve permitir dia sem nenhum período, marcando-o como fechado', async () => {
      const updated = await service.updateAll({
        hours: [
          {
            dayOfWeek: WeekDay.WEDNESDAY,
            isOpen: true,
            periods: [],
          },
        ],
      });

      const wednesday = updated.find((h) => h.dayOfWeek === WeekDay.WEDNESDAY)!;
      expect(wednesday.isOpen).toBe(false);
      expect(wednesday.periods).toEqual([]);
      expect(wednesday.openTime).toBeNull();
      expect(wednesday.closeTime).toBeNull();
    });
  });

  describe('Status dinâmico em America/Sao_Paulo e intervalos fechados', () => {
    it('deve indicar Aberto agora durante o período da manhã (inclusive 08:00)', async () => {
      // Segunda-feira 2026-12-07 às 08:00 BRT (11:00 UTC)
      const mondayAt0800 = OperatingHoursService.buildSaoPauloDateTime('2026-12-07', '08:00');
      const status = await service.getCurrentStatus(mondayAt0800);

      expect(status.isOpenNow).toBe(true);
      expect(status.statusCode).toBe('open_now');
      expect(status.message).toBe('Aberto agora. Atendimento até às 12h00.');
    });

    it('deve indicar Fechado agora no intervalo fechado (12:00 exato e 13:30) com reabertura hoje às 15h00', async () => {
      const mondayAt1200 = OperatingHoursService.buildSaoPauloDateTime('2026-12-07', '12:00');
      const statusBoundary = await service.getCurrentStatus(mondayAt1200);
      expect(statusBoundary.isOpenNow).toBe(false);
      expect(statusBoundary.statusCode).toBe('closed_reopens_today');
      expect(statusBoundary.message).toBe('Fechado agora. Reabre hoje às 15h00.');

      const mondayAt1330 = OperatingHoursService.buildSaoPauloDateTime('2026-12-07', '13:30');
      const statusMidBreak = await service.getCurrentStatus(mondayAt1330);
      expect(statusMidBreak.isOpenNow).toBe(false);
      expect(statusMidBreak.message).toBe('Fechado agora. Reabre hoje às 15h00.');
    });

    it('deve indicar próximo atendimento no dia seguinte após o encerramento do último período', async () => {
      const mondayAt1830 = OperatingHoursService.buildSaoPauloDateTime('2026-12-07', '18:30');
      const status = await service.getCurrentStatus(mondayAt1830);

      expect(status.isOpenNow).toBe(false);
      expect(status.statusCode).toBe('closed_after_hours');
      expect(status.message).toBe(
        'Fechado agora. Próximo atendimento na terça-feira, às 08h00.',
      );
    });

    it('deve indicar Fechado hoje e próximo atendimento na segunda-feira quando consultado no domingo', async () => {
      const sundayAt1000 = OperatingHoursService.buildSaoPauloDateTime('2026-12-06', '10:00');
      const status = await service.getCurrentStatus(sundayAt1000);

      expect(status.isOpenNow).toBe(false);
      expect(status.statusCode).toBe('closed_today');
      expect(status.message).toBe(
        'Fechado hoje. Próximo atendimento na segunda-feira, às 08h00.',
      );
    });

    it('deve retornar mensagem apropriada quando nenhum horário está configurado', async () => {
      const allClosed = storedHours.map((h) => ({ ...h, isOpen: false, periods: [], openTime: null, closeTime: null }));
      const status = await service.getCurrentStatus(new Date(), allClosed);

      expect(status.isOpenNow).toBe(false);
      expect(status.statusCode).toBe('no_schedule');
      expect(status.message).toBe('Nenhum horário de atendimento configurado.');
    });
  });

  describe('Agendamento de retirada e cálculo de devolução com múltiplos períodos', () => {
    it('no intervalo fechado entre 12h00 e 15h00, deve agendar retirada para o próximo período do mesmo dia (15:00 às 18:00)', async () => {
      const mondayAt1315 = OperatingHoursService.buildSaoPauloDateTime('2026-12-07', '13:15');
      const window = await service.getNextAvailablePickupWindow(mondayAt1315);

      expect(window).toEqual({
        pickupDate: '2026-12-07',
        pickupStartTime: '15:00',
        pickupEndTime: '18:00',
        dayOfWeek: WeekDay.MONDAY,
      });
    });

    it('no sábado (fechado), deve avançar a semana e agendar retirada para o primeiro período de segunda-feira (08:00 às 12:00)', async () => {
      const saturdayAt1000 = OperatingHoursService.buildSaoPauloDateTime('2026-12-05', '10:00');
      const window = await service.getNextAvailablePickupWindow(saturdayAt1000);

      expect(window).toEqual({
        pickupDate: '2026-12-07',
        pickupStartTime: '08:00',
        pickupEndTime: '12:00',
        dayOfWeek: WeekDay.MONDAY,
      });
    });

    it('deve formatar múltiplos períodos corretamente na mensagem de janela de devolução', () => {
      const monday = OperatingHoursService.buildSaoPauloDateTime('2026-12-07', '18:00');
      const summary = service.formatPeriodsSummaryForDate(monday, storedHours);
      expect(summary).toContain('das 08:00 às 12:00 e das 15:00 às 18:00');
    });

    it('dentro de um período aberto (manhã ou tarde), deve agendar retirada a partir do horário atual até o fim do período em andamento', async () => {
      const mondayAt0930 = OperatingHoursService.buildSaoPauloDateTime('2026-12-07', '09:30');
      const morningWindow = await service.getNextAvailablePickupWindow(mondayAt0930);
      expect(morningWindow).toEqual({
        pickupDate: '2026-12-07',
        pickupStartTime: '09:30',
        pickupEndTime: '12:00',
        dayOfWeek: WeekDay.MONDAY,
      });

      const mondayAt1615 = OperatingHoursService.buildSaoPauloDateTime('2026-12-07', '16:15');
      const afternoonWindow = await service.getNextAvailablePickupWindow(mondayAt1615);
      expect(afternoonWindow).toEqual({
        pickupDate: '2026-12-07',
        pickupStartTime: '16:15',
        pickupEndTime: '18:00',
        dayOfWeek: WeekDay.MONDAY,
      });
    });

    it('ao calcular devolução caindo em dia fechado (quarta-feira), deve avançar para o próximo dia aberto (quinta-feira) no encerramento do último período', async () => {
      // Terça-feira 2026-12-08 10:00 + 24h cairia em quarta-feira 2026-12-09 (fechada) -> deve avançar para quinta 2026-12-10 17:00
      const tuesdayAt1000 = OperatingHoursService.buildSaoPauloDateTime('2026-12-08', '10:00');
      const returnDate = await service.calculateValidReturnDate(tuesdayAt1000, 24);
      const spParts = OperatingHoursService.getSaoPauloParts(returnDate);
      expect(spParts.dateStr).toBe('2026-12-10');
      expect(spParts.timeStr).toBe('17:00');
    });
  });
});
