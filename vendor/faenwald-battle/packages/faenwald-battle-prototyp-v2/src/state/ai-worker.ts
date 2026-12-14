import { decide } from "./ai";
self.onmessage = ({ data }) => {
  const { state, side, settings, cells } = data;
  self.postMessage(decide(state, side, settings, cells));
};
