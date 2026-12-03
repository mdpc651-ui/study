import { useEffect, useState } from 'react';
import { doc, getDoc, onSnapshot } from 'firebase/firestore';
import { db } from '../firebase';
import {
  DEFAULT_SITE_CONFIG,
  normalizeSiteConfig,
  type SiteConfig,
} from '../types/siteConfig';

let cachedConfig: SiteConfig = { ...DEFAULT_SITE_CONFIG };
const listeners = new Set<(cfg: SiteConfig) => void>();
let firestoreUnsub: (() => void) | null = null;
let serverLoadedOnce = false;

function broadcastConfig(next: SiteConfig) {
  cachedConfig = next;
  for (const listener of listeners) {
    listener(next);
  }
}

async function fetchServerConfigFallback() {
  try {
    const res = await fetch('/api/site-config');
    if (!res.ok) return;
    const data = (await res.json()) as { config?: Partial<Record<keyof SiteConfig, unknown>> };
    if (data.config) {
      broadcastConfig(normalizeSiteConfig(data.config));
    }
  } catch {
    // ignore transient offline error
  }
}

function ensureSiteConfigSubscription() {
  if (!firestoreUnsub) {
    try {
      firestoreUnsub = onSnapshot(
        doc(db, 'appConfig', 'site'),
        (snap) => {
          if (snap.exists()) {
            const raw = snap.data() as Partial<Record<keyof SiteConfig, unknown>>;
            broadcastConfig(normalizeSiteConfig(raw));
          } else if (!serverLoadedOnce) {
            serverLoadedOnce = true;
            void fetchServerConfigFallback();
          }
        },
        () => {
          if (!serverLoadedOnce) {
            serverLoadedOnce = true;
            void fetchServerConfigFallback();
          }
        }
      );
    } catch {
      if (!serverLoadedOnce) {
        serverLoadedOnce = true;
        void fetchServerConfigFallback();
      }
    }
  }
}

export async function getLiveSiteConfig(): Promise<SiteConfig> {
  try {
    const snap = await getDoc(doc(db, 'appConfig', 'site'));
    if (snap.exists()) {
      const normalized = normalizeSiteConfig(
        snap.data() as Partial<Record<keyof SiteConfig, unknown>>
      );
      broadcastConfig(normalized);
      return normalized;
    }
  } catch {
    // fall back to server/cached config
  }
  try {
    const res = await fetch('/api/site-config');
    if (res.ok) {
      const data = (await res.json()) as { config?: Partial<Record<keyof SiteConfig, unknown>> };
      if (data.config) {
        const normalized = normalizeSiteConfig(data.config);
        broadcastConfig(normalized);
        return normalized;
      }
    }
  } catch {
    // keep cached
  }
  return cachedConfig;
}

export function getCachedSiteConfig(): SiteConfig {
  return cachedConfig;
}

export function useSiteConfig(): SiteConfig {
  const [config, setConfig] = useState<SiteConfig>(cachedConfig);

  useEffect(() => {
    listeners.add(setConfig);
    ensureSiteConfigSubscription();
    setConfig(cachedConfig);

    return () => {
      listeners.delete(setConfig);
      if (listeners.size === 0 && firestoreUnsub) {
        firestoreUnsub();
        firestoreUnsub = null;
      }
    };
  }, []);

  return config;
}
