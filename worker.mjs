// The OpenNext build generates this module before Wrangler bundles the entrypoint.
import nextWorker from "./.open-next/worker.js";
export * from "./.open-next/worker.js";
import { advanceDueTurns } from "./src/server/game-turns";

export default {
  ...nextWorker,
  async scheduled(_event, env) {
    await advanceDueTurns(Date.now(), env);
  },
};
