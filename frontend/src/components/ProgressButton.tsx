export type Status = "idle" | "loading" | "done";

type Props = {
  status: Status;
  idle: string;
  loading?: string;
  done?: string;
};

export default function ProgressButton({
  status,
  idle,
  loading = "Saving…",
  done = "Saved ✓",
}: Props) {
  const text = status === "idle" ? idle : status === "loading" ? loading : done;
  return (
    <button
      type="submit"
      className={`pbtn ${status}`}
      disabled={status !== "idle"}
    >
      <span className="pbtn-bar" />
      <span className="pbtn-text">{text}</span>
    </button>
  );
}
