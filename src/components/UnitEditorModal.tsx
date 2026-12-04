import React, { useState } from 'react';
import { ApiUnit } from '../services/api';

type MeasurementType = ApiUnit['measurementType'];
const SUGGESTIONS: Record<MeasurementType, { name: string; symbol: string }> = {
  QUANTITY: { name: 'Piece', symbol: 'pc' },
  WEIGHT: { name: 'Kilogram', symbol: 'kg' },
  LIQUID: { name: 'Litre', symbol: 'L' },
};

interface UnitEditorModalProps {
  units: ApiUnit[];
  unit?: ApiUnit;
  onSave: (payload: { id?: string; name: string; symbol: string | null; measurementType: MeasurementType }) => Promise<void>;
  onClose: () => void;
}

export const UnitEditorModal: React.FC<UnitEditorModalProps> = ({ units, unit, onSave, onClose }) => {
  const initialType = unit?.measurementType ?? 'QUANTITY';
  const [name, setName] = useState(unit?.name ?? SUGGESTIONS[initialType].name);
  const [symbol, setSymbol] = useState(unit?.symbol ?? SUGGESTIONS[initialType].symbol);
  const [nameTouched, setNameTouched] = useState(Boolean(unit));
  const [symbolTouched, setSymbolTouched] = useState(Boolean(unit));
  const [measurementType, setMeasurementType] = useState<MeasurementType>(initialType);
  const [saving, setSaving] = useState(false);
  const [nameError, setNameError] = useState('');
  const [symbolError, setSymbolError] = useState('');
  const [formError, setFormError] = useState('');

  const save = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const normalizedName = name.trim();
    if (!normalizedName) {
      setNameError('Enter a unit name.');
      return;
    }
    if (units.some((candidate) => candidate.id !== unit?.id && candidate.name.trim().toLowerCase() === normalizedName.toLowerCase())) {
      setNameError('A unit with this name already exists.');
      return;
    }
    if (symbol.trim().length > 5) {
      setSymbolError('Symbols can be at most 5 characters.');
      return;
    }
    setSaving(true);
    setNameError('');
    setFormError('');
    try {
      await onSave({ id: unit?.id, name: normalizedName, symbol: symbol.trim() || null, measurementType });
      onClose();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'The unit could not be saved.';
      if (/duplicate|already exists|unique/i.test(message)) setNameError('A unit with this name already exists.');
      else setFormError(message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/40 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) onClose(); }}>
      <form role="dialog" aria-modal="true" aria-labelledby="unit-editor-title" onSubmit={save} className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl">
        <h2 id="unit-editor-title" className="text-lg font-semibold text-on-surface">{unit ? 'Edit unit' : 'Add unit'}</h2>
        <div className="mt-5 flex flex-col gap-4">
          <label className="flex flex-col gap-1.5 text-sm font-medium text-on-surface">Unit name
            <input autoFocus required maxLength={100} value={name} onChange={(event) => { setNameTouched(true); setName(event.target.value); setNameError(''); }} className="h-10 rounded-md border border-outline-variant/40 px-3 outline-none focus:border-primary" placeholder="e.g. Piece" aria-invalid={Boolean(nameError)} />
            {nameError && <span role="alert" className="text-xs font-normal text-error">{nameError}</span>}
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium text-on-surface">Short name <span className="font-normal text-on-surface-variant">Optional</span>
            <input maxLength={5} value={symbol} onChange={(event) => { setSymbolTouched(true); setSymbol(event.target.value.slice(0, 5)); setSymbolError(''); }} className="h-10 rounded-md border border-outline-variant/40 px-3 outline-none focus:border-primary" placeholder="e.g. pc" />
            {symbolError && <span role="alert" className="text-xs font-normal text-error">{symbolError}</span>}
          </label>
          <fieldset className="flex flex-col gap-2">
            <legend className="text-sm font-medium text-on-surface">How do you sell this product?</legend>
            {([
              ['QUANTITY', 'By quantity', 'Bottles, boxes, buckets and pieces'],
              ['WEIGHT', 'By weight', 'Kilograms and grams'],
              ['LIQUID', 'By liquid measurement', 'Litres'],
            ] as const).map(([value, label, description]) => (
              <label key={value} className={`flex cursor-pointer items-start gap-3 rounded-md border px-3 py-2 ${measurementType === value ? 'border-primary bg-primary/5' : 'border-outline-variant/40'}`}>
                <input type="radio" name="unit-measurement-type" value={value} checked={measurementType === value} onChange={() => {
                  setMeasurementType(value);
                  const suggestion = SUGGESTIONS[value];
                  if (!nameTouched) setName(suggestion.name);
                  if (!symbolTouched) setSymbol(suggestion.symbol);
                }} className="mt-0.5 accent-primary" />
                <span><span className="block text-sm font-medium text-on-surface">{label}</span><span className="text-xs font-normal text-on-surface-variant">{description}</span></span>
              </label>
            ))}
          </fieldset>
          {formError && <p role="alert" className="rounded-md bg-error-container/40 px-3 py-2 text-sm text-error">{formError}</p>}
        </div>
        <div className="mt-6 flex justify-end gap-2">
          <button type="button" disabled={saving} onClick={onClose} className="h-9 rounded-md border border-outline-variant/40 px-4 text-sm text-on-surface">Cancel</button>
          <button type="submit" disabled={saving} className="h-9 rounded-md bg-primary px-4 text-sm font-semibold text-on-primary disabled:opacity-60">{saving ? 'Saving…' : unit ? 'Save unit' : 'Add unit'}</button>
        </div>
      </form>
    </div>
  );
};
