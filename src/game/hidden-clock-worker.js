// The other half of hidden-clock.js: it only counts.
self.onmessage = ({ data }) => setInterval(() => self.postMessage(0), data);
