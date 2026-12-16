/** A row of buttons of which one is picked: the lobby's short choices (how many players, who can join). */
export interface SegmentsProps<T extends string | number> {
  /** What is being chosen, for screen readers. */
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onPick: (value: T) => void;
}

export function Segments<T extends string | number>({ label, options, value, onPick }: SegmentsProps<T>) {
  return (
    <div className="segments" role="group" aria-label={label}>
      {options.map((option) => (
        <button key={option.value} type="button" aria-pressed={option.value === value} onClick={() => onPick(option.value)}>
          {option.label}
        </button>
      ))}
    </div>
  );
}
