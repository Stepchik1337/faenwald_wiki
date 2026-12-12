import Link from "next/link";

export default function OfficeNotFound() {
  return (
    <section>
      <h1>Раздел недоступен</h1>
      <p>Запись отсутствует или у вас нет доступа.</p>
      <Link href="/catalog">Открыть энциклопедию</Link>
    </section>
  );
}
