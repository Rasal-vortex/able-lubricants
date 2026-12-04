export type LiquidQuantityEntryUnit = "L" | "ml";

export const SMALL_QUANTITY_UNITS_PER_BASE_UNIT = 1000;

export const quantityEntryScale = (
  measurementType: string | undefined,
  liquidEntryUnit: LiquidQuantityEntryUnit,
) =>
  measurementType === "WEIGHT" ||
  (measurementType === "LIQUID" && liquidEntryUnit === "ml")
    ? SMALL_QUANTITY_UNITS_PER_BASE_UNIT
    : 1;

export const quantityEntryUsesWholeNumbers = (
  measurementType: string | undefined,
  liquidEntryUnit: LiquidQuantityEntryUnit,
) =>
  measurementType === "WEIGHT" ||
  (measurementType === "LIQUID" && liquidEntryUnit === "ml");

export const quantityEntryUnitLabel = (
  measurementType: string | undefined,
  liquidEntryUnit: LiquidQuantityEntryUnit,
  baseUnitLabel: string,
) => {
  if (measurementType === "WEIGHT") return "g";
  if (measurementType === "LIQUID") return liquidEntryUnit;
  return baseUnitLabel;
};
