type UnitLabelSource = {
  name?: string | null;
  symbol?: string | null;
  unitName?: string | null;
  unitSymbol?: string | null;
  unit?: string | null;
  measurementType?: string | null;
  unitMeasurementType?: string | null;
} | null | undefined;

export const getUnitPricingLabel = (unit: UnitLabelSource): string => {
  if (!unit) return "";
  const measurementType = unit.measurementType ?? unit.unitMeasurementType;
  if (measurementType === "WEIGHT") return "kg";
  if (measurementType === "LIQUID") return "L";
  return unit.symbol?.trim() || unit.unitSymbol?.trim() || unit.unit?.trim() || unit.name?.trim() || unit.unitName?.trim() || "";
};

export const quantityColumnLabel = (unitLabel: string, available = false) => {
  const label = available ? "Quantity (Available)" : "Quantity";
  return unitLabel ? `${label} (${unitLabel})` : label;
};

export const priceColumnLabel = (label: string, unitLabel: string) =>
  unitLabel ? `${label} / ${unitLabel}` : label;
