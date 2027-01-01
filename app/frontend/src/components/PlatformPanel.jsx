import React, { useMemo } from 'react';
import { PulseIcon } from './icons.jsx';

const shortPod = (pod) => (pod ? pod.split('-').slice(-2).join('-') : 'no reply');

function uptime(seconds) {
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
  return `${Math.floor(seconds / 3600)}h ${Math.floor((seconds % 3600) / 60)}m`;
}

// Shows what the platform is doing underneath the app: which replica answered,
// how requests are spread over the pods behind the Service, and the status
// code and latency of every call this browser made.
export default function PlatformPanel({ status, traffic }) {
  const spread = useMemo(() => {
    const counts = new Map();
    for (const t of traffic) counts.set(t.pod ?? 'no reply', (counts.get(t.pod ?? 'no reply') ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [traffic]);

  const errors = traffic.filter((t) => t.status === 0 || t.status >= 500).length;
  const s = status.data;

  return (
    <section className="card platform">
      <h2 className="panel-title">
        <PulseIcon /> Live platform view
      </h2>

      <dl className="facts">
        <div>
          <dt>Served by</dt>
          <dd title={s?.pod}>{s ? shortPod(s.pod) : '—'}</dd>
        </div>
        <div>
          <dt>Database</dt>
          <dd className={s?.database.status === 'up' ? 'good' : 'bad'}>
            {s ? (s.database.status === 'up' ? `up · ${s.database.latencyMs} ms` : 'down') : '—'}
          </dd>
        </div>
        <div>
          <dt>API version</dt>
          <dd>{s?.version ?? '—'}</dd>
        </div>
        <div>
          <dt>Pod uptime</dt>
          <dd>{s ? uptime(s.uptimeSeconds) : '—'}</dd>
        </div>
      </dl>

      <h3 className="sub">Requests per replica (last {traffic.length})</h3>
      {spread.length === 0 ? (
        <p className="muted small">Waiting for traffic…</p>
      ) : (
        <ul className="bars">
          {spread.map(([pod, n]) => (
            <li key={pod}>
              <span className="bar-label" title={pod}>
                {shortPod(pod === 'no reply' ? null : pod)}
              </span>
              <span className="bar-track">
                <span className="bar-fill" style={{ width: `${(n / traffic.length) * 100}%` }} />
              </span>
              <span className="bar-value">{n}</span>
            </li>
          ))}
        </ul>
      )}

      <h3 className="sub">
        Recent calls
        {errors > 0 && <span className="badge-bad">{errors} failed</span>}
      </h3>
      <ol className="calls">
        {traffic.slice(0, 6).map((t) => (
          <li key={`${t.at}-${t.path}-${t.ms}`}>
            <span className={`code ${t.status >= 500 || t.status === 0 ? 'bad' : t.status >= 400 ? 'warn' : 'good'}`}>
              {t.status || 'ERR'}
            </span>
            <span className="call-path">
              {t.method} {t.path}
            </span>
            <span className="muted">{t.ms} ms</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
