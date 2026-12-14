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
let fallbackPollTimer: number | null = null;
let hasFirestoreDoc = false;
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
    if (data.config && !hasFirestoreDoc) {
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
            hasFirestoreDoc = true;
            const raw = snap.data() as Partial<Record<keyof SiteConfig, unknown>>;
            broadcastConfig(normalizeSiteConfig(raw));
          } else {
            hasFirestoreDoc = false;
            if (!serverLoadedOnce) {
              serverLoadedOnce = true;
              void fetchServerConfigFallback();
            }
          }
        },
        () => {
          hasFirestoreDoc = false;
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
  if (fallbackPollTimer === null) {
    fallbackPollTimer = window.setInterval(() => {
      if (!hasFirestoreDoc && document.visibilityState !== 'hidden') {
        void fetchServerConfigFallback();
      }
    }, 25000);
  }
}

export async function getLiveSiteConfig(): Promise<SiteConfig> {
  try {
    const snap = await getDoc(doc(db, 'appConfig', 'site'));
    if (snap.exists()) {
      hasFirestoreDoc = true;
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
      if (listeners.size === 0) {
        if (firestoreUnsub) {
          firestoreUnsub();
          firestoreUnsub = null;
        }
        if (fallbackPollTimer !== null) {
          window.clearInterval(fallbackPollTimer);
          fallbackPollTimer = null;
        }
      }
    };
  }, []);

  return config;
}
