import { useEffect, useState } from 'react';

/**
 * The backend only pushes updates when something meaningful changes (items, champions, phase),
 * so the raw gameTimeSeconds goes stale between pushes. This ticks it locally once per second.
 */
export function useGameClock(
  baseSeconds: number | null,
  receivedAt: number,
  running: boolean,
): number | null {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!running || baseSeconds == null) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [running, baseSeconds, receivedAt]);

  if (baseSeconds == null) return null;
  if (!running) return baseSeconds;
  return baseSeconds + Math.max(0, Math.floor((now - receivedAt) / 1000));
}
