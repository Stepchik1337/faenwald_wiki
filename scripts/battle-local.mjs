import { battleGateway } from "../battle-worker.mjs";
export { BattleRoomDO } from "../battle-worker.mjs";
export default {
  fetch(request, env) {
    const proxy = (req) =>
      fetch(
        new Request(
          "http://127.0.0.1:3177" +
            new URL(req.url).pathname +
            new URL(req.url).search,
          req,
        ),
        { redirect: "manual" },
      );
    return new URL(request.url).pathname === "/api/battle-room"
      ? battleGateway(request, env, proxy)
      : proxy(request);
  },
};
