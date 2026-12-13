import { ActionIcon } from "@/components/ui/WorkspaceIcon";
import Link from "next/link";
export default function NotFound() {
  return (
    <>
      <p className="eyebrow">404</p>
      <h1>Статья не найдена</h1>
      <p>Возможно, адрес изменился или материал недоступен.</p>
      <form action="/catalog">
        <label>
          Найти подходящую статью
          <input name="q" placeholder="Название или термин" />
        </label>
        <button>
          <ActionIcon name="search" />
          Искать
        </button>
      </form>
      <Link href="/catalog">Перейти к каталогу →</Link>
    </>
  );
}
