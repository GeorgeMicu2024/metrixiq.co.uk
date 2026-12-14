"use client";

import { useEffect, useMemo, useState } from "react";
import { TARGETS, targetLabel } from "../../lib/config/performance";
import { getSupabaseBrowserClient } from "../../lib/supabase/client";
import { fetchMentorDailyRows, fetchMentorReconciliationRows, setMentorDailyVisibility } from "../../lib/data/mentorDaily";
import MentorMappingPanel from "./MentorMappingPanel";
import MentorCoachingMessages from "./MentorCoachingMessages";
import { createNoTripImage } from "./mentorTripImage";
import { fetchMentorMappingDrivers, reassignMentorMapping } from "../../lib/data/mentorMapping";
import {
  ErrorBox,
  Loading,
  dname,
  filterRowsBySite,
  n,
  openShape,
  trid,
  useOperationalRows,
  weekNo,
} from "../operations/OperationalShared";

const REPORT_COLUMNS = [
  ["firstName", "First Name"],
  ["lastName", "Last Name"],
  ["score", "Score"],
  ["acceleration", "Acceleration"],
  ["braking", "Braking"],
  ["cornering", "Cornering"],
  ["distraction", "Distraction"],
  ["speedingRisk", "Speeding"],
  ["speedingEvents", "Speeding Events"],
  ["training", "Training"],
  ["completed", "Completed"],
];

function isActionableMentorReconciliation(row) {
  const rawScore = row?.payload?.score;
  const hasScore = rawScore !== null && rawScore !== undefined && String(rawScore).trim() !== "";
  const rawTrips = row?.payload?.totalTrips ?? row?.payload?.driver?.details?.mentor?.totalTrips;
  const trips = rawTrips === null || rawTrips === undefined || String(rawTrips).trim() === ""
    ? null
    : Number(rawTrips);

  // Positive Shift Report rows are evidence that a trip exists. They carry no
  // FICO score and do not need manual identity mapping. Keep score rows and
  // Trip < 1 rows actionable because they affect performance/no-trip reporting.
  if (!hasScore && Number.isFinite(trips) && trips >= 1) return false;
  return true;
}

function formatDate(value) {
  if (!value) return "No date";
  const date = new Date(value + "T12:00:00");
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function splitDriverName(driver) {
  // Some identity sources append the activity station to full_name
  // (for example "Nicholas Elliott Ormerod • DLS2"). Station codes are
  // metadata, never a surname, so strip only the explicit bullet suffix.
  const rawName = String(dname(driver) || "").trim();
  const fullName = rawName
    .replace(/\s*[•·]\s*[A-Z]{2,5}\d+\s*$/i, "")
    .trim();
  const parts = fullName.split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return { firstName: fullName || "Unresolved", lastName: "—" };
  return {
    firstName: parts.slice(0, -1).join(" "),
    lastName: parts[parts.length - 1],
  };
}

function makeItem(row) {
  const details = row.raw_data?.mentor || {};
  const names = splitDriverName(row.drivers || {});
  return {
    id: row.id || row.source_identity_key || row.driver_id || trid(row.drivers || {}),
    driver: row.drivers || {},
    score: n(row.mentor_score ?? row.ementor ?? row.fico),
    details,
    row,
    firstName: names.firstName,
    lastName: names.lastName,
    acceleration: details.acceleration || "",
    braking: details.braking || "",
    cornering: details.cornering || "",
    distraction: details.distraction || "",
    speedingRisk: details.speedingRisk || "",
    speedingEvents: n(details.speedingEvents),
    training: n(details.training),
    completed: n(details.completed),
  };
}

function riskClass(value) {
  const text = String(value || "").toLowerCase();
  if (text.includes("high")) return "high";
  if (text.includes("medium")) return "medium";
  if (text.includes("low")) return "low";
  return "neutral";
}

function scoreClass(value) {
  const score = n(value);
  if (score == null) return "neutral";
  if (score < 700) return "critical";
  if (score < 790) return "poor";
  if (score < TARGETS.mentor) return "warning";
  if (score < 830) return "target";
  return "strong";
}

function compareValues(a, b, key) {
  const numericKeys = new Set(["score", "speedingEvents", "training", "completed"]);
  if (numericKeys.has(key)) return (n(a[key]) ?? -Infinity) - (n(b[key]) ?? -Infinity);
  return String(a[key] || "").localeCompare(String(b[key] || ""), undefined, {
    numeric: true,
    sensitivity: "base",
  });
}

function ReportSortHeader({ columnKey, label, sort, onSort, tone = "risk" }) {
  const active = sort.key === columnKey;
  const arrow = !active ? "↕" : sort.direction === "asc" ? "↑" : "↓";
  return (
    <th className={"mentor-head " + tone}>
      <button type="button" onClick={() => onSort(columnKey)}>
        <span>{label}</span>
        <span className="mentor-sort-arrow">{arrow}</span>
      </button>
    </th>
  );
}

function mentorScorePalette(value) {
  if(value==null || value==="" || !Number.isFinite(Number(value))) return null;
  const stops=[[780,224,0,0],[800,249,115,22],[814,250,204,21],[830,163,230,53],[850,0,200,83]];
  const score=Math.max(780,Math.min(850,Number(value)));
  let i=1;
  while(i<stops.length-1&&score>stops[i][0]) i++;
  const left=stops[i-1],right=stops[i];
  const t=(score-left[0])/(right[0]-left[0]);
  const rgb=left.slice(1).map((n,j)=>Math.round(n+(right[j+1]-n)*t));
  const backgroundColor="#"+rgb.map(n=>n.toString(16).padStart(2,"0")).join("");
  const luminance=rgb.map(n=>{const c=n/255;return c<=0.04045?c/12.92:((c+0.055)/1.055)**2.4;}).reduce((sum,c,j)=>sum+c*[0.2126,0.7152,0.0722][j],0);
  return {backgroundColor,color:luminance<0.179?"#ffffff":"#000000"};
}

function MentorReportTable({ rows, sort, onSort, onOpenDriver, onHide, onRestore, visibilityBusy = "", onEdit, compact = false, scoreGradient = false }) {
  return (
    <div className={compact ? "mentor-report-scroll compact" : "mentor-report-scroll"}>
      <table className="mentor-report-table">
        <thead>
          <tr>
            <th className="mentor-head index">#</th>
            {(onHide || onRestore) && <th className="mentor-head numeric">Actions</th>}
            {REPORT_COLUMNS.map(([key, label]) => (
              <ReportSortHeader
                key={key}
                columnKey={key}
                label={label}
                sort={sort}
                onSort={onSort}
                tone={key === "score" ? "score" : ["speedingEvents", "training", "completed"].includes(key) ? "numeric" : "risk"}
              />
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((item, index) => (
            <tr key={item.id + "-" + index}>
              <td className="mentor-index-cell">{index + 1}</td>
              {(onHide || onRestore) && (
                <td className="mentor-number-cell">
                  {item.row?.is_hidden
                    ? <button type="button" className="btn ghost" disabled={visibilityBusy === item.row?.id} onClick={() => onRestore?.(item)}>Restore</button>
                    : <button type="button" className="btn ghost" disabled={visibilityBusy === item.row?.id} onClick={() => onHide?.(item)}>Hide</button>}
                  {onEdit && <button type="button" className="btn ghost" onClick={() => onEdit(item)} style={{ marginLeft: 6 }}>Edit</button>}
                </td>
              )}
              <td className="mentor-name-cell">
                <button
                  type="button"
                  onClick={() =>
                    onOpenDriver?.(
                      openShape(item.row, {
                        mentor_score: item.score,
                        fico: item.score,
                        ementor: item.score,
                      })
                    )
                  }
                >
                  {item.firstName}
                </button>
              </td>
              <td className="mentor-name-cell">
                <button
                  type="button"
                  onClick={() =>
                    onOpenDriver?.(
                      openShape(item.row, {
                        mentor_score: item.score,
                        fico: item.score,
                        ementor: item.score,
                      })
                    )
                  }
                >
                  {item.lastName}
                </button>
              </td>
              <td className={"mentor-score-cell " + scoreClass(item.score)} style={scoreGradient ? mentorScorePalette(item.score) || undefined : undefined}>
                {item.score == null ? "—" : Math.round(item.score)}
              </td>
              {["acceleration", "braking", "cornering", "distraction", "speedingRisk"].map((key) => (
                <td key={key} className={"mentor-risk-cell " + riskClass(item[key])}>
                  {item[key] || "—"}
                </td>
              ))}
              <td className={"mentor-number-cell " + ((item.speedingEvents ?? 0) > 0 ? "alert" : "safe")}>
                {item.speedingEvents ?? "—"}
              </td>
              <td className="mentor-number-cell training">
                {item.training ?? "—"}
              </td>
              <td className={"mentor-number-cell completed " + ((item.completed ?? 0) > 0 ? "done" : "zero")}>
                {item.completed ?? "—"}
              </td>
            </tr>
          ))}
          {!rows.length && (
            <tr>
              <td colSpan={(onHide || onRestore) ? 13 : 12}>
                <div className="mentor-report-empty">No eMentor rows match this report selection.</div>
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}


/* Generate a clean, self-contained report rather than capturing dashboard chrome. */
function createMentorImage(rows, site, date, threshold, reportType = "Daily") {
  const columns = [["#",44], ...REPORT_COLUMNS.map(([key,label]) => [label, key === "firstName" ? 230 : key === "lastName" ? 170 : key === "score" ? 75 : key === "speedingEvents" ? 130 : key === "training" || key === "completed" ? 100 : 126])];
  const width = columns.reduce((sum, column) => sum + column[1], 0) + 48;
  const rowHeight = 38;
  const height = 180 + rows.length * rowHeight;
  const canvas = document.createElement("canvas");
  const scale = Math.min(2, 8192 / height, 8192 / width, Math.sqrt(16000000 / (width * height)));
  canvas.width = Math.ceil(width * scale);
  canvas.height = Math.ceil(height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Image export is not supported by this browser.");
  ctx.scale(scale, scale);
  function rect(x,y,w,h,color) { ctx.fillStyle=color; ctx.fillRect(x,y,w,h); }
  function cell(x,y,w,h,color,border="#94a3b8") {
    rect(x,y,w,h,color);
    ctx.strokeStyle=border; ctx.lineWidth=1.2; ctx.strokeRect(x+.6,y+.6,w-1.2,h-1.2);
  }
  function label(value,x,y,w,color,size=17,bold=false,align="left") {
    ctx.save(); ctx.beginPath(); ctx.rect(x,y-23,w,32); ctx.clip();
    ctx.fillStyle=color; ctx.font=(bold ? "700 " : "500 ")+size+"px Arial, sans-serif";
    ctx.textAlign=align; ctx.textBaseline="middle";
    ctx.fillText(String(value ?? "—"),align==="center" ? x+w/2 : x+9,y,Math.max(1,w-14));ctx.restore();
  }
  rect(0,0,width,height,"#ffffff");
  rect(0,0,width,76,"#18213d");
  label("eMentor "+reportType+" Report",24,28,width-48,"#ffffff",25,true);
  label(site+"  ·  "+date,24,57,width-48,"#dce7fb",17);
  const scored=rows.filter(r=>r.score!=null);
  const below=scored.filter(r=>r.score<threshold).length;
  label(rows.length+" drivers  ·  "+below+" below "+threshold+"  ·  Minimum required score: "+threshold,24,99,width-48,"#26324d",18,true);
  let x=24;
  for(const [name,w] of columns){cell(x,120,w,36,"#25314f","#64748b");label(name,x,138,w,"#ffffff",16,true,"center");x+=w;}
  rows.forEach((row,i)=>{
    const y=156+i*rowHeight;
    const values=[i+1,...REPORT_COLUMNS.map(([key])=>key==="score"&&row[key]!=null?Math.round(row[key]):row[key])];
    let x=24;
    columns.forEach((column,j)=>{
      const w=column[1], key=j?REPORT_COLUMNS[j-1][0]:"index";
      const value=values[j]; let bg=i%2?"#f1f5f9":"#ffffff",fg="#101828";
      if(key==="score"){
        const palette=mentorScorePalette(row.score);
        if(palette){bg=palette.backgroundColor;fg=palette.color;}
      }
      if(["acceleration","braking","cornering","distraction","speedingRisk"].includes(key)){
        const risk=riskClass(value);
        [bg,fg]=risk==="high"?["#e00000","#ffffff"]:risk==="medium"?["#ffe45e","#4b3500"]:risk==="low"?["#a6ef68","#15360e"]:["#e2e8f0","#475569"];
      }
      if(key==="speedingEvents"&&value!=null&&value!==""){bg=Number(value)>0?"#e00000":"#a6ef68";fg=Number(value)>0?"#ffffff":"#15360e";}
      if(key==="completed"&&value!=null){bg=Number(value)===0?"#e00000":"#a6ef68";fg=Number(value)===0?"#ffffff":"#15360e";}
      cell(x,y,w,rowHeight,bg);
      label(value===""?"—":value,x,y+rowHeight/2,w,fg,17,key!=="index",["firstName","lastName"].includes(key)?"left":"center");
      x+=w;
    });
  });
  const data=canvas.toDataURL("image/png");
  if(!data.startsWith("data:image/png;base64,"))throw new Error("Unable to generate report image.");
  const bytes=Uint8Array.from(atob(data.split(",")[1]),c=>c.charCodeAt(0));
  return new File([bytes],"eMentor-"+site.replace(/[^a-z0-9-]/gi,"-")+"-"+date.replace(/[^a-z0-9-]/gi,"-")+".png",{type:"image/png"});
}

function downloadMentorFile(file) {
  const url=URL.createObjectURL(file);
  const a=document.createElement("a");
  a.href=url;a.download=file.name;document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}

export default function MentorView({
  organizationId,
  onOpenDriver,
  onImport,
  onSiteFilterChange,
  siteFilter = "all",
  refreshKey = 0,
}) {
  const weeklyLoad = useOperationalRows(organizationId, "mentor", refreshKey);
  const [dailyLoad, setDailyLoad] = useState({
    loading: true,
    error: "",
    rows: [],
  });
  const [reconciliationRows, setReconciliationRows] = useState([]);
  const [mode, setMode] = useState("daily");
  const [selectedDate, setSelectedDate] = useState("");
  const [selectedWeek, setSelectedWeek] = useState("");
  const [query, setQuery] = useState("");
  const [shareOpen, setShareOpen] = useState(false);
  const [scoreFilter, setScoreFilter] = useState("all");
  const [exportNotice, setExportNotice] = useState("");
  const [sort, setSort] = useState({ key: "score", direction: "asc" });
  const [mappingRefresh, setMappingRefresh] = useState(0);
  const [showHidden, setShowHidden] = useState(false);
  const [visibilityBusy, setVisibilityBusy] = useState("");
  const [editingItem, setEditingItem] = useState(null);
  const [editDriverQuery, setEditDriverQuery] = useState("");
  const [editDrivers, setEditDrivers] = useState([]);
  const [editBusy, setEditBusy] = useState(false);
  const [editError, setEditError] = useState("");

  useEffect(() => {
    let alive = true;

    if (!organizationId) {
      setDailyLoad({ loading: false, error: "", rows: [] });
      setReconciliationRows([]);
      return () => {};
    }

    (async () => {
      try {
        setDailyLoad((currentState) => ({ ...currentState, loading: true, error: "" }));
        const [rows, reconciliation] = await Promise.all([
          fetchMentorDailyRows(getSupabaseBrowserClient(), organizationId),
          fetchMentorReconciliationRows(getSupabaseBrowserClient(), organizationId),
        ]);
        if (alive) {
          setDailyLoad({ loading: false, error: "", rows });
          setReconciliationRows(reconciliation);
        }
      } catch (error) {
        if (alive) {
          setDailyLoad({
            loading: false,
            error: error?.message || "Could not load daily eMentor history.",
            rows: [],
          });
          setReconciliationRows([]);
        }
      }
    })();

    return () => {
      alive = false;
    };
  }, [organizationId, mappingRefresh, refreshKey]);

  const allDailyRows = dailyLoad.rows || [];
  const allWeeklyRows = weeklyLoad.rows || [];

  const weeklyRows = useMemo(
    () => {
      const selectedSite = String(siteFilter || "all").trim().toUpperCase();
      if (selectedSite === "ALL") return allWeeklyRows;
      // Activity Site is authoritative. Legacy null-site rows may only be
      // attributed when the source evidence itself names the selected site.
      return allWeeklyRows.filter((row) => {
        const activitySite = String(row?.site || row?.raw_data?.activity_site || "").trim().toUpperCase();
        if (activitySite) return activitySite === selectedSite;
        const evidence = JSON.stringify(row?.raw_data?.source_files || []).toUpperCase();
        return evidence.includes(selectedSite);
      });
    },
    [allWeeklyRows, siteFilter]
  );
  const dailyRows = useMemo(
    () => filterRowsBySite(allDailyRows, siteFilter),
    [allDailyRows, siteFilter]
  );
  const normalizedSelectedSite = String(siteFilter || "all").trim().toUpperCase();
  const globalLatestDate = useMemo(
    () => [...new Set(allDailyRows.map((row) => row.report_date).filter(Boolean))].sort().reverse()[0] || "",
    [allDailyRows]
  );
  const siteMismatch = useMemo(() => {
    if (!globalLatestDate || normalizedSelectedSite === "ALL") return null;
    const latestRows = allDailyRows.filter((row) => row.report_date === globalLatestDate);
    if (latestRows.some((row) => String(row.site || "").trim().toUpperCase() === normalizedSelectedSite)) return null;
    const counts = new Map();
    for (const row of latestRows) {
      const rowSite = String(row.site || row.raw_data?.activity_site || "").trim().toUpperCase();
      if (!rowSite || rowSite === normalizedSelectedSite) continue;
      counts.set(rowSite, (counts.get(rowSite) || 0) + 1);
    }
    const [best] = [...counts.entries()].sort((a, b) => b[1] - a[1]);
    return best ? { site: best[0], count: best[1], date: globalLatestDate } : null;
  }, [allDailyRows, globalLatestDate, normalizedSelectedSite]);

  const dates = useMemo(
    () =>
      [...new Set(dailyRows.map((row) => row.report_date).filter(Boolean))]
        .sort()
        .reverse(),
    [dailyRows]
  );
  const weeks = useMemo(
    () =>
      [...new Set(weeklyRows.map((row) => row.week_label).filter(Boolean))]
        .sort((a, b) => weekNo(a) - weekNo(b))
        .reverse(),
    [weeklyRows]
  );

  useEffect(() => {
    if (dates.length && !dates.includes(selectedDate)) setSelectedDate(dates[0]);
    if (!dates.length && selectedDate) setSelectedDate("");
  }, [dates, selectedDate]);

  useEffect(() => {
    if (weeks.length && !weeks.includes(selectedWeek)) setSelectedWeek(weeks[0]);
    if (!weeks.length && selectedWeek) setSelectedWeek("");
  }, [weeks, selectedWeek]);


  const selectedDailyRows = useMemo(
    () => dailyRows.filter((row) => row.report_date === selectedDate),
    [dailyRows, selectedDate]
  );

  // Keep unresolved encrypted source accounts in Driver Mapping below the report.
  // The main report must contain only safely identified driver snapshots.
  const dailyMap = useMemo(
    () => selectedDailyRows.map(makeItem).filter((item) => item.score != null),
    [selectedDailyRows]
  );

  const weeklyMap = useMemo(
    () =>
      weeklyRows
        .filter((row) => row.week_label === selectedWeek)
        .map(makeItem)
        .filter((item) => item.score != null || item.details),
    [weeklyRows, selectedWeek]
  );

  const unmatchedForDate = useMemo(() => reconciliationRows.filter((row) => {
    if (row.status !== "open") return false;
    if (!isActionableMentorReconciliation(row)) return false;
    if (String(row.payload?.reportDate || "") !== String(selectedDate || "")) return false;
    if (normalizedSelectedSite === "ALL") return true;
    const rowSite = String(row.site || row.payload?.driver?.site || row.payload?.driver?.details?.mentor?.station || "").trim().toUpperCase();
    return rowSite === normalizedSelectedSite;
  }), [reconciliationRows, selectedDate, normalizedSelectedSite]);

  const noTripRows = useMemo(() => {
    const rows = new Map();

    // Confirmed No Trip rows from mapped eMentor evidence.
    // Do not infer No Trip from a missing field: it must be an explicit Trip < 1.
    for (const row of selectedDailyRows) {
      const details = row.raw_data?.mentor || {};
      const trips = n(details.totalTrips);
      if (trips == null || trips >= 1) continue;

      const driverName = String(dname(row.drivers || {}) || "Unresolved driver").trim();
      const driverTrid = String(trid(row.drivers || {}) || "—").trim();
      const key = String(row.driver_id || driverTrid || driverName || row.source_identity_key || row.id);
      if (rows.has(key)) continue;

      rows.set(key, {
        id: key,
        driverName,
        trid: driverTrid || "—",
        beginRouteTime: details.beginRouteTime || "—",
        endRouteTime: details.endRouteTime || "—",
        status: details.tripStatusReason || "No trip registered",
      });
    }

    // Keep confirmed zero-trip eMentor records visible even when identity
    // reconciliation has not been completed yet.
    for (const row of unmatchedForDate) {
      const driver = row.payload?.driver || {};
      const details = driver.details?.mentor || {};
      const trips = n(details.totalTrips);
      if (trips == null || trips >= 1) continue;

      const driverName = String(driver.name || driver.full_name || "Unmatched eMentor driver").trim();
      const driverTrid = String(driver.trid || "—").trim();
      const key = String(row.id || driverTrid || driverName);
      if (rows.has(key)) continue;

      rows.set(key, {
        id: key,
        driverName,
        trid: driverTrid || "—",
        beginRouteTime: details.beginRouteTime || "—",
        endRouteTime: details.endRouteTime || "—",
        status: details.tripStatusReason || "No trip registered · identity mapping required",
      });
    }

    return [...rows.values()].sort((a, b) => a.driverName.localeCompare(b.driverName));
  }, [selectedDailyRows, unmatchedForDate]);

  const tripEvidenceComplete = useMemo(
    () => selectedDailyRows.some((row) => {
      const details = row.raw_data?.mentor || {};
      if (details.tripEvidenceSource === "ementor_shift_report") return true;
      return (row.raw_data?.source_files || []).some((name) => /shift.?report/i.test(String(name || "")));
    }),
    [selectedDailyRows]
  );

  const explicitTripRows = useMemo(
    () =>
      selectedDailyRows.filter((row) => {
        const details = row.raw_data?.mentor || {};
        return n(details.totalTrips) != null;
      }),
    [selectedDailyRows]
  );

  const recordedCount = useMemo(() => {
    const recorded = new Set();
    for (const row of selectedDailyRows) {
      const details = row.raw_data?.mentor || {};
      const trips = n(details.totalTrips);
      if (!(trips >= 1)) continue;
      recorded.add(String(row.driver_id || row.source_identity_key || row.id || ""));
    }
    recorded.delete("");
    return recorded.size;
  }, [selectedDailyRows]);

  const hasExplicitTripCounts = explicitTripRows.length > 0 || noTripRows.length > 0;
  const noTripCountReady = tripEvidenceComplete || hasExplicitTripCounts;

  function applySort(items) {
    return [...items].sort((a, b) => {
      const delta = compareValues(a, b, sort.key);
      return sort.direction === "asc" ? delta : -delta;
    });
  }

  function toggleSort(key) {
    setSort((currentSort) =>
      currentSort.key === key
        ? { key, direction: currentSort.direction === "asc" ? "desc" : "asc" }
        : { key, direction: key === "score" ? "asc" : "asc" }
    );
  }

  const activeRowsUnfiltered = mode === "daily" ? dailyMap : weeklyMap;
  const activeRows = mode === "daily"
    ? activeRowsUnfiltered.filter((item) => showHidden || !item.row?.is_hidden)
    : activeRowsUnfiltered;

  async function setDailyItemHidden(item, hidden) {
    const snapshotId = item?.row?.id;
    if (!snapshotId || visibilityBusy) return;
    setVisibilityBusy(snapshotId);
    try {
      await setMentorDailyVisibility(
        getSupabaseBrowserClient(),
        organizationId,
        snapshotId,
        hidden
      );
      setDailyLoad((current) => ({
        ...current,
        rows: current.rows.map((row) =>
          row.id === snapshotId ? { ...row, is_hidden: hidden } : row
        ),
      }));
    } finally {
      setVisibilityBusy("");
    }
  }
  async function openMappingEditor(item) {
    setEditingItem(item);
    setEditDriverQuery("");
    setEditError("");
    try {
      setEditDrivers(await fetchMentorMappingDrivers(getSupabaseBrowserClient(), organizationId));
    } catch (error) {
      setEditError(error?.message || "Could not load drivers.");
    }
  }

  async function saveMappingCorrection(driverId) {
    if (!editingItem || editBusy) return;
    const key = String(editingItem.row?.source_identity_key || "").trim();
    const source = reconciliationRows.find((row) =>
      String(row.payload?.driver?.mentorHash || row.payload?.driver?.details?.mentor?.identityKey || "").trim() === key
    );
    if (!source) {
      setEditError("No editable source mapping was found for this row. Use Driver Mapping to review its original source.");
      return;
    }
    setEditBusy(true);
    setEditError("");
    try {
      await reassignMentorMapping(getSupabaseBrowserClient(), organizationId, source.id, driverId);
      setEditingItem(null);
      setMappingRefresh((value) => value + 1);
    } catch (error) {
      setEditError(error?.message || "Could not update this mapping.");
    } finally {
      setEditBusy(false);
    }
  }

  const searchedRows = activeRows.filter((item) =>
    [
      item.firstName,
      item.lastName,
      dname(item.driver),
      trid(item.driver),
      item.score,
    ]
      .join(" ")
      .toLowerCase()
      .includes(query.trim().toLowerCase())
  );
  const visibleRows = applySort(searchedRows.filter(item => scoreFilter === "all" || (item.score != null && (scoreFilter === "below" ? item.score < TARGETS.mentor : item.score >= TARGETS.mentor))));
  const exportRows = visibleRows.filter(item => !item.row?.is_hidden);
  const reportRows = applySort(activeRows);

  if (mode === "daily" && dailyLoad.loading) {
    return <Loading text="Loading daily eMentor history…" />;
  }
  if (mode === "weekly" && weeklyLoad.loading) {
    return <Loading text="Loading weekly eMentor scorecards…" />;
  }
  if (mode === "daily" && dailyLoad.error) {
    return <ErrorBox error={dailyLoad.error} />;
  }
  if (mode === "weekly" && weeklyLoad.error) {
    return <ErrorBox error={weeklyLoad.error} />;
  }

  const scored = activeRows.filter((item) => item.score != null);
  const average = scored.length
    ? scored.reduce((sum, item) => sum + item.score, 0) / scored.length
    : null;
  const below = scored.filter((item) => item.score < TARGETS.mentor).length;
  const passed = scored.filter((item) => item.score >= TARGETS.mentor).length;
  const siteLabel = siteFilter === "all" ? "All sites" : siteFilter;
  const periodLabel =
    mode === "daily"
      ? formatDate(selectedDate)
      : selectedWeek
        ? selectedWeek + " weekly scorecard"
        : "No weekly period";

  async function exportImage(share = false) {
    setExportNotice("");
    try {
      const file = createMentorImage(exportRows, siteLabel, mode === "weekly" ? selectedWeek : formatDate(selectedDate), TARGETS.mentor, mode === "weekly" ? "Weekly" : "Daily");
      if (share && navigator.canShare?.({files:[file]}) && navigator.share) {
        await navigator.share({files:[file]});
      } else {
        downloadMentorFile(file);
        setExportNotice(share ? "Image downloaded. Open WhatsApp and attach the PNG to your chosen chat." : "Report image downloaded.");
      }
    } catch(error) {
      if(error?.name !== "AbortError") setExportNotice(error?.message || "Could not export the report.");
    }
  }

  async function exportExcel() {
    setExportNotice("");
    try {
      const XLSX = await import("xlsx");
      const rows = [REPORT_COLUMNS.map(([,label])=>label), ...exportRows.map(item=>REPORT_COLUMNS.map(([key])=>item[key]??""))];
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), "eMentor");
      XLSX.writeFile(workbook, "MetrixIQ-eMentor-"+siteLabel+"-"+(mode === "weekly" ? selectedWeek : selectedDate)+".xlsx");
      setExportNotice("Excel report downloaded.");
    } catch(error) { setExportNotice(error?.message || "Could not export Excel."); }
  }

  const scoreFilters = (<div className="mentor-score-filters" aria-label="Filter by score">
            {[["all","All ("+activeRows.length+")"],["below","Below "+TARGETS.mentor+" ("+below+")"],["passed",TARGETS.mentor+"+ ("+passed+")"]].map(([key,label])=>
              <button type="button" key={key} className={"mentor-filter "+key+(scoreFilter===key?" selected":"")} aria-pressed={scoreFilter===key} onClick={()=>setScoreFilter(key)}>{label}</button>
            )}
          </div>);
  const exportBar = (<div className="mentor-export-bar">
            <div className="mentor-export-summary"><strong>{below} drivers below the required score ({TARGETS.mentor})</strong><small>{exportRows.length} visible drivers in export · Minimum score {TARGETS.mentor}</small></div>
            <div className="mentor-export-buttons">
              <button type="button" className="btn mentor-download" disabled={!exportRows.length} onClick={()=>exportImage(false)}>↓ Download Image</button>
              <button type="button" className="btn mentor-whatsapp" disabled={!exportRows.length} onClick={()=>exportImage(true)}>Send to WhatsApp</button>
              <button type="button" className="btn ghost" disabled={!exportRows.length} onClick={exportExcel}>↓ Export Excel</button>
            </div>
            {exportNotice && <p role="status" className="mentor-export-notice">{exportNotice}</p>}
            <MentorCoachingMessages key={JSON.stringify([organizationId,siteLabel,periodLabel])} rows={reportRows.filter(item=>!item.row?.is_hidden)} threshold={TARGETS.mentor} site={siteLabel} period={periodLabel} noTripRows={mode==="daily"?noTripRows:[]} tripEvidenceComplete={tripEvidenceComplete} onImage={(rows)=>downloadMentorFile(createMentorImage(rows,siteLabel,mode==="weekly"?selectedWeek:formatDate(selectedDate),TARGETS.mentor,mode==="weekly"?"Weekly":"Daily"))}/>
          </div>);
  const modernStyles = (<style>{`
            .mentor-modern{background:#f7f8fc;border:1px solid #e2e8f0;box-shadow:0 6px 24px #17233d0a}
            .mentor-modern .mentor-report-toolbar{background:#fff}
            .mentor-modern .mentor-daily-kpis article{border-radius:12px;border:1px solid #dbe4ef;background:#e9f7f1;color:#173c35}
            .mentor-modern .mentor-daily-kpis article:nth-child(2){background:#eaf0fb;color:#263a62}
            .mentor-modern .mentor-daily-kpis article:nth-child(3){background:#f0eafa;color:#49316d}
            .mentor-modern .mentor-daily-kpis article.warn,.mentor-modern .mentor-daily-kpis article.bad{background:#fff1f2;color:#9f1239}
            .mentor-modern .mentor-report-scroll{margin:0 14px;width:calc(100% - 28px);border:1px solid #dce3ee;border-radius:12px}
            .mentor-modern .mentor-report-table{min-width:1130px}
            .mentor-modern .mentor-report-table th.mentor-head{background:#202b48;color:#fff;border-color:#ffffff1a}
            .mentor-modern .mentor-report-table td{height:36px;border-color:#e2e8f0}
            .mentor-modern .mentor-report-table th button{padding:0 6px}
            .mentor-modern .mentor-report-table .mentor-name-cell{min-width:115px}
            .mentor-modern .mentor-name-cell button{text-align:left;padding:0 8px}
            .mentor-modern .mentor-report-table .mentor-risk-cell{min-width:100px}
            .mentor-modern .mentor-report-table .mentor-number-cell{min-width:64px}
            .mentor-modern .mentor-report-table .mentor-score-cell{min-width:66px}
            .mentor-modern .mentor-report-table .mentor-risk-cell.low,.mentor-modern .mentor-report-table .mentor-number-cell.safe,.mentor-modern .mentor-report-table .mentor-number-cell.completed.done,.mentor-modern .mentor-report-table .mentor-score-cell.strong,.mentor-modern .mentor-report-table .mentor-score-cell.target{background:#dcfce7;color:#166534}
            .mentor-modern .mentor-report-table .mentor-risk-cell.medium{background:#fef3c7;color:#854d0e}
            .mentor-modern .mentor-report-table .mentor-risk-cell.high,.mentor-modern .mentor-report-table .mentor-number-cell.alert,.mentor-modern .mentor-report-table .mentor-number-cell.completed.zero,.mentor-modern .mentor-report-table .mentor-score-cell.critical,.mentor-modern .mentor-report-table .mentor-score-cell.poor,.mentor-modern .mentor-report-table .mentor-score-cell.warning{background:#fee2e2;color:#991b1b}
            .mentor-modern .mentor-report-table .mentor-number-cell.training{background:#f8fafc;color:#17233d}
            .mentor-score-filters{display:flex;gap:8px;flex-wrap:wrap;padding:10px 14px}
            .mentor-filter{font:inherit;font-size:12px;font-weight:750;padding:8px 14px;border:1px solid transparent;border-radius:8px;cursor:pointer;background:#e8eaf5;color:#334155}
            .mentor-filter.below{background:#fee2e2;color:#991b1b}.mentor-filter.passed{background:#dcfce7;color:#166534}
            .mentor-filter.selected{outline:2px solid currentColor;outline-offset:2px}.mentor-filter.all.selected{background:#5140ba;color:#fff;outline-color:#5140ba}
            .mentor-export-bar{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin:14px;padding:14px;border:1px solid #dbe3ef;border-radius:12px;background:#fff}
            .mentor-export-summary{display:grid;gap:4px;color:#17233d;font-size:13px}.mentor-export-summary small{color:#64748b}
            .mentor-export-buttons{display:flex;gap:8px;flex-wrap:wrap}
            .mentor-export-buttons .mentor-download{background:#fff;color:#5140ba;border:1px solid #5140ba}
            .mentor-export-buttons .mentor-whatsapp{background:#167b43;color:#fff;border:1px solid #167b43}
            .mentor-export-buttons button:disabled{opacity:.5;cursor:not-allowed}
            .mentor-export-notice{width:100%;margin:0;color:#334155;font-size:12px}
            @media(max-width:640px){.mentor-export-buttons{width:100%}.mentor-export-buttons button{flex:1 1 auto}.mentor-modern .mentor-report-scroll{margin:0 8px;width:calc(100% - 16px)}}
            .mentor-modern .mentor-weekly-summary{grid-template-columns:repeat(4,minmax(0,1fr))}
            .mentor-modern .mentor-weekly-summary article:nth-child(2){background:#eaf0fb;color:#263a62}
            .mentor-modern .mentor-weekly-summary article.warn{background:#fff1f2;color:#9f1239}
            .mentor-modern .mentor-weekly-summary article:nth-child(3){background:#e9f7f1;color:#173c35}
            .mentor-modern .mentor-weekly-summary article:nth-child(4){background:#f0eafa;color:#49316d}
            .mentor-modern .mentor-weekly-shell-table .mentor-report-table{min-width:1030px}
            @media(max-width:780px){.mentor-modern .mentor-weekly-summary{grid-template-columns:repeat(2,minmax(0,1fr))}}
            @media(max-width:420px){.mentor-modern .mentor-weekly-summary{grid-template-columns:1fr}}
          `}</style>);
  const shareDialog = (shareOpen && (
          <div
            className="mentor-share-overlay"
            role="dialog"
            aria-modal="true"
            aria-label="eMentor share view"
            onClick={() => setShareOpen(false)}
          >
            <div className="mentor-share-sheet daily" onClick={(event) => event.stopPropagation()}>
              <div className="mentor-share-hero">
                <span className="mentor-share-eyebrow">EMENTOR · {mode.toUpperCase()} REPORT</span>
                <h2>{siteLabel} · {periodLabel}</h2>
                <p>Safe-driving performance · minimum required score {TARGETS.mentor}+</p>
              </div>
              <div className="mentor-share-kpis">
                <div><span>Average</span><strong>{average == null ? "—" : Math.round(average)}</strong></div>
                <div><span>Drivers</span><strong>{scored.length}</strong></div>
                <div><span>{TARGETS.mentor}+</span><strong>{passed}</strong></div>
                <div><span>Below {TARGETS.mentor}</span><strong>{below}</strong></div>
              </div>
              <MentorReportTable
                rows={reportRows}
                sort={sort}
                onSort={() => {}}
                onOpenDriver={null}
                compact
                scoreGradient
              />
              <div className="mentor-share-footer">
                <span>eMentor {mode === "weekly" ? "Weekly" : "Daily"} Report</span>
                <span>{periodLabel} · {siteLabel}</span>
              </div>
              <div className="mentor-share-actions">
                <button type="button" className="btn ghost" onClick={() => setShareOpen(false)}>Close</button>
                <button type="button" className="btn primary" onClick={() => window.print()}>Print / Save view</button>
              </div>
            </div>
          </div>
        ));
  function changeReportMode(nextMode) {
    setMode(nextMode);
    setScoreFilter("all");
    setExportNotice("");
    setShareOpen(false);
  }

  if (mode === "daily") {
    return (
      <>
        <section className="mentor-daily-shell mentor-modern">
          <div className="mentor-report-toolbar">
            <div className="mentor-report-title">
              <span className="mentor-report-icon mentor-report-icon-logo" aria-hidden="true"><img src="/ementor-ddp.svg" alt="" /></span>
              <div>
                <span className="page-kicker">EMENTOR SAFETY</span>
                <h1>eMentor Trip Check</h1>
                <p>
                  Date: <b>{formatDate(selectedDate)}</b>
                  <span>•</span>
                  Report Type: <b>Daily</b>
                </p>
              </div>
            </div>

            <div className="mentor-report-controls">
              <label className="mentor-control">
                <span>Date</span>
                <select
                  value={selectedDate}
                  onChange={(event) => setSelectedDate(event.target.value)}
                  aria-label="Select eMentor report date"
                >
                  {dates.length ? (
                    dates.map((date) => (
                      <option key={date} value={date}>{formatDate(date)}</option>
                    ))
                  ) : (
                    <option value="">No daily uploads</option>
                  )}
                </select>
              </label>

              <label className="mentor-search-control">
                <span aria-hidden="true">⌕</span>
                <input
                  aria-label="Search Mentor drivers"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search driver names…"
                />
              </label>

              <button
                type="button"
                className="btn mentor-report-button"
                onClick={() => setShareOpen(true)}
                disabled={!reportRows.length}
              >
                Daily report
              </button>

              {onImport && (
                <button type="button" className="btn primary" onClick={() => onImport({ mentorMode: "daily", mentorDate: selectedDate })}>
                  Import eMentor
                </button>
              )}
            </div>
          </div>

          {siteMismatch && (
            <div className="mentor-site-mismatch">
              <div>
                <b>Latest daily eMentor upload: {siteMismatch.site}</b>
                <span>{formatDate(siteMismatch.date)} · {siteMismatch.count} recorded row(s). You are viewing {normalizedSelectedSite}.</span>
              </div>
              {onSiteFilterChange && (
                <button type="button" className="btn primary" onClick={() => onSiteFilterChange(siteMismatch.site)}>
                  Switch to {siteMismatch.site}
                </button>
              )}
            </div>
          )}

          <div className="mentor-mode-switch">
            <button type="button" className="active">Daily</button>
            <button type="button" onClick={() => changeReportMode("weekly")}>Weekly scorecard</button>
            <span>Minimum required score: <b>{TARGETS.mentor}+</b></span>
          </div>

          <div className="mentor-daily-kpis">
            <article><span>Recorded</span><strong>{hasExplicitTripCounts ? recordedCount : "—"}</strong><small>{hasExplicitTripCounts ? "Drivers with at least 1 eMentor trip" : "Trip count not available in this report"}</small></article>
            <article className={unmatchedForDate.length ? "warn" : ""}><span>Unmatched</span><strong>{unmatchedForDate.length}</strong><small>Identity mapping required</small></article>
            <article className={noTripRows.length ? "bad" : ""}><span>No Trip Recorder</span><strong>{noTripCountReady ? noTripRows.length : "—"}</strong><small>{tripEvidenceComplete ? "Confirmed from eMentor Shift Report" : noTripRows.length ? "Confirmed Trip < 1 rows found in eMentor" : hasExplicitTripCounts ? "No zero-trip rows in the current Driver Report" : "Import eMentor Shift Report (VRM) to verify"}</small></article>
          </div>

          {scoreFilters}
          <MentorReportTable
            rows={visibleRows}
            sort={sort}
            onSort={toggleSort}
            onOpenDriver={onOpenDriver}
            onHide={(item) => setDailyItemHidden(item, true)}
            onRestore={(item) => setDailyItemHidden(item, false)}
            onEdit={openMappingEditor}
            visibilityBusy={visibilityBusy}
            scoreGradient
          />
          {exportBar}
          <section className={"mentor-no-trip "+(noTripRows.length ? "has-missing" : "")}>
            <div className="mentor-no-trip-head">
              <div><span className="page-kicker">EMENTOR TRIP CHECK</span><h2>No Trip Recorder</h2></div>
              <div style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap"}}><button type="button" className="btn mentor-download" disabled={!noTripRows.length} onClick={()=>{try{downloadMentorFile(createNoTripImage(noTripRows,siteLabel,formatDate(selectedDate),tripEvidenceComplete));setExportNotice("No Trip Recorded image downloaded.");}catch(e){setExportNotice(e.message||"Image export failed.");}}}>↓ Download No Trip Image</button><strong>{noTripCountReady ? noTripRows.length : "—"}</strong></div>
            </div>
            {noTripRows.length ? (
              <>
                <div className="mentor-no-trip-table-wrap"><table className="mentor-no-trip-table"><thead><tr><th>Driver</th><th>TRID</th><th>Begin</th><th>End</th><th>Status</th></tr></thead><tbody>{noTripRows.map((row) => <tr key={row.id}><td><b>{row.driverName}</b></td><td>{row.trid}</td><td>{row.beginRouteTime}</td><td>{row.endRouteTime}</td><td><span>● {row.status}</span></td></tr>)}</tbody></table></div>
                {!tripEvidenceComplete && <p className="mentor-no-trip-info">These are explicit Trip = 0 rows from eMentor. Import the eMentor Shift Report (VRM) for the same date to verify the complete trip list.</p>}
              </>
            ) : tripEvidenceComplete ? (
              <p className="mentor-no-trip-info ok">✓ Every driver in the eMentor Shift Report has at least 1 registered trip for {formatDate(selectedDate)}.</p>
            ) : hasExplicitTripCounts ? (
              <div className="mentor-no-trip-info">
                <b>0 confirmed No Trip rows in the current Driver Report.</b>{" "}
                Drivers who never started a trip may be omitted from the Driver Report entirely, so import the
                <b> eMentor Shift Report (VRM)</b> for {formatDate(selectedDate)} to identify them accurately.
                {onImport && (
                  <button type="button" className="btn ghost" onClick={() => onImport({ mentorMode: "daily", mentorDate: selectedDate })} style={{ marginLeft: "10px" }}>
                    Import Shift Report
                  </button>
                )}
              </div>
            ) : (
              <div className="mentor-no-trip-info">
                To identify drivers with fewer than 1 registered eMentor trip, import the
                <b> eMentor Shift Report (VRM)</b> for {formatDate(selectedDate)}. MetrixIQ reads the Trip /
                Begin Route Time / End Route Time fields directly. Daily Dispatch is not used.
                {onImport && (
                  <button type="button" className="btn ghost" onClick={() => onImport({ mentorMode: "daily", mentorDate: selectedDate })} style={{ marginLeft: "10px" }}>
                    Import Shift Report
                  </button>
                )}
              </div>
            )}
          </section>

          <div className="mentor-mode-switch">
            <button type="button" className={showHidden ? "active" : ""} onClick={() => setShowHidden((value) => !value)}>
              {showHidden ? "Hide hidden rows" : "Show hidden rows"}
            </button>
            <span>{dailyMap.filter((item) => item.row?.is_hidden).length} hidden account(s)</span>
          </div>

          {editingItem && (
            <div className="mentor-create-backdrop" role="presentation" onMouseDown={() => !editBusy && setEditingItem(null)}>
              <div className="mentor-create-modal" role="dialog" aria-modal="true" aria-label="Edit eMentor driver mapping" onMouseDown={(event) => event.stopPropagation()}>
                <div className="mentor-create-title">
                  <div><b>Edit eMentor Mapping</b><small>{editingItem.firstName} {editingItem.lastName} · Score {editingItem.score ?? "—"}</small></div>
                  <button type="button" disabled={editBusy} onClick={() => setEditingItem(null)}>×</button>
                </div>
                <label>Choose correct driver
                  <input autoFocus type="search" value={editDriverQuery} onChange={(event) => setEditDriverQuery(event.target.value)} placeholder="Search driver name or TRID…" />
                </label>
                {editError && <div className="mentor-mapping-error">{editError}</div>}
                <div style={{ maxHeight: 260, overflowY: "auto" }}>
                  {editDrivers.filter((driver) => `${driver.full_name || ""} ${driver.trid || ""}`.toLowerCase().includes(editDriverQuery.trim().toLowerCase())).slice(0, 30).map((driver) => (
                    <button key={driver.id} type="button" className="btn ghost" disabled={editBusy} onClick={() => saveMappingCorrection(driver.id)} style={{ display: "block", width: "100%", textAlign: "left", marginBottom: 4 }}>
                      {driver.full_name} {driver.site ? `· ${driver.site}` : ""}
                    </button>
                  ))}
                </div>
                <div className="mentor-create-actions">
                  <button type="button" className="btn ghost" disabled={editBusy} onClick={() => setEditingItem(null)}>Cancel</button>
                  <button type="button" className="btn ghost" disabled={editBusy} onClick={() => { if (window.confirm("Unlink this eMentor identity? Scores will be preserved.")) saveMappingCorrection(null); }}>Unlink</button>
                </div>
              </div>
            </div>
          )}

          <MentorMappingPanel organizationId={organizationId} reportDate={selectedDate} siteFilter={siteFilter} snapshotIdentityKeys={selectedDailyRows.map((row) => row.source_identity_key)} onChanged={() => setMappingRefresh((value) => value + 1)} />

          <footer className="mentor-report-footer">
            <span>
              Showing {visibleRows.length ? 1 : 0} - {visibleRows.length} of {activeRows.length} drivers
              {query ? " · filtered" : ""}
            </span>
            <span>MetrixIQ · Daily eMentor Report · {formatDate(selectedDate)}</span>
          </footer>
          {modernStyles}
        </section>

        {shareDialog}
      </>
    );
  }

  return (
    <>
      <section className="mentor-daily-shell mentor-modern">
        <div className="mentor-report-toolbar">
          <div className="mentor-report-title">
            <span className="mentor-report-icon mentor-report-icon-logo" aria-hidden="true"><img src="/ementor-ddp.svg" alt="" /></span>
            <div>
              <span className="page-kicker">EMENTOR SAFETY</span>
              <h1>Weekly eMentor Performance</h1>
              <p>Week: <b>{selectedWeek || "—"}</b><span>•</span> Report Type: <b>Weekly</b></p>
            </div>
          </div>
          <div className="mentor-report-controls">
            <label className="mentor-control">
              <span>Week</span>
              <select aria-label="Select weekly eMentor scorecard" value={selectedWeek} onChange={(event) => {setSelectedWeek(event.target.value);setExportNotice("");}}>
                {weeks.length ? weeks.map((week) => <option key={week} value={week}>{week}</option>) : <option value="">No weekly scorecards</option>}
              </select>
            </label>
            <label className="mentor-search-control">
              <span aria-hidden="true">⌕</span>
              <input aria-label="Search Mentor drivers" value={query} onChange={(event)=>setQuery(event.target.value)} placeholder="Search driver names…" />
            </label>
            <button type="button" className="btn mentor-report-button" onClick={()=>setShareOpen(true)} disabled={!reportRows.length}>Weekly report</button>
            {onImport && <button type="button" className="btn primary" onClick={() => onImport({ mentorMode: "weekly", mentorWeek: selectedWeek })}>Import eMentor</button>}
          </div>
        </div>
        <div className="mentor-mode-switch">
          <button type="button" onClick={()=>changeReportMode("daily")}>Daily</button>
          <button type="button" className="active">Weekly scorecard</button>
          <span>Minimum required score: <b>{TARGETS.mentor}+</b></span>
        </div>
        <div className="mentor-daily-kpis mentor-weekly-summary">
          <article><span>Average score</span><strong>{average == null ? "—" : Math.round(average)}</strong><small>{targetLabel("mentor")}</small></article>
          <article className={below ? "warn" : ""}><span>Below target</span><strong>{below}</strong><small>{periodLabel}</small></article>
          <article><span>At / above target</span><strong>{passed}</strong><small>{TARGETS.mentor}+ required</small></article>
          <article><span>Driver records</span><strong>{activeRows.length}</strong><small>Current scope</small></article>
        </div>
        {scoreFilters}
        <div className="mentor-weekly-shell-table">
          <MentorReportTable rows={visibleRows} sort={sort} onSort={toggleSort} onOpenDriver={onOpenDriver} scoreGradient />
        </div>
        {exportBar}
        <footer className="mentor-report-footer">
          <span>Showing {visibleRows.length} of {activeRows.length} drivers{query || scoreFilter!=="all" ? " · filtered" : ""}</span>
          <span>MetrixIQ · Weekly eMentor Report · {selectedWeek}</span>
        </footer>
        {modernStyles}
      </section>
      {shareDialog}
    </>
  );
}
