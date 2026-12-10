import Link from "next/link";

export function PlatformPlaceholder({ title }: { title: string }) {
  return (
    <section className="platform-placeholder" aria-labelledby="platform-title">
      <h1 id="platform-title">{title}</h1>
      <p className="muted">Раздел находится в разработке.</p>
      <Link href="/">← На главную</Link>
    </section>
  );
}
