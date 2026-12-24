export default function SkeletonCard() {
  return (
    <li className="card skeleton" aria-hidden="true">
      <div className="sk sk-title" />
      <div className="sk sk-line" />
      <div className="sk sk-line short" />
    </li>
  );
}
