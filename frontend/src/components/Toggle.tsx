type Props = {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: string;
};

export default function Toggle({ checked, onChange, label }: Props) {
  return (
    <label className="toggle-row">
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        className={checked ? "toggle on" : "toggle"}
        onClick={() => onChange(!checked)}
      >
        <span className="knob" />
      </button>
      {label}
    </label>
  );
}
