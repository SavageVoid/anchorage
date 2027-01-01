import { useEffect, useState } from 'react';
import { api, onResponse } from './api.js';

const STATUS_EVERY_MS = 5000;
const TRAFFIC_KEEP = 60;

// Polls /api/status; pauses while the tab is hidden so idle tabs create no load.
export function useServiceStatus() {
  const [status, setStatus] = useState({ data: null, error: null, checkedAt: null });

  useEffect(() => {
    let timer;
    let cancelled = false;
    const tick = async () => {
      try {
        const data = await api.status();
        if (!cancelled) setStatus({ data, error: null, checkedAt: Date.now() });
      } catch (err) {
        if (!cancelled) setStatus({ data: null, error: err.message, checkedAt: Date.now() });
      }
      if (!cancelled) timer = setTimeout(tick, document.hidden ? STATUS_EVERY_MS * 6 : STATUS_EVERY_MS);
    };
    tick();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, []);

  return status;
}

// The last responses seen by this browser, newest first.
export function useLiveTraffic() {
  const [entries, setEntries] = useState([]);
  useEffect(() => onResponse((e) => setEntries((list) => [e, ...list].slice(0, TRAFFIC_KEEP))), []);
  return entries;
}
