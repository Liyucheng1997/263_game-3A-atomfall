import { sculpt } from './Clay.js';

self.onmessage = ({ data: { id, layers, scales } }) => {
  const lods = scales.map((s) => sculpt(layers, s));
  self.postMessage({ id, lods }, lods.flatMap((l) => Object.values(l).map((a) => a.buffer)));
};
