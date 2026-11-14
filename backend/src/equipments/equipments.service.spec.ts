import { BadRequestException } from '@nestjs/common';
import { EquipmentsService } from './equipments.service';
import {
  Equipment,
  EquipmentStatus,
  EquipmentType,
} from './entities/equipment.entity';

describe('EquipmentsService — Grupo 2 (Padronização de Bicicletas B-)', () => {
  let service: EquipmentsService;
  let equipmentsRepository: any;
  let auditLogsService: any;
  let cloudinaryService: any;

  beforeEach(() => {
    equipmentsRepository = {
      findOne: jest.fn(),
      create: jest.fn((data) => ({ id: 'eq-1', ...data })),
      save: jest.fn(async (data) => ({ id: 'eq-1', ...data })),
      find: jest.fn(),
    };

    auditLogsService = {
      register: jest.fn().mockResolvedValue(undefined),
    };

    cloudinaryService = {
      uploadFile: jest.fn(),
      deleteFile: jest.fn(),
    };

    service = new EquipmentsService(
      equipmentsRepository,
      auditLogsService,
      cloudinaryService,
    );
  });

  describe('Validação de código de bicicletas (B-)', () => {
    it.each(['B-01', 'B-02', 'B-13', 'B-60', 'B-125'])(
      'deve aceitar identificadores válidos para bicicleta: %s',
      async (validCode) => {
        equipmentsRepository.findOne.mockResolvedValue(null);

        const result = await service.create({
          type: EquipmentType.BIKE,
          code: validCode,
          name: `Bicicleta ${validCode}`,
        });

        expect(result.code).toBe(validCode);
        expect(equipmentsRepository.save).toHaveBeenCalled();
      },
    );

    it.each(['BIKE-01', 'BC-10', '60', 'BICICLETA-05', 'B-', 'B-12A', 'b-01'])(
      'deve rejeitar identificadores inválidos para bicicleta: %s',
      async (invalidCode) => {
        await expect(
          service.create({
            type: EquipmentType.BIKE,
            code: invalidCode,
            name: 'Bicicleta Teste',
          }),
        ).rejects.toThrow(BadRequestException);

        expect(equipmentsRepository.save).not.toHaveBeenCalled();
      },
    );

    it.each([
      { type: EquipmentType.HELMET, code: 'CAP-01', name: 'Capacete 01' },
      { type: EquipmentType.LOCK, code: 'TR-10', name: 'Trava 10' },
      { type: EquipmentType.KEY, code: 'CHAVE-05', name: 'Chave 05' },
    ])(
      'não deve aplicar a restrição B- a outros equipamentos ($type: $code)',
      async ({ type, code, name }) => {
        equipmentsRepository.findOne.mockResolvedValue(null);

        const result = await service.create({
          type,
          code,
          name,
        });

        expect(result.code).toBe(code);
        expect(result.type).toBe(type);
      },
    );

    it('não deve permitir duplicação de identificadores', async () => {
      equipmentsRepository.findOne.mockResolvedValue({
        id: 'existing-id',
        code: 'B-01',
      });

      await expect(
        service.create({
          type: EquipmentType.BIKE,
          code: 'B-01',
          name: 'Bicicleta Duplicada',
        }),
      ).rejects.toThrow('Já existe um equipamento com este código.');
    });

    it('deve validar formato B- também na atualização (update) quando o tipo final for bicicleta', async () => {
      const existingBike: Partial<Equipment> = {
        id: 'bike-legacy',
        type: EquipmentType.BIKE,
        code: 'BIKE-01',
        name: 'Bicicleta Antiga',
        status: EquipmentStatus.AVAILABLE,
      };

      jest.spyOn(service, 'findOne').mockResolvedValue(existingBike as Equipment);
      equipmentsRepository.findOne.mockResolvedValue(null);

      await expect(
        service.update('bike-legacy', {
          code: 'BC-10',
        }),
      ).rejects.toThrow(BadRequestException);

      const updated = await service.update('bike-legacy', {
        code: 'B-10',
      });

      expect(updated.code).toBe('B-10');
    });

    it('deve identificar registros antigos incompatíveis sem modificá-los automaticamente', async () => {
      equipmentsRepository.find.mockResolvedValue([
        { id: '1', type: EquipmentType.BIKE, code: 'B-01', name: 'Bike 1' },
        { id: '2', type: EquipmentType.BIKE, code: 'BIKE-01', name: 'Bike Legada 1' },
        { id: '3', type: EquipmentType.BIKE, code: 'BC-10', name: 'Bike Legada 2' },
      ]);

      const incompatible = await service.findIncompatibleBikes();

      expect(incompatible).toHaveLength(2);
      expect(incompatible.map((b: any) => b.code)).toEqual(['BIKE-01', 'BC-10']);
      expect(equipmentsRepository.save).not.toHaveBeenCalled();
    });
  });
});
