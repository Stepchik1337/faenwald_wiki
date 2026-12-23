import { Library } from "../../_library/Library";
import { Sections } from "../../_library/Sections";
import Link from "next/link";
export default function Page() {
  return (
    <Library active="Разделы">
      <h1>Разделы вики</h1>
      <p>
        Выберите вид статьи или категорию.{" "}
        <Link href="/catalog?search=1">Весь каталог →</Link>
      </p>
      <Sections />
    </Library>
  );
}
