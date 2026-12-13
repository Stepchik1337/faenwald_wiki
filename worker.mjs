import { battleGateway } from "./battle-worker.mjs";
export { BattleRoomDO } from "./battle-worker.mjs";
// The OpenNext build generates this module before Wrangler bundles the entrypoint.
import nextWorker from "./.open-next/worker.js";
export * from "./.open-next/worker.js";
import { advanceDueTurns } from "./src/server/game-turns";

export default {
  ...nextWorker,
  async fetch(request, env, context) {
    if (new URL(request.url).pathname === "/api/battle-room")
      return battleGateway(request, env, (req) =>
        nextWorker.fetch(req, env, context),
      );
    const response = await nextWorker.fetch(request, env, context);
    const version = env.WORKER_VERSION?.id;
    if (!version || new URL(request.url).pathname !== "/states")
      return response;
    const tagged = new Response(response.body, response);
    tagged.headers.set("X-Faenwald-Worker-Version", version);
    return tagged;
  },
  async scheduled(_event, env) {
    await advanceDueTurns(Date.now(), env);
  },
};
