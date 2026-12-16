import Link from "next/link";
import { orderStatuses, type OrderStatus } from "@/domain/game-orders";

export function OrderRow({
  title,
  href,
  status,
  date,
  turn,
}: {
  title: string;
  href: string;
  status?: OrderStatus;
  date: string;
  turn?: number;
}) {
  return (
    <Link className="chancery-row" href={href} prefetch={false}>
      <span className="order-seal" aria-hidden>
        {title.match(/\p{L}/u)?.[0].toLocaleUpperCase("ru") ?? "§"}
      </span>
      <span>
        <strong>{title || "Приказ без заголовка"}</strong>
        <small>
          {turn ? "Ход " + turn + " · " : "Продолжить · "}
          <time dateTime={date}>{date.slice(0, 16).replace("T", " ")} UTC</time>
        </small>
      </span>
      <span className="order-chip" data-state={status}>
        {status ? orderStatuses[status] : "Черновик"}
      </span>
    </Link>
  );
}
