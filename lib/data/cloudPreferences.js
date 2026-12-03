// Small per-user settings that must follow the user to any device.
// Stored as private rows in the existing saved_views table (RLS: only the
// owner can read or change a row that is not shared), keyed by view_type.
// The browser copy stays as an instant cache and as a fallback when offline.

const PREFIX = "pref:";
const MAX_BYTES = 200000;

export function cloudPreferenceType(key) {
  return PREFIX + String(key || "").slice(0, 180);
}

export function readLocalPreference(storageKey, fallback) {
  try {
    const raw = window.localStorage.getItem(storageKey);
    return raw == null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function writeLocalPreference(storageKey, value) {
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

async function currentUserId(client) {
  const { data } = await client.auth.getSession();
  return data?.session?.user?.id || "";
}

async function findRow(client, organizationId, key, userId) {
  const { data, error } = await client
    .from("saved_views")
    .select("id,filters,updated_at")
    .eq("organization_id", organizationId)
    .eq("view_type", cloudPreferenceType(key))
    .eq("user_id", userId)
    .order("updated_at", { ascending: false })
    .limit(1);
  if (error) throw error;
  return data?.[0] || null;
}

// Returns { found, value }. found=false means nothing saved in the account yet.
export async function loadCloudPreference(client, organizationId, key) {
  if (!client || !organizationId || !key) return { found: false, value: null };
  const userId = await currentUserId(client);
  if (!userId) return { found: false, value: null };
  const row = await findRow(client, organizationId, key, userId);
  if (!row) return { found: false, value: null };
  return { found: true, value: row.filters?.value ?? null };
}

export async function saveCloudPreference(client, organizationId, key, value) {
  if (!client || !organizationId || !key) return false;
  const filters = { value };
  if (JSON.stringify(filters).length > MAX_BYTES) throw new Error("This saved list is too large to sync.");
  const userId = await currentUserId(client);
  if (!userId) return false;
  const existing = await findRow(client, organizationId, key, userId);
  const row = { filters, updated_at: new Date().toISOString() };
  const query = existing
    ? client.from("saved_views").update(row).eq("id", existing.id)
    : client.from("saved_views").insert({
        ...row,
        organization_id: organizationId,
        name: "Synced setting",
        view_type: cloudPreferenceType(key),
        shared: false,
        is_default: false,
      });
  const { error } = await query;
  if (error) throw error;
  return true;
}
