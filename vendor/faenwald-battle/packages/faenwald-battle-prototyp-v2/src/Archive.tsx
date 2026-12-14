import { createPortal } from "react-dom";
import { useState } from "react";
import { request, type Snapshot } from "./state/network";
import { timeline, type Recording } from "./state/timeline";
import { Replay } from "./Replay";

export function Archive({ room: r }: { room: Snapshot }) {
  const [data, set] = useState<ReturnType<typeof timeline>>(),
    [note, tell] = useState(""),
    [busy, lock] = useState(false);
  async function open() {
    lock(true);
    tell("");
    try {
      const commands: Recording["commands"] = [];
      let start;
      do {
        const page = await request({
          type: "history",
          room: r.room,
          after: commands.length,
        });
        if (page.limited) {
          tell("Нет записи старта. Доступен только последний снимок комнаты.");
          return;
        }
        if (!commands.length) start = page.start;
        if (
          page.total !== r.state.revision ||
          (!page.commands.length && page.total)
        )
          throw Error("Обновите комнату");
        commands.push(...page.commands);
      } while (commands.length < r.state.revision);
      set(
        timeline({
          version: 1,
          start,
          commands,
          state: r.state,
          field: r.mode?.field ?? r.state.system?.field,
          players: { blue: r.players.blue?.name, red: r.players.red?.name },
          catalog: r.catalog,
          closed: r.status === "closed",
        }),
      );
    } catch (e) {
      tell((e as Error).message);
    } finally {
      lock(false);
    }
  }
  return (
    <>
      <button disabled={busy} onClick={open}>
        {busy ? "Загрузка…" : "Хроника и итоги"}
      </button>
      {note && <p role="status">{note}</p>}
      {data &&
        createPortal(
          <Replay data={data} close={() => set(undefined)} />,
          document.body,
        )}
    </>
  );
}
