// One JSON object per line, so `kubectl logs` output can be grepped or shipped to a
// log store without parsing free text.
export function log(level, msg, fields = {}) {
  const line = JSON.stringify({ ts: new Date().toISOString(), level, msg, ...fields });
  if (level === 'error' || level === 'warn') console.error(line);
  else console.log(line);
}
