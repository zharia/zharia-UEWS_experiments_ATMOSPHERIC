import React from 'react';

interface PrecisionSliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  formatValue?: (v: number) => string;
  onChange: (val: number) => void;
  disabled?: boolean;
}

export const PrecisionSlider: React.FC<PrecisionSliderProps> = ({
  label,
  value,
  min,
  max,
  step,
  unit = '',
  formatValue,
  onChange,
  disabled = false,
}) => {
  const display = formatValue
    ? formatValue(value)
    : `${step >= 1 ? Math.round(value) : value.toFixed(step >= 0.1 ? 1 : 2)}${unit}`;

  return (
    <label className={`flex flex-col gap-1.5 ${disabled ? 'opacity-45 pointer-events-none' : ''}`}>
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="text-slate-300 font-medium truncate">{label}</span>
        <span className="font-mono-tabular text-[11px] text-slate-400 whitespace-nowrap shrink-0">
          {display}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="atmo-slider"
      />
    </label>
  );
};
