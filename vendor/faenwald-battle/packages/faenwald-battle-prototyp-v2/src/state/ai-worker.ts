import { simulate } from "./ai-series";
import { decide } from "./ai";
self.onmessage = ({ data }) => {
  if (data.trial) {
    try {
      self.postMessage({
        ...simulate(data.trial, data.rules, data.index),
        edition: data.edition,
      });
    } catch (e) {
      self.postMessage({ error: String(e) });
    }
    return;
  }
  const { state, side, settings, cells } = data;
  self.postMessage(decide(state, side, settings, cells));
};
