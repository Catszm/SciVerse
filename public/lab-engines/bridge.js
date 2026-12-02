// This bridge handles only the embedded laboratory. It has no account API calls.
const channel = new URLSearchParams(location.search).get('channel');
window.labSend = (type, payload = {}) => parent.postMessage({ scope: 'sciverse-engine', channel, type, ...payload }, location.origin);
window.labFail = error => labSend('error', { message: error?.message || String(error) });
window.addEventListener('error', event => labFail(event.error || event.message));
window.addEventListener('unhandledrejection', event => labFail(event.reason));
window.addEventListener('pointerup', () => { if (window.labCommand) labSend('changed'); });
window.addEventListener('message', event => {
  if (event.source !== parent || event.origin !== location.origin || event.data?.scope !== 'sciverse-engine' || event.data.channel !== channel) return;
  Promise.resolve(window.labCommand?.(event.data)).catch(labFail);
});
