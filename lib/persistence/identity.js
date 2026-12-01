import {
  isUsablePersonName,
  isValidTrid,
  nameSignature,
  normalizeName,
  normalizeTrid,
  resolveIdentity,
} from "../identity.js";

export async function loadIdentityState(supabase, organizationId) {
  async function readAll(table,select) {
    const rows=[];
    for(let offset=0;;offset+=500){
      const {data,error}=await supabase.from(table).select(select).eq("organization_id",organizationId).order("id").range(offset,offset+499);
      if(error)throw error;
      rows.push(...(data||[]));
      if((data||[]).length<500)return rows;
    }
  }
  const [drivers,aliases]=await Promise.all([
    readAll("drivers","id,organization_id,trid,full_name,site,status"),
    readAll("driver_aliases","id,driver_id,alias_type,alias_value,alias_normalized,confidence,source")
  ]);
  return {drivers,aliases};
}

export async function persistMentorHashAliases(
  supabase,
  organizationId,
  mentorAliases = [],
  indexes
) {
  if (!mentorAliases?.length) return 0;

  const rowsByKey = new Map();

  for (const alias of mentorAliases) {
    const key = String(alias?.key || "").trim();
    if (!key) continue;

    let resolved = null;

    if (isValidTrid(alias.trid)) {
      resolved = resolveIdentity({ trid: alias.trid }, indexes);
    }

    if (!resolved?.driver && isUsablePersonName(alias.name)) {
      resolved = resolveIdentity({ name: alias.name }, indexes);
    }

    if (!resolved?.driver) continue;

    rowsByKey.set(key, {
      organization_id: organizationId,
      driver_id: resolved.driver.id,
      alias_type: "mentor_hash",
      alias_value: key,
      alias_normalized: key,
      confidence: Math.max(
        0.9,
        Number(
          alias.matchConfidence ||
            alias.confidence ||
            resolved.confidence ||
            0.9
        )
      ),
      source: alias.source || "eMentor alias master",
    });
  }

  const rows = [...rowsByKey.values()];
  if (!rows.length) return 0;

  const { data, error } = await supabase
    .from("driver_aliases")
    .upsert(rows, {
      onConflict: "organization_id,alias_type,alias_normalized",
    })
    .select("id");

  if (error) throw error;
  return data?.length || 0;
}

// Import-local queue. Preserve conflicting write order and flush before any identity reload.
export function createResolvedAliasBatch(supabase) {
  let rows = [];
  let keys = new Set();
  async function flush() {
    if (!rows.length) return;
    const { error } = await supabase.from("driver_aliases").upsert(rows, {
      onConflict: "organization_id,alias_type,alias_normalized",
    });
    if (error) throw error;
    rows = [];
    keys = new Set();
  }
  async function add(items) {
    for (const row of items) {
      const key = JSON.stringify([row.organization_id, row.alias_type, row.alias_normalized]);
      if (keys.has(key) || rows.length >= 100) await flush();
      rows.push(row);
      keys.add(key);
    }
  }
  return { add, flush };
}

export async function saveResolvedMentorHash(
  supabase,
  organizationId,
  driverId,
  driver,
  batch = null
) {
  const key = String(
    driver?.mentorHash || driver?.details?.mentor?.identityKey || ""
  ).trim();

  if (!key || !driverId) return;

  const row = {
    organization_id: organizationId,
    driver_id: driverId,
    alias_type: "mentor_hash",
    alias_value: key,
    alias_normalized: key,
    confidence: 1,
    source: driver.sources?.[0] || "Mentor performance report",
  };
  if (batch) return batch.add([row]);
  const { error } = await supabase.from("driver_aliases").upsert(row, {
    onConflict: "organization_id,alias_type,alias_normalized",
  });

  if (error) throw error;
}

export async function persistResolvedNameAliases(
  supabase,
  {
    organizationId,
    driverId,
    name,
    confidence,
    source,
  },
  batch = null
) {
  if (!driverId || !isUsablePersonName(name)) return;

  const aliases = [
    {
      organization_id: organizationId,
      driver_id: driverId,
      alias_type: "name",
      alias_value: name,
      alias_normalized: normalizeName(name),
      confidence,
      source: source || "resolved import",
    },
    {
      organization_id: organizationId,
      driver_id: driverId,
      alias_type: "mentor_name",
      alias_value: name,
      alias_normalized: nameSignature(name),
      confidence,
      source: source || "resolved import",
    },
  ];

  if (batch) return batch.add(aliases);
  const { error } = await supabase
    .from("driver_aliases")
    .upsert(aliases, {
      onConflict: "organization_id,alias_type,alias_normalized",
    });

  if (error) throw error;
}

export async function seedIdentityRecords(
  supabase,
  organizationId,
  identityRecords = [],
  sourceRecords = []
) {
  const candidates = new Map();

  for (const identity of identityRecords) {
    const trid = normalizeTrid(identity.trid);
    if (!isValidTrid(trid) || !isUsablePersonName(identity.name)) continue;

    const previous = candidates.get(trid);

    if (!previous || (identity.confidence ?? 0) >= (previous.confidence ?? 0)) {
      candidates.set(trid, {
        organization_id: organizationId,
        trid,
        full_name: String(identity.name).trim(),
        site: identity.site || previous?.site || null,
        status: "active",
        source: identity.source || "identity import",
      });
    }
  }

  for (const record of sourceRecords) {
    const trid = normalizeTrid(record.id ?? record.trid);
    if (!isValidTrid(trid)) continue;

    const current = candidates.get(trid);

    if (!current) {
      candidates.set(trid, {
        organization_id: organizationId,
        trid,
        full_name: isUsablePersonName(record.name)
          ? record.name
          : "Unresolved driver",
        site:
          record.site && record.site !== "Unknown"
            ? record.site
            : null,
        status: "active",
        source: "metric source",
      });
    } else if (
      (!current.site || current.site === "Unknown") &&
      record.site &&
      record.site !== "Unknown"
    ) {
      current.site = record.site;
    }
  }

  if (!candidates.size) return;

  const rows = [...candidates.values()].map(({ source, ...row }) => row);
  const existing = new Map();
  for(let i=0;i<rows.length;i+=100){
    const {data,error}=await supabase.from("drivers").select("trid,full_name,site,status").eq("organization_id",organizationId).in("trid",rows.slice(i,i+100).map(row=>row.trid));
    if(error)throw error;
    for(const row of data||[])existing.set(normalizeTrid(row.trid),row);
  }
  const explicit = new Set(identityRecords.filter(item=>isValidTrid(item.trid)&&isUsablePersonName(item.name)).map(item=>normalizeTrid(item.trid)));
  for(const row of rows){
    const old=existing.get(row.trid);
    if(!old || explicit.has(row.trid))continue;
    row.site=old.site||row.site;
    row.status=old.status||row.status;
    if(isUsablePersonName(old.full_name))row.full_name=old.full_name;
  }

  const { data: saved, error } = await supabase
    .from("drivers")
    .upsert(rows, { onConflict: "organization_id,trid" })
    .select("id,trid,full_name,site");

  if (error) throw error;

  const identityByTrid = new Map();

  for (const sourceRecord of sourceRecords) {
    const trid = normalizeTrid(sourceRecord.id ?? sourceRecord.trid);

    if (!isValidTrid(trid) || !isUsablePersonName(sourceRecord.name)) {
      continue;
    }

    identityByTrid.set(trid, {
      trid,
      name: String(sourceRecord.name).trim(),
      site:
        sourceRecord.site && sourceRecord.site !== "Unknown"
          ? sourceRecord.site
          : null,
      source: sourceRecord.sources?.[0] || "operational report",
      confidence: 0.96,
    });
  }

  for (const identity of identityRecords) {
    const trid = normalizeTrid(identity.trid);

    if (!isValidTrid(trid) || !isUsablePersonName(identity.name)) {
      continue;
    }

    identityByTrid.set(trid, identity);
  }

  const nameCounts = new Map();

  for (const identity of identityByTrid.values()) {
    const normalized = normalizeName(identity.name);
    const signature = nameSignature(identity.name);

    nameCounts.set(
      `N:${normalized}`,
      (nameCounts.get(`N:${normalized}`) || 0) + 1
    );
    nameCounts.set(
      `S:${signature}`,
      (nameCounts.get(`S:${signature}`) || 0) + 1
    );
  }

  const aliasRows = [];

  for (const driver of saved || []) {
    const identity = identityByTrid.get(normalizeTrid(driver.trid));

    aliasRows.push({
      organization_id: organizationId,
      driver_id: driver.id,
      alias_type: "trid",
      alias_value: driver.trid,
      alias_normalized: normalizeTrid(driver.trid),
      confidence: 1,
      source: identity?.source || "driver record",
    });

    if (identity && isUsablePersonName(identity.name)) {
      const normalized = normalizeName(identity.name);
      const signature = nameSignature(identity.name);

      if (nameCounts.get(`N:${normalized}`) === 1) {
        aliasRows.push({
          organization_id: organizationId,
          driver_id: driver.id,
          alias_type: "name",
          alias_value: identity.name,
          alias_normalized: normalized,
          confidence: 1,
          source: identity.source || "identity master",
        });
      }

      if (nameCounts.get(`S:${signature}`) === 1) {
        aliasRows.push({
          organization_id: organizationId,
          driver_id: driver.id,
          alias_type: "mentor_name",
          alias_value: identity.name,
          alias_normalized: signature,
          confidence: 0.99,
          source: identity.source || "identity master",
        });
      }
    }
  }

  if (aliasRows.length) {
    const { error: aliasError } = await supabase
      .from("driver_aliases")
      .upsert(aliasRows, {
        onConflict: "organization_id,alias_type,alias_normalized",
      });

    if (aliasError) throw aliasError;
  }
}

export async function storeUnmatched(supabase, organizationId, rows) {
  if (!rows.length) return 0;

  const prepared = rows.map((row) => {
    if (row.report_type !== "mentor_daily") return row;

    const reconciliationKey = String(
      row.payload?.driver?.mentorHash ||
      row.payload?.driver?.details?.mentor?.identityKey ||
      row.raw_trid ||
      row.normalized_name ||
      ""
    ).trim();

    return {
      ...row,
      reconciliation_key: reconciliationKey || null,
    };
  });

  const mentorRows = prepared.filter(
    (row) => row.report_type === "mentor_daily" && row.reconciliation_key
  );
  const otherRows = prepared.filter(
    (row) => row.report_type !== "mentor_daily" || !row.reconciliation_key
  );

  let saved = 0;

  if (mentorRows.length) {
    // The database uniqueness rule for daily eMentor reconciliation is
    // organization + report type + report date + source identity. Do not use
    // week_label here: the same account can legitimately appear on multiple
    // days inside the same week and each daily report must remain reviewable.
    const reconciliationKeys = [
      ...new Set(
        mentorRows
          .map((row) => String(row.reconciliation_key || "").trim())
          .filter(Boolean)
      ),
    ];
    let existingRows = [];

    if (reconciliationKeys.length) {
      const { data, error: existingError } = await supabase
        .from("unmatched_driver_records")
        .select("reconciliation_key,payload")
        .eq("organization_id", organizationId)
        .eq("report_type", "mentor_daily")
        .in("reconciliation_key", reconciliationKeys);

      if (existingError) throw existingError;
      existingRows = data || [];
    }

    const existingKeys = new Set(
      existingRows.map((row) => {
        const reportDate = String(row.payload?.reportDate || "").trim();
        return `${reportDate}::${row.reconciliation_key || ""}`;
      })
    );
    const pendingByKey = new Map();

    for (const row of mentorRows) {
      const reportDate = String(row.payload?.reportDate || "").trim();
      const key = `${reportDate}::${row.reconciliation_key || ""}`;
      if (!existingKeys.has(key)) pendingByKey.set(key, row);
    }

    const pending = [...pendingByKey.values()];
    if (pending.length) {
      const { data, error } = await supabase
        .from("unmatched_driver_records")
        .insert(pending)
        .select("id");
      if (error) throw error;
      saved += data?.length || 0;
    }
  }

  if (otherRows.length) {
    const { data, error } = await supabase
      .from("unmatched_driver_records")
      .insert(otherRows)
      .select("id");
    if (error) throw error;
    saved += data?.length || 0;
  }

  return saved;
}
