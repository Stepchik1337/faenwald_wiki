export function StateSeal({ name }: { name: string }) {
  return (
    <span className="state-seal" aria-hidden>
      {name.slice(0, 1)}
    </span>
  );
}
