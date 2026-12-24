import { read } from "./readScore";

self.onmessage = ({ data }) => {
  try {
    self.postMessage({ song: read(data) });
  } catch (e) {
    self.postMessage({ error: (e as Error).message });
  }
};
