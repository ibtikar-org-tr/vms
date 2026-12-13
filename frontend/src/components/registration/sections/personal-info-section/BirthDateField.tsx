import { DateInput } from "../../../DateInput";

type BirthDateFieldProps = {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
};
export function BirthDateField({
  id,
  label,
  value,
  onChange,
  required = false,
}: BirthDateFieldProps) {
  return (
    <label
      htmlFor={id}
      className="min-w-0 flex flex-col gap-2 text-sm font-medium text-slate-700"
    >
      <span>
        {label}
        {required && (
          <span className="mr-1 font-bold text-red-600" aria-hidden="true">
            *
          </span>
        )}
      </span>
      <DateInput
        id={id}
        type="date"
        value={value}
        onValueChange={onChange}
        required={required}
        className="h-11 rounded-xl border border-slate-300 bg-white px-3 text-sm"
      />
      <span className="text-xs font-normal text-slate-500">
        اليوم ثم الشهر ثم السنة، أو اختر من التقويم۔
      </span>
    </label>
  );
}
