import { playerGuides } from "@/domain/platform-search";
import Link from "next/link";
export const metadata = { title: "Руководство игрока" };
export default function Help() {
  return (
    <main className="player-help" id="content">
      <h1>Руководство игрока</h1>
      {playerGuides.map((g) => (
        <section key={g.id} id={g.id}>
          <h2>{g.title}</h2>
          <p>{g.text}</p>
        </section>
      ))}
      <Link href="/states">Данные о государстве →</Link>
    </main>
  );
}
