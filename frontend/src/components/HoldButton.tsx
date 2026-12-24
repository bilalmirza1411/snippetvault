import { useEffect, useRef, useState } from "react";
import type { CSSProperties, KeyboardEvent } from "react";

type Props = {
  onConfirm: () => void;
  label?: string; // e.g. "Delete"
  holdMs?: number; // how long to hold
};

export default function HoldButton({
  onConfirm,
  label = "Delete",
  holdMs = 800,
}: Props) {
  const [holding, setHolding] = useState(false);
  const [hint, setHint] = useState(false);
  const timer = useRef<number | null>(null);

  // if the button disappears mid-hold, don't fire later
  useEffect(() => {
    return () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    };
  }, []);

  function start() {
    if (timer.current !== null) return; // already holding
    setHint(false);
    setHolding(true);
    timer.current = window.setTimeout(() => {
      timer.current = null;
      setHolding(false);
      onConfirm(); // held long enough
    }, holdMs);
  }

  function cancel() {
    if (timer.current === null) return; // nothing pending
    window.clearTimeout(timer.current);
    timer.current = null;
    setHolding(false);
    setHint(true); // released early: remind them how it works
    window.setTimeout(() => setHint(false), 1600);
  }

  function handleKeyDown(e: KeyboardEvent<HTMLButtonElement>) {
    if ((e.key === " " || e.key === "Enter") && !e.repeat) {
      e.preventDefault();
      start();
    }
  }

  function handleKeyUp(e: KeyboardEvent<HTMLButtonElement>) {
    if (e.key === " " || e.key === "Enter") cancel();
  }

  return (
    <button
      type="button"
      className={holding ? "hold holding" : "hold"}
      style={{ "--hold-ms": `${holdMs}ms` } as CSSProperties}
      onPointerDown={start}
      onPointerUp={cancel}
      onPointerLeave={cancel}
      onPointerCancel={cancel}
      onKeyDown={handleKeyDown}
      onKeyUp={handleKeyUp}
      onBlur={cancel}
      onContextMenu={(e) => e.preventDefault()} // stops the long-press menu on phones
    >
      <span className="hold-fill" />
      <span className="hold-label">
        {holding
          ? "Keep holding…"
          : hint
            ? `Hold to ${label.toLowerCase()}`
            : label}
      </span>
    </button>
  );
}
