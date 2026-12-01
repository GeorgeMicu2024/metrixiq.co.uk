async function fetchAllMappingPages(buildQuery) {
  const rows = [];
  const size = 1000;
  for (let offset = 0; ; offset += size) {
    const { data, error } = await buildQuery().range(offset, offset + size - 1);
    if (error) throw error;
    const page = data || [];
    rows.push(...page);
    if (page.length < size) return rows;
  }
}

export async function fetchMentorMappingRows(supabase, organizationId) {
  const rows = await fetchAllMappingPages(() => supabase
    .from("unmatched_driver_records")
    .select("id,source_import_id,report_type,week_label,raw_trid,raw_name,normalized_name,payload,status,matched_driver_id,created_at,resolved_at,site")
    .eq("organization_id", organizationId)
    .eq("report_type", "mentor_daily")
    .order("created_at", { ascending: false })
    .order("id", { ascending: true }));

  // A manual eMentor mapping can already be persisted as a mentor_hash alias
  // while an older reconciliation row remains open. Treat that stale row as
  // resolved in the UI so the same source account is never shown twice.
  const aliases = await fetchAllMappingPages(() => supabase
    .from("driver_aliases")
    .select("driver_id,alias_normalized")
    .eq("organization_id", organizationId)
    .eq("alias_type", "mentor_hash")
    .order("alias_normalized", { ascending: true }));

  const mapped = new Map((aliases || []).map((alias) => [String(alias.alias_normalized || ""), alias.driver_id]));
  const materialized = new Map();

  // A saved mentor_hash alias means we know the canonical driver, but the
  // reconciliation row is not actually resolved until the daily snapshot is
  // materialized. Heal stale rows through the same audited RPC used by manual
  // mapping instead of only changing their UI status.
  for (const row of rows) {
    if (row.status !== "open") continue;
    const key = String(
      row.payload?.driver?.mentorHash ||
      row.payload?.driver?.details?.mentor?.identityKey ||
      ""
    ).trim();
    const driverId = mapped.get(key);
    if (!driverId) continue;

    const { error: resolveError } = await supabase.rpc("resolve_mentor_unmatched_record", {
      p_organization_id: organizationId,
      p_record_id: row.id,
      p_driver_id: driverId,
    });

    if (!resolveError) materialized.set(row.id, driverId);
  }

  return rows.map((row) => {
    const driverId = materialized.get(row.id);
    return driverId
      ? {
          ...row,
          status: "resolved",
          matched_driver_id: driverId,
          resolved_at: row.resolved_at || new Date().toISOString(),
          auto_materialized: true,
        }
      : row;
  });
}

export async function fetchMentorMappingDrivers(supabase, organizationId) {
  return fetchAllMappingPages(() => supabase
    .from("drivers")
    .select("id,trid,full_name,site,status")
    .eq("organization_id", organizationId)
    .order("full_name", { ascending: true })
    .order("id", { ascending: true }));
}

export async function resolveMentorMapping(supabase, organizationId, record, driverId) {
  const { data, error } = await supabase.rpc("resolve_mentor_unmatched_record", {
    p_organization_id: organizationId,
    p_record_id: record.id,
    p_driver_id: driverId,
  });
  if (error) throw error;
  return data;
}

export async function classifyMentorMapping(supabase, organizationId, recordId, status) {
  const { data, error } = await supabase.rpc("classify_mentor_unmatched_record", {
    p_organization_id: organizationId,
    p_record_id: recordId,
    p_status: status,
  });
  if (error) throw error;
  return data;
}


export async function createMentorMappingDriver(supabase, organizationId, values) {
  const fullName = String(values?.full_name || "").trim();
  const trid = String(values?.trid || "").trim().toUpperCase() || null;
  const site = String(values?.site || "").trim() || null;
  if (!fullName) throw new Error("Driver name is required.");

  const payload = { organization_id: organizationId, full_name: fullName, site, status: "active" };
  if (trid) payload.trid = trid;

  const { data, error } = await supabase
    .from("drivers")
    .insert(payload)
    .select("id,trid,full_name,site,status")
    .single();
  if (error) throw error;
  return data;
}

export async function reassignMentorMapping(supabase, organizationId, recordId, driverId = null) {
  const { data, error } = await supabase.rpc("reassign_mentor_mapping", {
    p_organization_id: organizationId,
    p_record_id: recordId,
    p_driver_id: driverId,
  });
  if (error) throw error;
  return data;
}
