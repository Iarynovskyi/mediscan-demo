import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { pushCriticalAlert } from '../lib/alerts';
import { getJson } from './client';

export type LiveState = 'connecting' | 'live' | 'reconnecting';

export interface StudyChange {
  studyId: string;
  number: number;
  status: string;
  risk: string | null;
  critical: string[] | null;
}

export interface ChangesResponse {
  now: string;
  removed: boolean;
  drafts?: boolean;
  changes: StudyChange[];
}

export const POLL_MS = 3000;
const MAX_GAP_MS = 9 * 60_000;

export function useLiveEvents(): LiveState {
  const qc = useQueryClient();
  const [state, setState] = useState<LiveState>('connecting');

  useEffect(() => {
    let since: string | null = null;
    let lastOk = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let stopped = false;
    let inFlight = false;
    const alerted = new Set<string>();

    const refreshAll = () => {
      void qc.invalidateQueries({ queryKey: ['studies'] });
      void qc.invalidateQueries({ queryKey: ['summary'] });
      void qc.invalidateQueries({ queryKey: ['uploads'] });
    };

    const schedule = () => {
      if (timer) clearTimeout(timer);
      timer = null;
      if (!stopped && !document.hidden) timer = setTimeout(() => void poll(), POLL_MS);
    };

    const poll = async () => {
      if (stopped || inFlight || document.hidden) return;
      inFlight = true;
      try {
        if (since && Date.now() - lastOk > MAX_GAP_MS) {
          since = null;
          refreshAll();
        }
        const url = since ? `/api/changes?since=${encodeURIComponent(since)}` : '/api/changes';
        const r = await getJson<ChangesResponse>(url);
        since = r.now;
        lastOk = Date.now();
        setState('live');
        if (r.changes.length || r.removed) refreshAll();
        if (r.drafts) void qc.invalidateQueries({ queryKey: ['phone-drafts'] });
        for (const c of r.changes) {
          void qc.invalidateQueries({ queryKey: ['study', c.studyId] });
          if (c.critical?.length && c.status === 'done' && !alerted.has(c.studyId)) {
            alerted.add(c.studyId);
            pushCriticalAlert({ studyId: c.studyId, number: c.number, critical: c.critical });
          }
        }
      } catch {
        if (!stopped) setState('reconnecting');
      } finally {
        inFlight = false;
        schedule();
      }
    };

    const onVisibility = () => {
      if (document.hidden) {
        if (timer) clearTimeout(timer);
        timer = null;
      } else {
        void poll();
      }
    };

    document.addEventListener('visibilitychange', onVisibility);
    void poll();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [qc]);

  return state;
}
