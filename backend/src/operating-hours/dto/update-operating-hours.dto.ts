export interface OperatingHourPeriodInputDto {
  openTime: string;
  closeTime: string;
}

export interface UpdateOperatingHourItemDto {
  dayOfWeek: number;
  isOpen: boolean;
  openTime?: string | null;
  closeTime?: string | null;
  periods?: OperatingHourPeriodInputDto[];
}

export interface UpdateOperatingHoursDto {
  hours: UpdateOperatingHourItemDto[];
}
