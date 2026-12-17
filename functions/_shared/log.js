export function log(event, fields = {}) {
  console.log(JSON.stringify({ event, ...fields }));
}

export function logError(event, fields = {}) {
  console.error(JSON.stringify({ event, ...fields }));
}
