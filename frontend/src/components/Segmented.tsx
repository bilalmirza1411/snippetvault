import type { CSSProperties } from "react";

type Option<T extends string> = { value: T; label: string };

type Props<T extends string> = {
  options: Option<T>[];
  value: T;
  onChange: (value: T) => void;
};

export default function Segmented<T extends string>({
  options,
  value,
  onChange,
}: Props<T>) {
  const index = options.findIndex((o) => o.value === value);
  return (
    <div
      className="seg"
      style={{ "--n": options.length, "--i": index } as CSSProperties}
    >
      <span className="seg-pill" />
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          className={o.value === value ? "seg-btn active" : "seg-btn"}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
