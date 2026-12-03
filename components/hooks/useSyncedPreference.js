"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { getSupabaseBrowserClient } from "../../lib/supabase/client";
import {
  loadCloudPreference,
  readLocalPreference,
  saveCloudPreference,
  writeLocalPreference,
} from "../../lib/data/cloudPreferences";

function isEmpty(value) {
  if (value == null) return true;
  if (Array.isArray(value)) return value.length === 0;
  if (typeof value === "object") return Object.keys(value).length === 0;
  return false;
}

// Keeps a small setting in the user's account so it is the same on every
// device. The browser copy shows instantly; the account copy wins once loaded.
// Earlier browser-only values are uploaded the first time.
export default function useSyncedPreference({ organizationId, key, storageKey, fallback, normalize = (v) => v }) {
  const [value, setValue] = useState(fallback);
  const [synced, setSynced] = useState(false);
  const token = useRef(0);
  const valueRef = useRef(fallback);
  const saving = useRef(Promise.resolve());
  const normalizeRef = useRef(normalize);
  normalizeRef.current = normalize;

  useEffect(() => {
    const current = ++token.current;
    setSynced(false);
    if (!key || !storageKey) { valueRef.current = fallback; setValue(fallback); return; }
    const local = normalizeRef.current(readLocalPreference(storageKey, fallback));
    valueRef.current = local;
    setValue(local);
    if (!organizationId) return;
    let client;
    try { client = getSupabaseBrowserClient(); } catch { return; }
    loadCloudPreference(client, organizationId, key)
      .then(async ({ found, value: cloud }) => {
        if (current !== token.current) return;
        if (found) {
          const next = normalizeRef.current(cloud ?? fallback);
          valueRef.current = next;
          setValue(next);
          writeLocalPreference(storageKey, next);
        } else if (!isEmpty(local)) {
          saving.current = saving.current.catch(() => {}).then(() => saveCloudPreference(client, organizationId, key, local));
          await saving.current;
        }
        if (current === token.current) setSynced(true);
      })
      .catch(() => {});
    // fallback is a literal default; changing it must not reload.
  }, [organizationId, key, storageKey]);

  const update = useCallback((next) => {
    const resolved = normalizeRef.current(typeof next === "function" ? next(valueRef.current) : next);
    valueRef.current = resolved;
    setValue(resolved);
    writeLocalPreference(storageKey, resolved);
    if (!organizationId || !key) return;
    let client;
    try { client = getSupabaseBrowserClient(); } catch { setSynced(false); return; }
    // Save one at a time so quick clicks never create duplicate rows.
    saving.current = saving.current
      .catch(() => {})
      .then(() => saveCloudPreference(client, organizationId, key, valueRef.current))
      .then(() => setSynced(true))
      .catch(() => setSynced(false));
  }, [organizationId, key, storageKey]);

  return [value, update, synced];
}
