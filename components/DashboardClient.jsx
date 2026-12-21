"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import Brand from "./Brand";
import { PlatformRegistrationAlerts } from "./admin/PlatformRegistrationAlerts";
import { touchPlatformPresence } from "../lib/data/platformMonitor";
import { perfNow, recordAppTiming, flushAppTimings, clearAppTimings } from "../lib/data/appPerformance";
import { PlanOnboardingView } from "./saas/PlanOnboardingView";
import TrialBanner from "./saas/TrialBanner";
import { DemoDataBanner } from "./dashboard/DemoData";
import { isDemoTrid } from "../lib/demo/demoWorkspace";
import { SuspendedWorkspaceView } from "./saas/SuspendedWorkspaceView";
import PageNotices from "./ui/PageNotice";
import { canAccessNav as canAccessPlanNav, canShowStationView, hasStationTools } from "../lib/permissions/navigation";
import { getSupabaseBrowserClient } from "../lib/supabase/client";
import OwnerAnalyticsBriefing from "./admin/OwnerAnalyticsBriefing";
import { aggregateFleetHistory } from "./HistoricalAnalytics";
import { NAV_ICONS as icon, NAV_ITEMS as nav, NAV_GROUPS, sidebarPresentation } from "./dashboard/navigation";
import { avg, initials } from "./dashboard/utils";
import { loadWorkspaceShellContext, fetchWorkspaceScorecards } from "../lib/data/workspace";
import { fetchCommandCenterSummary } from "../lib/data/commandCenter";
import { fetchDriverHistory } from "../lib/data/driverMetrics";
import { fetchDashboardHistory } from "../lib/data/dashboardHistory";
import { mapScorecardRow } from "../lib/data/scorecards";
import { autoReassessAiInterventions, refreshSlaEscalations, runAutomationEngine } from "../lib/data/automationV8";
import { DashboardView } from "./dashboard/DashboardViews";
import HomeView from "./dashboard/HomeView";
import "../app/metrixiq-v2.css";
import "../app/metrixiq-v2-modules.css";
import "../app/metrixiq-v3-workspaces.css";
import NotificationsCenterV2 from "./notifications/NotificationsCenterV2";
import ManagerChat from "./chat/ManagerChat";
import ChatHeaderButton from "./chat/ChatHeaderButton";
import { fetchOrganizationHierarchy, upsertOrganizationSiteProfile } from "../lib/data/enterpriseV7";
import { activateWorkspaceMode, createBillingCheckout } from "../lib/data/billing";

function ModuleLoading() { return <div className="panel" role="status" style={{ padding: 24 }}>Loading module…</div>; }

// Loaded only when opened: these pages are large (Site Operations pulls in
// the Excel library), so they no longer slow down every page of the app.
const BillingProView = dynamic(() => import("./billing/BillingProView").then((m) => m.BillingProView), { loading: ModuleLoading });
const TeamAccessHub = dynamic(() => import("./team/TeamAccessHub"), { loading: ModuleLoading });
const PlatformAdminView = dynamic(() => import("./admin/PlatformAdminView").then((m) => m.PlatformAdminView), { loading: ModuleLoading });
const NotificationsPageV2 = dynamic(() => import("./notifications/NotificationsPageV2"), { loading: ModuleLoading });
const ActionCenterV2 = dynamic(() => import("./automation/ActionCenterV2"), { loading: ModuleLoading });
const SiteOperationsCenter = dynamic(() => import("./sites/SiteOperationsCenter"), { loading: ModuleLoading });
const MobileManagerMode = dynamic(() => import("./mobile/MobileManagerMode"), { loading: ModuleLoading });
const AccountSettingsView = dynamic(() => import("./account/AccountSettingsView"), { loading: ModuleLoading });
const CdfView = dynamic(() => import("./customer-feedback/CdfView"), { loading: ModuleLoading });
const DriverFeedbackView = dynamic(() => import("./feedback/DriverFeedbackView"), { loading: ModuleLoading });
const DriverLinkCenter = dynamic(() => import("./feedback/DriverLinkCenter"), { loading: ModuleLoading });
const DriverDirectoryView = dynamic(() => import("./drivers/DriverDirectoryView"), { loading: ModuleLoading });
const DriverMasterView = dynamic(() => import("./drivers/DriverMasterView"), { loading: ModuleLoading });
const IadcView = dynamic(() => import("./operations/IadcView"), { loading: ModuleLoading });
const PodQualityView = dynamic(() => import("./operations/PodQualityView"), { loading: ModuleLoading });
const Dls4PodYesterday = dynamic(() => import("./operations/Dls4PodYesterday"), { loading: ModuleLoading });
const CustomerComplianceView = dynamic(() => import("./operations/CustomerComplianceView"), { loading: ModuleLoading });
const MentorView = dynamic(() => import("./operations/MentorView"), { loading: ModuleLoading });
const DailyConcessionsView = dynamic(() => import("./operations/DailyConcessionsView"), { loading: ModuleLoading });
const ConcessionsView = dynamic(() => import("./operations/ConcessionsView"), { loading: ModuleLoading });
const CoachingV3 = dynamic(() => import("./coaching/CoachingV3"), { loading: ModuleLoading });
const CheckLorView = dynamic(() => import("./lor/CheckLorView"), { loading: ModuleLoading });
const NdnrView = dynamic(() => import("./ndnr/NdnrView"), { loading: ModuleLoading });
const CheckMentorView = dynamic(() => import("./mentor-check/CheckMentorView"), { loading: ModuleLoading });
const Driver360V2 = dynamic(() => import("./drivers/Driver360V2"), { loading: ModuleLoading });
const DriverScorecardsView = dynamic(() => import("./scorecards/DriverScorecardsV22"), { loading: ModuleLoading });
const SiteScorecardsView = dynamic(() => import("./scorecards/ScorecardViews").then(module => module.SiteScorecardsView), { loading: ModuleLoading });

const ReportBuilderV2 = dynamic(() => import("./reports/ReportBuilderV2"), { loading: ModuleLoading });
const ExecutiveAnalystV2 = dynamic(() => import("./intelligence/ExecutiveAnalystV2"), { loading: ModuleLoading });
const ImportCenterV2 = dynamic(() => import("./imports/ImportCenterV2"), { loading: ModuleLoading });
const WavePlanView = dynamic(() => import("./sites/WavePlanView"), { loading: ModuleLoading });
const EvidenceIncidentCenter = dynamic(() => import("./evidence/EvidenceIncidentCenter"), { loading: ModuleLoading });
const PortfolioDashboard = dynamic(() => import("./enterprise/PortfolioDashboard"), { loading: ModuleLoading });
const IntegrationDeliveryCenter = dynamic(() => import("./integrations/IntegrationDeliveryCenter"), { loading: ModuleLoading });
const ReliabilityCenter = dynamic(() => import("./platform/ReliabilityCenter"), { loading: ModuleLoading });
const AutomationCenter = dynamic(() => import("./automation/AutomationCenter"), { loading: ModuleLoading });
const WhatIfSimulator = dynamic(() => import("./simulator/WhatIfSimulator"), { loading: ModuleLoading });
const DataQualityV2 = dynamic(() => import("./data-quality/DataQualityV2"), { loading: ModuleLoading });
const AuditCenter = dynamic(() => import("./governance/AuditCenter"), { loading: ModuleLoading });
const SavedViewsBulkActions = dynamic(() => import("./management/SavedViewsBulkActions"), { loading: ModuleLoading });
const RouteProfitability = dynamic(() => import("./finance/RouteProfitability"), { loading: ModuleLoading });
const EnterpriseSettings = dynamic(() => import("./enterprise/EnterpriseSettings"), { loading: ModuleLoading });
const IntegrationHub = dynamic(() => import("./platform/IntegrationHub"), { loading: ModuleLoading });

const WeeklyCoach = dynamic(() => import("./ai-coach/WeeklyCoach"), { loading: ModuleLoading });
const AiLabView = dynamic(() => import("./ai-lab/AiLabView"), { loading: () => <div className="panel" style={{ padding: 24 }}>Opening AI Lab…</div> });

function validSiteCode(value) {
  const site = String(value || "").trim().toUpperCase();
  return /^[A-Z]{2,5}\d{1,3}$/.test(site) ? site : "";
}

const SITE_SCOPED_VIEWS = new Set(["daily-dispatch","site-operations","iadc","pod","dls4-pod-yesterday","dcr-yesterday","dcr","cc","cdf","mentor","check-lor","ndnr","check-mentor","daily-concessions"]);

export default function DashboardClient() {
  const router = useRouter();
  const [active, setActive] = useState("dashboard");
  const [previousActive, setPreviousActive] = useState("drivers");
  const [session, setSession] = useState(null);
  const [workspace, setWorkspace] = useState(null);
  const [dbDrivers, setDbDrivers] = useState([]);
  const workspaceDataScopeRef = useRef(null);
  const navigationTimingRef = useRef(null);
  const [performanceLoading, setPerformanceLoading] = useState({ scorecards: true, history: true });
  const [performanceError, setPerformanceError] = useState("");
  const [analysis, setAnalysis] = useState(null);
  const [mobile, setMobile] = useState(false);
  // A fixed backdrop alone does not prevent iOS Safari from scrolling the page.
  // Freeze the document at its current position, then restore it on close.
  useEffect(() => {
    if (!mobile) return;
    const media = window.matchMedia("(max-width: 900px)");
    if (!media.matches) { setMobile(false); return; }
    const html = document.documentElement;
    const body = document.body;
    const x = window.scrollX, y = window.scrollY;
    const changes = [
      [html, "overflow", "hidden"],
      [html, "overscroll-behavior", "none"],
      [body, "position", "fixed"],
      [body, "top", `-${y}px`],
      [body, "left", `-${x}px`],
      [body, "width", "100%"],
      [body, "overflow", "hidden"],
    ];
    const previous = changes.map(([node, name]) => [node, name, node.style.getPropertyValue(name), node.style.getPropertyPriority(name)]);
    for (const [node, name, value] of changes) node.style.setProperty(name, value);
    const onResize = () => { if (!media.matches) setMobile(false); };
    const onKey = event => { if (event.key === "Escape") setMobile(false); };
    media.addEventListener("change", onResize);
    window.addEventListener("keydown", onKey);
    return () => {
      media.removeEventListener("change", onResize);
      window.removeEventListener("keydown", onKey);
      for (const [node, name, value, priority] of previous) {
        if (value) node.style.setProperty(name, value, priority);
        else node.style.removeProperty(name);
      }
      const behavior = html.style.getPropertyValue("scroll-behavior");
      const priority = html.style.getPropertyPriority("scroll-behavior");
      html.style.setProperty("scroll-behavior", "auto");
      window.scrollTo(x, y);
      if (behavior) html.style.setProperty("scroll-behavior", behavior, priority);
      else html.style.removeProperty("scroll-behavior");
    };
  }, [mobile]);
  const [authLoading, setAuthLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [commandCenterError, setCommandCenterError] = useState("");
  const [selectedDriver, setSelectedDriver] = useState(null);
  const [driverHistory, setDriverHistory] = useState([]);
  const driverHistoryRequestRef = useRef(0);
  const [driverHistoryError, setDriverHistoryError] = useState("");
  const [historyLoading, setHistoryLoading] = useState(false);
  const [metricHistoryRows, setMetricHistoryRows] = useState([]);
  const [historySummary, setHistorySummary] = useState(null);
  const [globalSearch, setGlobalSearch] = useState("");
  const [mxSearchOpen,setMxSearchOpen]=useState(false);

  const [favorites, setFavorites] = useState([]);
  const [siteFilter, setSiteFilter] = useState("all");
  const [siteRegistry, setSiteRegistry] = useState([]);
  const [siteManageOpen, setSiteManageOpen] = useState(false);
  const [siteManageBusy, setSiteManageBusy] = useState("");
  const [siteManageError, setSiteManageError] = useState("");
  const [sitePendingDisable, setSitePendingDisable] = useState("");
  const [siteCreateOpen, setSiteCreateOpen] = useState(false);
  const [siteCreateBusy, setSiteCreateBusy] = useState(false);
  const [siteCreateError, setSiteCreateError] = useState("");
  const [siteDraft, setSiteDraft] = useState({ code: "", displayName: "", region: "", country: "United Kingdom" });
  const [platformAdmin, setPlatformAdmin] = useState(false);
  const [access, setAccess] = useState(null);
  const [commandCenter, setCommandCenter] = useState(null);
  const [permissions, setPermissions] = useState(null);
  const [workspaceOptions, setWorkspaceOptions] = useState([]);
  const [workspaceSwitching, setWorkspaceSwitching] = useState(false);
  const [branding, setBranding] = useState(null);
  const [operationalRefreshKey, setOperationalRefreshKey] = useState(0);
  const [importIntent,setImportIntent]=useState(null);
  const [sidebarCompact,setSidebarCompact]=useState(false);
  const [moreNavOpen,setMoreNavOpen]=useState(false);
  const [profileMenuOpen,setProfileMenuOpen]=useState(false);
  const [headerCalendarOpen,setHeaderCalendarOpen]=useState(false);
  const [now,setNow]=useState(()=>new Date());

  useEffect(() => {
    try { setFavorites(JSON.parse(localStorage.getItem("metrixiq.navFavorites") || "[]")); } catch { setFavorites([]); }
  }, []);

  useEffect(() => {
    // Only the date and ISO week are displayed. Updating once per second
    // used to rerender every mounted module even while the date was unchanged.
    const syncDate = () => setNow(previous => {
      const next = new Date();
      return previous.toDateString() === next.toDateString() ? previous : next;
    });
    const timer = window.setInterval(syncDate, 60000);
    window.addEventListener("focus", syncDate);
    document.addEventListener("visibilitychange", syncDate);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", syncDate);
      document.removeEventListener("visibilitychange", syncDate);
    };
  }, []);


  useEffect(()=>{const onKey=(e)=>{if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==="k"){e.preventDefault();setMxSearchOpen(true);}if(e.key==="Escape")setMxSearchOpen(false);};window.addEventListener("keydown",onKey);return()=>window.removeEventListener("keydown",onKey);},[]);

  function toggleFavorite(id) {
    setFavorites((current) => {
      const next = current.includes(id) ? current.filter((item) => item !== id) : [...current, id];
      localStorage.setItem("metrixiq.navFavorites", JSON.stringify(next));
      return next;
    });
  }

  function navigate(id) {
    if (
      id === "dashboard" ||
      id === "driver-profile" ||
      canAccessNav(id, access, platformAdmin, session?.role, permissions)
    ) {
      if (SITE_SCOPED_VIEWS.has(id) && siteFilter === "all" && sites.length) {
        const remembered = localStorage.getItem("metrixiq.activeSite");
        const nextSite = remembered && sites.includes(remembered) ? remembered : sites[0];
        if (nextSite) setSiteFilter(nextSite);
      }
      if (id !== active) navigationTimingRef.current = { id, started: perfNow() };
      setActive(id);
      const params = new URLSearchParams(window.location.search);
      if (id === "dashboard") params.delete("view"); else params.set("view", id);
      const query = params.toString();
      window.history.pushState({ metrixiqView: id }, "", "/app" + (query ? "?" + query : ""));
      return true;
    }
    return false;
  }

  function applyWorkspaceContext(context, user, permissionState) {
    const {
      resolved,
      profile,
      platformAdmin: adminFlag,
      access: accessState,
      branding: brandingState,
      commandCenter: commandCenterState,
      scorecards,
      metricRows,
    } = context;

    // New workspace = new data scope. Pending results from another scope are discarded.
    workspaceDataScopeRef.current?.controller.abort();
    workspaceDataScopeRef.current = { organizationId: resolved.organization.id, userId: user.id, revision: 0, summaries: new Map(), controller: new AbortController() };
    setPerformanceLoading({ scorecards: true, history: true });
    setPerformanceError("");
    setPlatformAdmin(adminFlag);
    setAccess(accessState);
    setPermissions(permissionState || {});
    setCommandCenter(commandCenterState);
    setWorkspace(resolved);
    setWorkspaceOptions(resolved.workspaces || []);
    setBranding(brandingState || null);
    setSession({
      id: user.id,
      user_id: user.id,
      user: { id: user.id, email: user.email || "" },
      name: profile?.full_name || user.user_metadata?.full_name || user.email?.split("@")[0] || "MetrixIQ User",
      email: profile?.email || user.email || "",
      organisation: resolved.organization.name,
      role: resolved.role,
      avatar_url: user.user_metadata?.avatar_url || "",
    });
    setDbDrivers(scorecards.map(mapScorecardRow));
    setMetricHistoryRows(metricRows);
    setHistorySummary(null);
    setAnalysis(null);
    driverHistoryRequestRef.current += 1;
    setSelectedDriver(null);
    setDriverHistory([]);
    setHistoryLoading(false);
    setDriverHistoryError("");
    setSiteFilter("all");
    setSiteRegistry([]);
  }

  function hydrateWorkspacePerformance(supabase, organizationId) {
    const scope = workspaceDataScopeRef.current;
    if (!scope || scope.organizationId !== organizationId) return;
    const revision = scope.revision;
    const started = perfNow();
    const isCurrent = () => workspaceDataScopeRef.current === scope && scope.revision === revision;
    // Resolve current cards and history independently. Never hold current scores
    // hostage to the full sequence of historical pages.
    fetchWorkspaceScorecards(supabase, organizationId, { signal: scope.controller.signal })
      .then(scorecards => { if (isCurrent()) { setDbDrivers(scorecards.map(mapScorecardRow)); recordAppTiming("scorecards_ready", "app", started); } })
      .catch(() => { if (isCurrent()) setPerformanceError("Current scorecards could not be loaded. Please refresh."); })
      .finally(() => { if (isCurrent()) setPerformanceLoading(value => ({ ...value, scorecards: false })); });
    fetchDashboardHistory(supabase, organizationId, { signal: scope.controller.signal })
      .then(({ metricRows, historySummary }) => { if (isCurrent()) { setMetricHistoryRows(metricRows || []); setHistorySummary(historySummary); recordAppTiming("history_ready", "app", started); } })
      .catch(() => { if (isCurrent()) setPerformanceError("Historical data could not be loaded. Please refresh."); })
      .finally(() => { if (isCurrent()) setPerformanceLoading(value => ({ ...value, history: false })); });
  }

  async function fetchWorkspaceShellForUser(user, preferredOrganizationId = null) {
    const supabase = getSupabaseBrowserClient();
    const context = await loadWorkspaceShellContext(supabase, user, preferredOrganizationId);
    return { context, permissionState: context.permissionState };
  }

  async function switchWorkspace(organizationId) {
    if (!organizationId || organizationId === workspace?.organization?.id || workspaceSwitching) return;
    const started = perfNow();
    setWorkspaceSwitching(true);
    setLoadError("");
    try {
      const supabase = getSupabaseBrowserClient();
      const { data: userData, error: userError } = await supabase.auth.getUser();
      if (userError || !userData.user) throw userError || new Error("Authentication required.");
      const { context, permissionState } = await fetchWorkspaceShellForUser(userData.user, organizationId);
      applyWorkspaceContext(context, userData.user, permissionState);
      recordAppTiming("workspace_switch", "app", started);
      hydrateWorkspacePerformance(supabase, context.resolved.organization.id);
      localStorage.setItem("metrixiq.organizationId", context.resolved.organization.id);
      setActive("dashboard");
      window.history.replaceState({ metrixiqView: "dashboard" }, "", "/app");
    } catch (e) {
      setLoadError(e?.message || "Could not switch workspace.");
    } finally {
      setWorkspaceSwitching(false);
    }
  }

  async function refreshBranding() {
    const organizationId = workspace?.organization?.id;
    if (!organizationId) return;
    const { data, error } = await getSupabaseBrowserClient().rpc("get_organization_branding", {
      p_organization_id: organizationId,
    });
    if (error) throw error;
    setBranding(data || null);
  }

  useEffect(() => {
    let alive = true;
    const supabase = getSupabaseBrowserClient();
    async function initialise() {
      const started = perfNow();
      try {
        const requestedView = new URLSearchParams(window.location.search).get("view");
        if (requestedView) setActive(requestedView);

        // The browser already owns the authenticated Supabase session after login.
        // Reading it locally avoids an extra network round-trip before first paint.
        let user = null;
        const { data: sessionData } = await supabase.auth.getSession();
        user = sessionData?.session?.user || null;

        // Fallback to a server-verified user only when no persisted session is available.
        if (!user) {
          const { data: userData, error: userError } = await supabase.auth.getUser();
          if (userError || !userData.user) {
            router.replace("/login");
            return;
          }
          user = userData.user;
        }

        const preferredOrganizationId = localStorage.getItem("metrixiq.organizationId");
        const { context, permissionState } = await fetchWorkspaceShellForUser(user, preferredOrganizationId);
        if (!alive) return;

        // Continue the public homepage intent after authentication without sending
        // the customer through a separate onboarding page.
        let onboardingIntent = null;
        try {
          onboardingIntent = JSON.parse(localStorage.getItem("metrixiq.onboardingIntent") || "null");
        } catch {
          onboardingIntent = null;
        }

        if (!context.platformAdmin && !context.access?.suspended && !context.access?.onboarding_completed && onboardingIntent?.mode !== "plan" && (["owner","admin"].includes(context.resolved.role) || context.resolved.organization.created_by === user.id)) {
          localStorage.removeItem("metrixiq.onboardingIntent");
          try {
            const trialAccess = await activateWorkspaceMode(
              supabase,
              context.resolved.organization.id,
              "trial"
            );
            context.access = trialAccess;
          } catch {
            // Fall back to the normal onboarding screen if automatic trial activation fails.
          }
        }

        if (
          !context.platformAdmin &&
          onboardingIntent?.mode === "plan" &&
          ["pro", "business", "full"].includes(String(onboardingIntent.plan || ""))
        ) {
          localStorage.removeItem("metrixiq.onboardingIntent");
          try {
            const checkoutUrl = await createBillingCheckout(supabase, {
              organizationId: context.resolved.organization.id,
              plan: onboardingIntent.plan,
              interval: onboardingIntent.interval === "year" ? "year" : "month",
            });
            window.location.assign(checkoutUrl);
            return;
          } catch {
            // If Stripe cannot open, continue into MetrixIQ where Plans & Billing remains available.
            setActive("billing");
          }
        }

        // Render the authenticated shell as soon as membership/access is known.
        // Driver metrics and scorecards hydrate immediately afterwards in the background.
        applyWorkspaceContext(context, user, permissionState);
        localStorage.setItem("metrixiq.organizationId", context.resolved.organization.id);
        setAuthLoading(false);
        recordAppTiming("workspace_open", "app", started);
        try {
          const saved = Number(sessionStorage.getItem("metrixiq.signinDuration"));
          sessionStorage.removeItem("metrixiq.signinDuration");
          if (saved > 0 && saved < 300000) recordAppTiming("password_signin", "app", perfNow() - saved);
        } catch {}

        hydrateWorkspacePerformance(supabase, context.resolved.organization.id);
      } catch (e) {
        if (alive) setLoadError(e?.message || "Could not load the workspace.");
      } finally {
        if (alive) setAuthLoading(false);
      }
    }
    initialise();
    const { data: authListener } = supabase.auth.onAuthStateChange((event) => { if (event === "SIGNED_OUT") { clearAppTimings(); navigationTimingRef.current = null; workspaceDataScopeRef.current?.controller.abort(); workspaceDataScopeRef.current = null; router.replace("/login"); } });
    return () => { alive = false; workspaceDataScopeRef.current?.controller.abort(); workspaceDataScopeRef.current = null; authListener.subscription.unsubscribe(); };
  }, [router]);


  // One small best-effort batch per 30 seconds, with no requests for empty queues.
  useEffect(() => {
    if (authLoading || !session?.id) return;
    const supabase = getSupabaseBrowserClient();
    const flush = () => { if (document.visibilityState === "visible") void flushAppTimings(supabase); };
    const timer = window.setInterval(flush, 30000);
    return () => window.clearInterval(timer);
  }, [authLoading, session?.id]);

  // Presence is a session-scoped heartbeat. Hidden tabs are never counted as online.
  useEffect(() => {
    const userId = session?.user?.id || session?.id;
    if (authLoading || !userId || !workspace?.organization?.id) return;
    const supabase = getSupabaseBrowserClient();
    let alive = true;
    async function pulse() {
      if (!alive || document.visibilityState !== "visible") return;
      try { await touchPlatformPresence(supabase, workspace.organization.id); } catch {}
    }
    pulse();
    const timer = setInterval(pulse, 45000);
    document.addEventListener("visibilitychange", pulse);
    return () => { alive = false; clearInterval(timer); document.removeEventListener("visibilitychange", pulse); };
  }, [authLoading, session?.id, session?.user?.id, workspace?.organization?.id]);

  useEffect(() => {
    const organizationId = workspace?.organization?.id;
    if (!organizationId || !(platformAdmin || permissions?.manage_automations)) return;
    const supabase = getSupabaseBrowserClient();
    Promise.allSettled([
      runAutomationEngine(supabase, organizationId, false, "workspace_open"),
      refreshSlaEscalations(supabase, organizationId),
    ]);
  }, [workspace?.organization?.id, platformAdmin, permissions?.manage_automations]);

  useEffect(() => {
    function syncViewFromHistory() {
      const params = new URLSearchParams(window.location.search);
      const requested = params.get("view") || "dashboard";
      if (requested === "dashboard" || requested === "driver-profile" || canAccessNav(requested, access, platformAdmin, session?.role, permissions)) {
        setActive(requested === "driver-profile" && !selectedDriver ? "dashboard" : requested);
      } else {
        setActive("dashboard");
      }
    }
    window.addEventListener("popstate", syncViewFromHistory);
    return () => window.removeEventListener("popstate", syncViewFromHistory);
  }, [access, platformAdmin, session?.role, permissions, selectedDriver]);


  useEffect(() => {
    const organizationId = workspace?.organization?.id;
    if (!organizationId) return;
    let cancelled = false;
    fetchOrganizationHierarchy(getSupabaseBrowserClient(), organizationId)
      .then((rows) => { if (!cancelled) setSiteRegistry(rows || []); })
      .catch(() => { if (!cancelled) setSiteRegistry([]); });
    return () => { cancelled = true; };
  }, [workspace?.organization?.id]);


  const legacySites = dbDrivers
    .map((d) => validSiteCode(d.site))
    .filter(Boolean);
  const registeredSites = siteRegistry
    .flatMap((row) => [row.site, row.site_code, row.code, row.station_code])
    .map(validSiteCode)
    .filter(Boolean);
  const evidenceSites = historySummary?.evidenceSites || metricHistoryRows
    .flatMap((row) => [
      row?.site,
      row?.drivers?.site,
      row?.raw_data?.activity_site,
      row?.raw_data?.mentor?.station,
    ])
    .map(validSiteCode)
    .filter(Boolean);
  // Site scope is a membership restriction, not just a default selection.
  // Empty scope means all sites (existing owner/admin behaviour).
  const allowedSiteScope = (workspace?.siteScope || []).map(validSiteCode).filter(Boolean);
  const isSiteManager = !allowedSiteScope.length && (
    platformAdmin || ["owner", "admin", "manager"].includes(String(session?.role || "").toLowerCase())
  );
  const managedSites = [...new Set([...legacySites, ...registeredSites, ...evidenceSites])]
    .filter(site => !allowedSiteScope.length || allowedSiteScope.includes(site))
    .sort();
  // Explicitly inactive profiles must win over historical drivers/import evidence.
  const inactiveSiteCodes = new Set(siteRegistry
    .filter(row => row.active === false)
    .map(row => validSiteCode(row.site))
    .filter(Boolean));
  const sites = managedSites.filter(site => !inactiveSiteCodes.has(site));
  const stationTools = hasStationTools({ platformAdmin, organizationName: workspace?.organization?.name, sites: managedSites });
  // Plan/role checks plus hiding pages built only for specific stations.
  const canAccessNav = (id, ...rest) => canShowStationView(id, stationTools) && canAccessPlanNav(id, ...rest);
  useEffect(() => {
    if (siteFilter !== "all" && !sites.includes(siteFilter)) setSiteFilter(sites[0] || "all");
  }, [siteFilter, sites.join("|"), workspace?.organization?.id]);

  useEffect(() => {
    if (!SITE_SCOPED_VIEWS.has(active) || siteFilter !== "all" || !sites.length) return;
    const remembered = localStorage.getItem("metrixiq.activeSite");
    const nextSite = remembered && sites.includes(remembered) ? remembered : sites[0];
    if (nextSite) setSiteFilter(nextSite);
  }, [active, siteFilter, sites.join("|")]);

  useEffect(() => {
    if (siteFilter !== "all") localStorage.setItem("metrixiq.activeSite", siteFilter);
  }, [siteFilter]);

  useEffect(() => {
    if (active !== "imports" && importIntent) setImportIntent(null);
  }, [active, importIntent]);

  async function createSiteFromDashboard() {
    const organizationId = workspace?.organization?.id;
    const code = String(siteDraft.code || "").trim().toUpperCase();
    if (!organizationId) return;
    if (!/^[A-Z]{2,5}\d{1,3}$/.test(code)) {
      setSiteCreateError("Use a valid station code such as DLS2, DXM3 or DDN1.");
      return;
    }
    if (!isSiteManager) { setSiteCreateError("Only workspace administrators can manage sites."); return; }
    if (managedSites.includes(code)) {
      setSiteCreateError(code + " already exists in this workspace.");
      return;
    }
    setSiteCreateBusy(true);
    setSiteCreateError("");
    try {
      await upsertOrganizationSiteProfile(getSupabaseBrowserClient(), {
        organizationId,
        site: code,
        displayName: siteDraft.displayName || code + " operations",
        region: siteDraft.region || null,
        country: siteDraft.country || "United Kingdom",
        active: true,
      });
      const rows = await fetchOrganizationHierarchy(getSupabaseBrowserClient(), organizationId);
      setSiteRegistry(rows || []);
      setSiteFilter(code);
      setSiteDraft({ code: "", displayName: "", region: "", country: "United Kingdom" });
      setSiteCreateOpen(false);
    } catch (error) {
      setSiteCreateError(error?.message || "Could not create site.");
    } finally {
      setSiteCreateBusy(false);
    }
  }
  async function updateSiteAvailability(code, active) {
    const organizationId = workspace?.organization?.id;
    if (!organizationId || !isSiteManager || siteManageBusy) return;
    const existing = siteRegistry.find(row => validSiteCode(row.site) === code);
    setSiteManageBusy(code);
    setSiteManageError("");
    try {
      const supabase = getSupabaseBrowserClient();
      await upsertOrganizationSiteProfile(supabase, {
        organizationId,
        site: code,
        displayName: existing?.display_name || code,
        region: existing?.region || null,
        country: existing?.country || "United Kingdom",
        active,
      });
      const rows = await fetchOrganizationHierarchy(supabase, organizationId);
      setSiteRegistry(rows || []);
      setSitePendingDisable("");
      if (!active && siteFilter === code) {
        localStorage.removeItem("metrixiq.activeSite");
        setSiteFilter("all");
      }
    } catch (error) {
      setSiteManageError(error?.message || "Could not change site status.");
    } finally {
      setSiteManageBusy("");
    }
  }

  useEffect(() => {
    const organizationId = workspace?.organization?.id;
    if (!organizationId) return;
    const scope = workspaceDataScopeRef.current;
    if (!scope || scope.organizationId !== organizationId) return;
    const key = siteFilter || "all";
    const revision = scope.revision;
    let cancelled = false;
    const isCurrent = () => !cancelled && workspaceDataScopeRef.current === scope && scope.revision === revision;
    setCommandCenterError("");
    const cached = scope.summaries.get(key);
    if (cached && Date.now() - cached.timestamp < 20000) {
      setCommandCenter(cached.value);
      return;
    }
    setCommandCenter(null);
    fetchCommandCenterSummary(getSupabaseBrowserClient(), organizationId, siteFilter)
      .then(summary => {
        if (workspaceDataScopeRef.current === scope && scope.revision === revision) {
          scope.summaries.set(key, { value: summary, timestamp: Date.now() });
        }
        if (isCurrent()) { setCommandCenter(summary); setCommandCenterError(""); }
      })
      .catch(() => { if (isCurrent()) setCommandCenterError("Live operational summary could not be refreshed. Some dashboard values may be stale."); });
    return () => { cancelled = true; };
  }, [workspace?.organization?.id, session?.id, siteFilter, operationalRefreshKey]);

  const normalizedSiteFilter = validSiteCode(siteFilter);
  const drivers = useMemo(() => siteFilter === "all"
    ? dbDrivers
    : dbDrivers.filter((d) => validSiteCode(d.site) === normalizedSiteFilter),
    [dbDrivers, siteFilter, normalizedSiteFilter]
  );
  const visibleMetricHistoryRows = useMemo(
    () => siteFilter === "all"
      ? metricHistoryRows
      : metricHistoryRows.filter((row) => {
          const resolvedSite = [
            row?.site,
            row?.drivers?.site,
            row?.raw_data?.activity_site,
            row?.raw_data?.mentor?.station,
          ].map(validSiteCode).find(Boolean);
          return resolvedSite === normalizedSiteFilter;
        }),
    [metricHistoryRows, siteFilter, normalizedSiteFilter]
  );
  const visibleFleetHistory = useMemo(
    () => historySummary ? (historySummary.historyBySite[siteFilter === "all" ? "all" : normalizedSiteFilter] || []) : aggregateFleetHistory(visibleMetricHistoryRows),
    [historySummary, siteFilter, normalizedSiteFilter, visibleMetricHistoryRows]
  );
  const liveKpis = dbDrivers.length ? {
    dcr: avg(drivers, "dcr"), pod: avg(drivers, "pod"), iadc: avg(drivers, "iadc"), cc: avg(drivers, "cc"),
    fico: avg(drivers, "mentor_score") ?? avg(drivers, "ementor") ?? avg(drivers, "fico"), ementor: avg(drivers, "mentor_score") ?? avg(drivers, "ementor") ?? avg(drivers, "fico"), mentor: avg(drivers, "mentor_score") ?? avg(drivers, "ementor") ?? avg(drivers, "fico"), psb: avg(drivers, "psb"), reattempts: avg(drivers, "reattempts"),
    concessions: avg(drivers, "concessions"), lor: avg(drivers, "lor"), data_confidence: avg(drivers, "dataConfidence"),
  } : {};
  const kpis = { ...liveKpis };

  async function imported(result, files, activitySite = null) {
    const organizationId = workspace?.organization?.id;
    if (!organizationId) throw new Error("Workspace is not ready yet.");

    const importScope = workspaceDataScopeRef.current;
    const started = perfNow();
    const { persistWorkspaceImport } = await import("../lib/data/importWorkflow");
    const { saved, scorecards, metricRows, historySummary: nextHistorySummary, commandCenter: nextCommandCenter } = await persistWorkspaceImport({
      supabase: getSupabaseBrowserClient(),
      organizationId,
      analysis: result,
      files,
      site: activitySite,
    });

    if (workspaceDataScopeRef.current === importScope && importScope?.organizationId === organizationId) {
      // A completed import invalidates older requests and all summaries in this scope.
      importScope.revision += 1;
      importScope.controller.abort();
      importScope.summaries.clear();
      setAnalysis(result);
      setDbDrivers(scorecards.map(mapScorecardRow));
      setMetricHistoryRows(metricRows);
      setHistorySummary(nextHistorySummary || null);
      setCommandCenter(nextCommandCenter);
      setPerformanceLoading({ scorecards: false, history: false });
      setPerformanceError("");
      setOperationalRefreshKey((value) => value + 1);
    }

    if (platformAdmin || permissions?.manage_automations) {
      await Promise.allSettled([
        runAutomationEngine(getSupabaseBrowserClient(), organizationId, false, "import_completed"),
        refreshSlaEscalations(getSupabaseBrowserClient(), organizationId),
        autoReassessAiInterventions(getSupabaseBrowserClient(), organizationId),
      ]);
    }

    if (workspaceDataScopeRef.current === importScope) recordAppTiming("import_save", "imports", started);
    return saved;
  }
  const hasDemoData = useMemo(() => dbDrivers.some((driver) => isDemoTrid(driver?.id)), [dbDrivers]);
  const canManageDemoData = platformAdmin || ["owner", "admin"].includes(String(session?.role || "").toLowerCase()) || (Boolean(session?.id) && workspace?.organization?.created_by === session.id);
  async function loadDemoData() {
    const [{ analyseFiles }, { buildDemoImport }] = await Promise.all([import("../lib/analyzer"), import("../lib/demo/demoData")]);
    const { analysis, files } = await buildDemoImport({ analyseFiles });
    await imported(analysis, files);
  }
  async function removeDemoData() {
    const { requestDemoRemoval } = await import("../lib/demo/demoClient");
    await requestDemoRemoval({ supabase: getSupabaseBrowserClient(), organizationId: workspace?.organization?.id });
    window.location.reload();
  }
  async function logout() { try { await getSupabaseBrowserClient().auth.signOut(); } finally { localStorage.removeItem("metrixiq.analysis"); router.replace("/login"); } }
  async function openDriver(driver) {
    const request = ++driverHistoryRequestRef.current;
    const scope = workspaceDataScopeRef.current;
    const isCurrent = () => driverHistoryRequestRef.current === request && workspaceDataScopeRef.current === scope;
    setPreviousActive(active === "driver-profile" ? "drivers" : active);
    setSelectedDriver(driver);
    setDriverHistory([]);
    setHistoryLoading(false);
    setDriverHistoryError("");
    navigate("driver-profile");
    if (!driver.dbId || !scope?.organizationId) return;
    setHistoryLoading(true);
    try {
      const history = await fetchDriverHistory(
        getSupabaseBrowserClient(),
        scope.organizationId,
        driver.dbId
      );
      if (isCurrent()) setDriverHistory(history);
    } catch {
      if (isCurrent()) setDriverHistoryError("Driver history could not be loaded. Reopen the profile to retry.");
    } finally {
      if (isCurrent()) setHistoryLoading(false);
    }
  }
  function backFromDriver() {
    driverHistoryRequestRef.current += 1;
    setSelectedDriver(null);
    setDriverHistory([]);
    setHistoryLoading(false);
    setDriverHistoryError("");
    if (!navigate(previousActive || "drivers")) navigate("dashboard");
  }

  const routedActive =
    active === "driver-profile" ||
    active === "dashboard" ||
    canAccessNav(active, access, platformAdmin, session?.role, permissions)
      ? active
      : "dashboard";

  // The first painted navigation shell is deliberately not labelled data-ready.
  useEffect(() => {
    const pending = navigationTimingRef.current;
    if (!pending || pending.id !== routedActive || authLoading) return;
    let frame2;
    const frame1 = requestAnimationFrame(() => {
      frame2 = requestAnimationFrame(() => {
        if (navigationTimingRef.current !== pending) return;
        navigationTimingRef.current = null;
        recordAppTiming("navigation_shell", routedActive, pending.started);
      });
    });
    return () => { cancelAnimationFrame(frame1); if (frame2 != null) cancelAnimationFrame(frame2); };
  }, [routedActive, authLoading]);

  let view;
  switch (routedActive) {
    case "dashboard": view = <HomeView organizationId={workspace?.organization?.id} session={session} drivers={drivers} kpis={kpis} history={visibleFleetHistory} metricRows={visibleMetricHistoryRows} refreshKey={operationalRefreshKey} siteFilter={siteFilter} sites={sites} commandCenter={commandCenter} dataWarning={performanceError || commandCenterError} onNavigate={navigate} canOpen={id=>canAccessNav(id,access,platformAdmin,session?.role,permissions)} onLoadDemo={canManageDemoData&&!dbDrivers.length&&!performanceLoading.scorecards?loadDemoData:null} />; break;
    case "manager-chat": view = <ManagerChat organizationId={workspace?.organization?.id} sites={sites} siteFilter={siteFilter} session={session} />; break;
    case "command-center": view = <><>{commandCenterError&&<div className="mgrv2-notice error">{commandCenterError}</div>}</><DashboardView organizationId={workspace?.organization?.id} commandCenter={commandCenter} drivers={drivers} kpis={kpis} history={visibleFleetHistory} siteFilter={siteFilter} onImport={() => navigate("imports")} onOpenDriver={openDriver} onDrivers={() => navigate("drivers")} onPerformance={() => navigate("performance")} onCoaching={() => navigate("coaching")} onConcessions={() => navigate("concessions")} onDataQuality={() => navigate("data-quality")} onNavigate={navigate} /></>; break;
    case "portfolio": view = <PortfolioDashboard organizationId={workspace?.organization?.id} workspaceOptions={workspaceOptions} canManage={platformAdmin || permissions?.manage_portfolio} onSwitchWorkspace={switchWorkspace} onOpenEnterpriseSettings={() => navigate("enterprise-settings")} />; break;
    case "enterprise-settings": view = <EnterpriseSettings organization={workspace?.organization} sites={sites} canManageHierarchy={platformAdmin || permissions?.view_enterprise_settings} canManagePolicy={platformAdmin || permissions?.manage_kpi_policy} canManageBranding={platformAdmin || permissions?.manage_branding} onBrandingChanged={refreshBranding} />; break;
    case "mobile-manager": view = <MobileManagerMode organizationId={workspace?.organization?.id} siteFilter={siteFilter} drivers={drivers} canManage={platformAdmin || permissions?.manage_coaching || permissions?.manage_incidents} onOpenDriver={openDriver} onNavigate={navigate} />; break;
    case "daily-dispatch": view = siteFilter==="all"
      ? <div className="panel dispatch-site-gate">
          <span className="page-kicker">DAILY DISPATCH · ACTIVITY SITE REQUIRED</span>
          <h1>Select the site for this Wave Plan</h1>
          <p>Daily Dispatch will not guess an Activity Site. Choose the station where today's routes are operating before uploading route, wave or ATLAS data.</p>
          <div className="dispatch-site-options">
            {sites.map((site)=><button key={site} className="btn ghost" onClick={()=>setSiteFilter(site)}>{site}</button>)}
          </div>
        </div>
      : <WavePlanView site={siteFilter} drivers={dbDrivers} />; break;
    case "site-operations": view = <SiteOperationsCenter organizationId={workspace?.organization?.id} sites={sites} siteFilter={siteFilter} onOpenDriver={openDriver} onOpenEvidence={() => navigate("evidence")} onOpenCoaching={() => navigate("coaching")} onOpenImports={() => navigate("imports")} onOpenDataQuality={() => navigate("data-quality")} onOpenScorecards={() => navigate("site-scorecards")} drivers={dbDrivers} />; break;
    case "site-scorecards": view = <SiteScorecardsView organizationId={workspace?.organization?.id} onOpenDriver={openDriver} onImport={() => navigate("imports")} siteFilter={siteFilter} sites={sites} siteScope={allowedSiteScope} inactiveSites={[...inactiveSiteCodes]} />; break;
    case "driver-scorecards": view = <DriverScorecardsView organizationId={workspace?.organization?.id} onOpenDriver={openDriver} onImport={() => navigate("imports")} siteFilter={siteFilter} />; break;
    case "driver-master": view = <DriverMasterView organizationId={workspace?.organization?.id} sites={sites} legacyDrivers={dbDrivers} canManage={platformAdmin || ["owner","admin","manager"].includes(String(session?.role || "").toLowerCase())} onOpenDriver={openDriver} />; break;
    case "drivers": view = <DriverDirectoryView drivers={drivers} onOpen={openDriver} query="" />; break;
    case "performance": view = <DriverFeedbackView organizationId={workspace?.organization?.id} siteFilter={siteFilter} allowedSites={allowedSiteScope} refreshKey={operationalRefreshKey} />; break;
    case "driver-links": view = <DriverLinkCenter organizationId={workspace?.organization?.id} siteFilter={siteFilter} allowedSites={allowedSiteScope} refreshKey={operationalRefreshKey} />; break;
    case "iadc": view = <IadcView organizationId={workspace?.organization?.id} onOpenDriver={openDriver} onImport={() => navigate("imports")} onImported={imported} siteFilter={siteFilter} metric="iadc" initialComplianceTab="iadc" refreshKey={operationalRefreshKey} />; break;
    case "dcr-yesterday": view = siteFilter !== "all" ? <Dls4PodYesterday organizationId={workspace?.organization?.id} site={siteFilter} metric="dcr" /> : <div className="panel">Select a site to view DCR Yesterday.</div>; break;
    case "dls4-pod-yesterday": view = siteFilter !== "all" ? <Dls4PodYesterday organizationId={workspace?.organization?.id} site={siteFilter} /> : <div className="panel">Select a site to view POD Yesterday.</div>; break;
    case "pod": view = <PodQualityView organizationId={workspace?.organization?.id} onOpenDriver={openDriver} onImported={imported} siteFilter={siteFilter} refreshKey={operationalRefreshKey} />; break;
    case "dcr": view = <IadcView organizationId={workspace?.organization?.id} onOpenDriver={openDriver} onImport={() => navigate("imports")} siteFilter={siteFilter} metric="dcr" refreshKey={operationalRefreshKey} />; break;
    case "cc": view = <CustomerComplianceView organizationId={workspace?.organization?.id} onOpenDriver={openDriver} onImported={imported} siteFilter={siteFilter} refreshKey={operationalRefreshKey} />; break;
    case "concession-heatmap":
    case "cdf": view = <CdfView key={workspace?.organization?.id+":"+active} initialTab={active==="concession-heatmap"?"heatmap":"feedback"} organizationId={workspace?.organization?.id} onImport={() => navigate("imports")} siteFilter={siteFilter} sites={sites} onSiteFilterChange={setSiteFilter} allowedSites={allowedSiteScope} canReviewConcessions={Boolean(platformAdmin || permissions?.manage_incidents)} />; break;
    case "mentor": view = <MentorView organizationId={workspace?.organization?.id} onOpenDriver={openDriver} onImport={(intent) => { setImportIntent(intent || null); navigate("imports"); }} onSiteFilterChange={setSiteFilter} siteFilter={siteFilter} refreshKey={operationalRefreshKey} />; break;
    case "daily-concessions": view = <DailyConcessionsView key={workspace?.organization?.id+":"+siteFilter} organizationId={workspace?.organization?.id} site={siteFilter} />; break;
    case "concessions": view = <ConcessionsView organizationId={workspace?.organization?.id} onOpenDriver={openDriver} siteFilter={siteFilter} onSiteFilterChange={setSiteFilter} refreshKey={operationalRefreshKey} drivers={drivers} />; break;
    case "check-lor": view = <CheckLorView organizationId={workspace?.organization?.id} siteFilter={siteFilter} drivers={drivers} canManage={platformAdmin || ["owner", "admin", "manager"].includes(String(session?.role || "").toLowerCase())} />; break;
    case "ndnr": view = <NdnrView organizationId={workspace?.organization?.id} siteFilter={siteFilter} drivers={drivers} />; break;
    case "check-mentor": view = <CheckMentorView siteFilter={siteFilter} organizationId={workspace?.organization?.id} />; break;
    case "evidence": view = <EvidenceIncidentCenter organizationId={workspace?.organization?.id} siteFilter={siteFilter} drivers={drivers} initialDriverId={selectedDriver?.dbId || ""} canManage={platformAdmin || permissions?.manage_incidents} onOpenDriver={openDriver} onOpenCoaching={() => navigate("coaching")} />; break;
    case "manager-control": view = <ActionCenterV2 organizationId={workspace?.organization?.id} siteFilter={siteFilter} canManage={platformAdmin || permissions?.manage_workflows} canApprove={platformAdmin || permissions?.approve_workflows} onOpenDriver={openDriver} onNavigate={navigate} />; break;
    case "automation": view = <AutomationCenter organizationId={workspace?.organization?.id} sites={sites} drivers={drivers} canManage={platformAdmin || permissions?.manage_automations} canApprove={platformAdmin || permissions?.approve_workflows} onOpenDriver={openDriver} onNavigate={navigate} />; break;
    case "coaching": view = <CoachingV3 organizationId={workspace?.organization?.id} siteFilter={siteFilter} drivers={drivers} onOpenDriver={openDriver} canManage={platformAdmin || permissions?.manage_coaching} />; break;
    case "notifications": view = <NotificationsPageV2 organizationId={workspace?.organization?.id} siteFilter={siteFilter} canManage={platformAdmin || permissions?.manage_coaching} onOpenDriver={openDriver} onOpenCoaching={() => navigate("coaching")} onOpenImports={() => navigate("imports")} onOpenDataQuality={() => navigate("data-quality")} onNavigate={navigate} />; break;
    case "ai-lab": view = platformAdmin ? <><WeeklyCoach organizationId={workspace?.organization?.id} siteFilter={siteFilter} /><AiLabView /></> : <div className="panel" style={{ padding: 24 }}>AI Lab is restricted to Super Admin.</div>; break;
    case "intelligence": view = <ExecutiveAnalystV2 key={workspace?.organization?.id||"no-workspace"} organizationId={workspace?.organization?.id} siteFilter={siteFilter} onOpenDriver={openDriver} onNavigate={navigate} allowExternalAi={platformAdmin} />; break;
    case "simulator": view = <WhatIfSimulator organizationId={workspace?.organization?.id} siteFilter={siteFilter} initialDriverId={selectedDriver?.dbId || ""} onOpenDriver={openDriver} />; break;
    case "imports": view = <ImportCenterV2 key={workspace?.organization?.id} canReviewConcessions={Boolean(platformAdmin || permissions?.manage_incidents)} organizationId={workspace?.organization?.id} sites={sites} allowedSiteScope={allowedSiteScope} siteFilter={siteFilter} onImported={imported} analysis={analysis} canManage={platformAdmin || permissions?.manage_imports} initialMentorMode={importIntent?.mentorMode} initialMentorDate={importIntent?.mentorDate} initialMentorWeek={importIntent?.mentorWeek} scorecardOnly={!platformAdmin && String(access?.effective_plan || "free").toLowerCase() === "free"} onUpgrade={canAccessNav("billing", access, platformAdmin, session?.role, permissions) ? () => navigate("billing") : null} />; break;
    case "data-quality": view = <DataQualityV2 organizationId={workspace?.organization?.id} onImport={() => navigate("imports")} canResolve={platformAdmin || permissions?.resolve_data_quality} />; break;
    case "management-views": view = <SavedViewsBulkActions organizationId={workspace?.organization?.id} siteFilter={siteFilter} canBulk={platformAdmin || permissions?.bulk_actions} />; break;
    case "audit": view = <AuditCenter organizationId={workspace?.organization?.id} canReset={platformAdmin || permissions?.reset_overrides} />; break;
    case "integrations": view = <IntegrationHub organizationId={workspace?.organization?.id} canManage={platformAdmin || permissions?.manage_integrations} onNavigate={navigate} />; break;
    case "reliability": view = <ReliabilityCenter organizationId={workspace?.organization?.id} canRun={platformAdmin || permissions?.run_reliability_checks} onNavigate={navigate} />; break;
    case "developer-platform": view = <IntegrationDeliveryCenter organizationId={workspace?.organization?.id} canManageApi={platformAdmin || permissions?.manage_api_keys} canManageWebhooks={platformAdmin || permissions?.manage_webhooks} canManageDelivery={platformAdmin || permissions?.manage_delivery} />; break;
    case "reports": view = <ReportBuilderV2 organizationId={workspace?.organization?.id} siteFilter={siteFilter} />; break;
    case "finance": view = workspace?.organization?.id && canAccessNav("finance",access,platformAdmin,session?.role,permissions) ? <RouteProfitability key={JSON.stringify([workspace.organization.id,session?.user?.id||session?.id,siteFilter,sites])} scope={siteFilter==="all"?"All Sites":siteFilter} organizationId={workspace.organization.id} sites={sites} siteFilter={siteFilter} drivers={drivers} dedicated/> : <div className="panel" role="status">Finance is unavailable for this workspace.</div>; break;
    case "billing": view = <BillingProView access={access} organizationId={workspace?.organization?.id} platformAdmin={platformAdmin} onAccessChanged={setAccess} />; break;
    case "team": view = <TeamAccessHub organizationId={workspace?.organization?.id} workspaceRole={session?.role} platformAdmin={platformAdmin} effectivePlan={access?.effective_plan} />; break;
    case "settings": view = <AccountSettingsView platformAdmin={platformAdmin} gettingStarted={{organizationId:workspace?.organization?.id,hasReports:metricHistoryRows.length>0||Boolean(historySummary?.historyBySite?.all?.length),driverCount:dbDrivers.length,sites,refreshKey:operationalRefreshKey,canOpen:id=>canAccessNav(id,access,platformAdmin,session?.role,permissions),onNavigate:navigate}} />; break;
    case "admin": view = platformAdmin ? <PlatformAdminView /> : <AccountSettingsView platformAdmin={false} />; break;
    case "driver-profile": view = selectedDriver ? <>{driverHistoryError && <div role="alert" className="mgrv2-notice error">{driverHistoryError}</div>}<Driver360V2 organizationId={workspace?.organization?.id} driver={selectedDriver} history={driverHistory} historyLoading={historyLoading} canManage={platformAdmin || permissions?.manage_incidents || permissions?.manage_coaching} onBack={backFromDriver} onOpenCoaching={() => navigate("coaching")} onOpenSimulator={() => navigate("simulator")} onOpenEvidence={() => navigate("evidence")} /></> : <DriverDirectoryView drivers={drivers} onOpen={openDriver} query="" />; break;
    default: view = <DashboardView organizationId={workspace?.organization?.id} commandCenter={commandCenter} drivers={drivers} kpis={kpis} history={visibleFleetHistory} siteFilter={siteFilter} onImport={() => navigate("imports")} onOpenDriver={openDriver} onDrivers={() => navigate("drivers")} onPerformance={() => navigate("performance")} onCoaching={() => navigate("coaching")} onConcessions={() => navigate("concessions")} onDataQuality={() => navigate("data-quality")} onNavigate={navigate} />;
  }

  if (authLoading) return <main className="app-loading app-loading-workspace app-loading-fast"><Brand /><div className="workspace-loading-line"><span /></div><p>Opening your workspace…</p></main>;
  if (loadError) return <main className="app-loading"><h1>Workspace unavailable</h1><p>{loadError}</p><button className="btn primary" onClick={() => window.location.reload()}>Try again</button><button className="btn ghost" onClick={logout}>Sign out</button></main>;
  if (!session) return null;
  if (!platformAdmin && access?.suspended) return <SuspendedWorkspaceView access={access} onLogout={logout} />;
  if (!platformAdmin && access && !access.onboarding_completed) return <PlanOnboardingView organizationId={workspace?.organization?.id} organizationName={workspace?.organization?.name} onComplete={setAccess} onLogout={logout} />;

  const commandItems = nav.filter(([id, label]) =>
    canAccessNav(id, access, platformAdmin, session?.role, permissions) &&
    (!globalSearch.trim() || label.toLowerCase().includes(globalSearch.trim().toLowerCase()) || id.includes(globalSearch.trim().toLowerCase()))
  );
  const navVisible = ([id]) => (!["dls4-pod-yesterday","dcr-yesterday"].includes(id) || siteFilter !== "all") && canAccessNav(id === "dls4-pod-yesterday" ? "pod" : id === "dcr-yesterday" ? "dcr" : id,access,platformAdmin,session?.role,permissions);
  const sidebar = sidebarPresentation(NAV_GROUPS.map(group => ({ label: group.label, items: group.items.filter(navVisible) })), moreNavOpen, active);
  const mainNavIds = new Set(sidebar.main.map(([id]) => id));
  const favoriteItems = nav.filter(([id]) => !mainNavIds.has(id) && favorites.includes(id) && canAccessNav(id, access, platformAdmin, session?.role, permissions));
  const headerDate = now.toLocaleDateString("en-GB", { weekday: "short", day: "2-digit", month: "short" });
  const headerWeekDate = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
  headerWeekDate.setUTCDate(headerWeekDate.getUTCDate() + 4 - (headerWeekDate.getUTCDay() || 7));
  const headerYearStart = new Date(Date.UTC(headerWeekDate.getUTCFullYear(), 0, 1));
  const headerWeek = Math.ceil((((headerWeekDate - headerYearStart) / 86400000) + 1) / 7);

  return <div className="app-shell mx2-shell" style={{"--miq-accent":branding?.accent_color||"#66E3CE","--miq-secondary":branding?.secondary_color||"#9B90FF"}}><PageNotices /><aside className={(mobile ? "sidebar open" : "sidebar")+(sidebarCompact?" compact":"")}><div className="sidebar-brand"><Brand inverse branding={branding} /><button className="sidebar-collapse" aria-label={sidebarCompact?"Expand navigation":"Collapse navigation"} onClick={()=>setSidebarCompact(v=>!v)}>{sidebarCompact?"»":"«"}</button><button className="mobile-close" aria-label="Close navigation" onClick={() => setMobile(false)}>×</button></div><nav className="app-nav">{favoriteItems.length>0&&<><small className="nav-section">FAVORITES</small>{favoriteItems.map(([id,label])=><div key={"fav-"+id}><button onClick={()=>{navigate(id);setSelectedDriver(null);setMobile(false);}} className={active===id?"active":""}><span aria-hidden="true">{icon[id]}</span><i>{label}</i><em>★</em></button></div>)}</>}{(()=>{const navButton=([id,label])=><div key={id}><button onClick={()=>{navigate(id);setSelectedDriver(null);setMobile(false);}} className={active===id?"active":""}><span aria-hidden="true">{icon[id]}</span><i>{label}</i>{id==="mobile-manager"&&<em>MOBILE</em>}</button></div>;return <>{sidebar.main.length>0&&<section className="nav-group nav-main"><small className="nav-section">MAIN</small>{sidebar.main.map(navButton)}</section>}{sidebar.moreCount>0&&<section className="nav-group nav-more"><div className="nav-quick-more"><button type="button" aria-expanded={moreNavOpen} aria-label={moreNavOpen?"Hide more pages":"Show more pages"} onClick={()=>setMoreNavOpen(v=>!v)}><span aria-hidden="true">{moreNavOpen?"−":"+"}</span><i>{moreNavOpen?"Less":"More"}</i><em>{sidebar.moreCount}</em></button></div>{sidebar.pinnedActive&&navButton(sidebar.pinnedActive)}{sidebar.more.map(group=><div className="nav-more-group" key={group.label}><small className="nav-section">{group.label}</small>{group.items.map(navButton)}</div>)}</section>}</>;})()}</nav></aside>{mobile && <button className="mobile-overlay" onClick={() => setMobile(false)} aria-label="Close navigation" />}<div className="app-body"><header className="topbar topbar-mockup topbar-premium">
  <div className="topbar-primary">
    <button className="menu-btn topbar-menu" onClick={() => { if (window.innerWidth <= 900) setMobile(true); else setSidebarCompact(value=>!value); }} aria-label="Toggle navigation">☰</button>
    <label className="site-switcher site-switcher-mockup site-switcher-premium" aria-label="Active site selector">
      <span className="site-switcher-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="17" height="17" fill="none"><path d="M4 21V7.5L12 3v18M4 21h16M8 10h1M8 14h1M8 18h1M15 9h5v12M16.5 13h1M16.5 17h1" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></svg></span>
      <span className="site-switcher-mark">SITE</span>
      <span className="site-switcher-value">{siteFilter==="all"?"All Sites":siteFilter}</span>
      <select aria-label="Filter workspace by site" value={siteFilter} onChange={e=>{if(e.target.value==="__add_site__"){setSiteCreateError("");setSiteCreateOpen(true);return;}if(e.target.value==="__manage_sites__"){setSiteManageError("");setSitePendingDisable("");setSiteManageOpen(true);return;}setSiteFilter(e.target.value);if(e.target.value!=="all")localStorage.setItem("metrixiq.activeSite",e.target.value);}}>
        <option value="all">All Sites</option>
        {sites.map(site=><option key={site} value={site}>{site}</option>)}
        {isSiteManager && <option value="__manage_sites__">⚙ Manage sites</option>}
        {isSiteManager && <option value="__add_site__">＋ Add new site</option>}
      </select>
      <span className="site-switcher-chevron">⌄</span>
    </label>
    {workspaceOptions.length>1?<label className="workspace-switcher workspace-switcher-premium"><span>WORKSPACE</span><select aria-label="Switch organisation workspace" value={workspace?.organization?.id||""} disabled={workspaceSwitching} onChange={e=>switchWorkspace(e.target.value)}>{workspaceOptions.map(option=><option key={option.organization_id||option.id} value={option.organization_id||option.id}>{option.organization_name||option.name||"Workspace"}</option>)}</select></label>:null}
  </div>
  <button className="mx2-search-trigger" type="button" onClick={()=>setMxSearchOpen(true)} aria-label="Search workspace modules"><span aria-hidden="true">⌕</span><span>Search modules…</span><kbd>⌘ K</kbd></button>
  <div className="topbar-controls topbar-controls-premium">
    <div className="topbar-calendar-wrap">
      <button className={headerCalendarOpen?"topbar-date-week active":"topbar-date-week"} type="button" title="Open current week" aria-label="Open current week calendar" aria-expanded={headerCalendarOpen} onClick={()=>setHeaderCalendarOpen(value=>!value)}>
        <span className="topbar-date-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="17" height="17" fill="none"><path d="M7 3v3M17 3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v14H4V6a1 1 0 0 1 1-1Z" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></svg></span>
        <span><strong>{headerDate}</strong><small>Week {headerWeek}</small></span>
      </button>
      {headerCalendarOpen&&<div className="topbar-calendar-popover">
        <div><span>CURRENT WEEK</span><strong>Week {headerWeek}</strong><small>{headerDate}</small></div>
        {canAccessNav("daily-dispatch", access, platformAdmin, session?.role, permissions)&&<button type="button" onClick={()=>{setHeaderCalendarOpen(false);navigate("daily-dispatch");}}>Open Daily Dispatch →</button>}
      </div>}
    </div>
    <ChatHeaderButton organizationId={workspace?.organization?.id} userId={session?.user?.id||session?.id} onOpen={()=>{if(active==="manager-chat"){if(!navigate(previousActive||"dashboard"))navigate("dashboard");}else{setPreviousActive(active);navigate("manager-chat");}}} />
    <NotificationsCenterV2 organizationId={workspace?.organization?.id} siteFilter={siteFilter} refreshKey={operationalRefreshKey} canManage={platformAdmin || permissions?.manage_coaching} onOpenDriver={openDriver} onOpenNotifications={()=>navigate("notifications")} onOpenCoaching={()=>navigate("coaching")} onOpenImports={()=>navigate("imports")} onOpenDataQuality={()=>navigate("data-quality")} onNavigate={navigate} />
    <div className="topbar-profile-wrap">
      <button type="button" aria-label="Open account menu" aria-haspopup="menu" className={profileMenuOpen?"topbar-profile topbar-profile-premium active":"topbar-profile topbar-profile-premium"} onClick={()=>setProfileMenuOpen(v=>!v)} aria-expanded={profileMenuOpen}>
        <b className="topbar-profile-avatar">{session?.avatar_url?<img src={session.avatar_url} alt="" referrerPolicy="no-referrer"/>:initials(session?.name||session?.email||"M")}</b>
        <span><strong>{session?.name||"Manager"}</strong><small>{session?.role||"Manager"}</small></span><em>⌄</em>
      </button>
      {profileMenuOpen&&<div className="profile-menu">
        <div className="profile-menu-head"><b>{initials(session?.name||session?.email||"M")}</b><span><strong>{session?.name||"Manager"}</strong><small>{session?.role||"Manager"}{siteFilter!=="all"?` · ${siteFilter}`:""}</small></span></div>
        <div className="profile-menu-divider"/>
        <button onClick={()=>{setProfileMenuOpen(false);navigate("settings")}}><i>⚙</i><span><b>Settings</b><small>Account, password and preferences</small></span></button>
        {isSiteManager && <button type="button" onClick={()=>{setProfileMenuOpen(false);setSiteManageError("");setSitePendingDisable("");setSiteManageOpen(true);}}><i>⌂</i><span><b>Manage sites</b><small>Deactivate or reactivate a station</small></span></button>}
        <div className="profile-menu-divider"/>
        <button className="profile-menu-logout" onClick={()=>{setProfileMenuOpen(false);logout()}}><i>↪</i><span><b>Log out</b><small>Sign out of MetrixIQ</small></span></button>
      </div>}
    </div>
  </div>
</header>{mxSearchOpen&&<div className="mx2-search-overlay" onMouseDown={e=>{if(e.target===e.currentTarget)setMxSearchOpen(false);}}><section className="mx2-search-dialog" role="dialog" aria-modal="true" aria-label="Search modules"><div className="mx2-search-field"><input autoFocus type="search" aria-label="Search modules" placeholder="Search scorecards, reports, operations…" value={globalSearch} onChange={e=>setGlobalSearch(e.target.value)}/><button type="button" onClick={()=>setMxSearchOpen(false)} aria-label="Close search">×</button></div><small>Open a module or pin it to favourites</small><div className="mx2-search-results">{commandItems.length?commandItems.map(([id,label])=><div key={id}><button type="button" onClick={()=>{if(navigate(id)){setMxSearchOpen(false);setGlobalSearch("");setMobile(false);}}}><span>{icon[id]}</span>{label}</button><button type="button" aria-pressed={favorites.includes(id)} aria-label={(favorites.includes(id)?"Remove ":"Add ")+label+" favourite"} onClick={()=>toggleFavorite(id)}>{favorites.includes(id)?"★":"☆"}</button></div>):<p>No matching modules</p>}</div></section></div>}<main className="app-main" data-mx-module={routedActive} style={["dls4-pod-yesterday", "dcr-yesterday"].includes(active) ? { maxWidth: "none", width: "100%", padding: 0, boxSizing: "border-box" } : undefined}>{routedActive!=="dashboard"&&<div className="mx2-module-context"><button type="button" onClick={()=>navigate("dashboard")} aria-label="Return to overview">Overview</button><span aria-hidden="true">›</span><strong>{nav.find(([id])=>id===routedActive)?.[1]|| (routedActive==="driver-profile"?"Driver profile":"Workspace")}</strong><span className="mx2-module-site">{siteFilter==="all"?"All sites":siteFilter}</span>{nav.some(([id])=>id===routedActive)&&<button type="button" className="mx2-module-pin" aria-pressed={favorites.includes(routedActive)} aria-label={favorites.includes(routedActive)?"Remove from favourites":"Add to favourites"} onClick={()=>toggleFavorite(routedActive)}>{favorites.includes(routedActive)?"★":"☆"}</button>}</div>}{(performanceLoading.scorecards || performanceLoading.history) && active === "dashboard" && <div role="status" style={{fontSize:12,color:"#64748b",padding:"6px 12px"}}>{performanceLoading.scorecards ? "Loading current scores…" : "Loading historical trends…"}</div>}<TrialBanner access={access} platformAdmin={platformAdmin} active={active} canOpenBilling={canAccessNav("billing", access, platformAdmin, session?.role, permissions)} onChoosePlan={()=>navigate("billing")}/>{hasDemoData&&<DemoDataBanner canRemove={canManageDemoData} onRemove={removeDemoData}/>}{view}</main><nav className="mx2-mobile-nav" aria-label="Mobile quick navigation">{[["dashboard","⌂","Home"],["daily-dispatch","▣","Dispatch"],["driver-scorecards","▤","Scores"],["drivers","♙","Drivers"]].filter(([id])=>canAccessNav(id,access,platformAdmin,session?.role,permissions)).map(([id,glyph,label])=><button type="button" key={id} aria-current={active===id?"page":undefined} onClick={()=>navigate(id)}><span aria-hidden="true">{glyph}</span>{label}</button>)}<button type="button" onClick={()=>setMobile(true)}><span aria-hidden="true">☰</span>More</button></nav>{platformAdmin && <PlatformRegistrationAlerts onOpen={() => navigate("admin")} />}{platformAdmin && <OwnerAnalyticsBriefing onOpenMonitor={() => navigate("admin")} />}</div>{siteManageOpen&&isSiteManager&&<div role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget&&!siteManageBusy){setSiteManageOpen(false);setSitePendingDisable("");}}} style={{position:"fixed",inset:0,zIndex:1600,background:"rgba(5,18,31,.66)",display:"grid",placeItems:"center",padding:14}}>
  <section className="panel" role="dialog" aria-modal="true" aria-labelledby="manage-sites-title" style={{width:"min(620px,100%)",maxHeight:"min(88dvh,800px)",overflowY:"auto",padding:16}}>
    <div className="panel-head"><div><span className="page-kicker">SITE MANAGEMENT</span><h2 id="manage-sites-title">Manage sites</h2><p>Deactivate a site to hide it from the station selector. All drivers, scorecards and historical records are preserved.</p></div><button type="button" className="btn ghost compact" aria-label="Close site management" disabled={Boolean(siteManageBusy)} onClick={()=>{setSiteManageOpen(false);setSitePendingDisable("");}}>×</button></div>
    {siteManageError&&<div className="mgrv2-notice error" role="alert">{siteManageError}</div>}
    <div style={{display:"grid",gap:10}}>
      {managedSites.map(site=>{const profile=siteRegistry.find(row=>validSiteCode(row.site)===site);const enabled=profile?.active!==false;return <div key={site} style={{border:"1px solid #dce7ee",borderRadius:13,padding:"13px 14px",background:enabled?"#fff":"#f4f7fa"}}>
        <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:12,flexWrap:"wrap"}}>
          <div><strong style={{display:"block",fontSize:17,color:"#163148"}}>{site}</strong><span style={{fontSize:12,color:enabled?"#19806b":"#7b8895"}}>{enabled?"● Active":"○ Inactive"}{profile?.display_name&&profile.display_name!==site?" · "+profile.display_name:""}</span></div>
          <button type="button" className={enabled?"btn ghost compact":"btn primary compact"} disabled={Boolean(siteManageBusy)} onClick={()=>{if(enabled){setSitePendingDisable(site);setSiteManageError("");}else{updateSiteAvailability(site,true);}}}>{siteManageBusy===site?"Saving…":enabled?"Deactivate":"Reactivate"}</button>
        </div>
        {sitePendingDisable===site&&enabled&&<div style={{marginTop:12,padding:12,borderRadius:10,background:"#fff2e9",border:"1px solid #f6cba9"}}>
          <p style={{margin:"0 0 10px",fontSize:13,color:"#7c401d"}}>Deactivate {site}? It will disappear from the site selector for this workspace. No information will be deleted.</p>
          <div style={{display:"flex",gap:8,flexWrap:"wrap"}}><button type="button" className="btn primary compact" disabled={Boolean(siteManageBusy)} onClick={()=>updateSiteAvailability(site,false)}>Confirm deactivate</button><button type="button" className="btn ghost compact" onClick={()=>setSitePendingDisable("")}>Cancel</button></div>
        </div>}
      </div>})}
      {!managedSites.length&&<p>No sites registered in this workspace.</p>}
    </div>
    <p style={{marginTop:15,color:"#6b7c8b",fontSize:12}}>Inactive sites can be reactivated at any time. Existing historical records remain in the database.</p>
    <div style={{display:"flex",justifyContent:"flex-end",gap:8,marginTop:12}}><button type="button" className="btn ghost" disabled={Boolean(siteManageBusy)} onClick={()=>setSiteManageOpen(false)}>Done</button></div>
  </section>
</div>}{siteCreateOpen&&<div role="presentation" onMouseDown={(e)=>{if(e.target===e.currentTarget&&!siteCreateBusy)setSiteCreateOpen(false);}} style={{position:"fixed",inset:0,zIndex:1000,background:"rgba(5,10,20,.68)",display:"grid",placeItems:"center",padding:20}}><section className="panel" role="dialog" aria-modal="true" aria-labelledby="create-site-title" style={{width:"min(560px,100%)",maxHeight:"90vh",overflow:"auto"}}><div className="panel-head"><div><span className="page-kicker">SITE MANAGEMENT</span><h2 id="create-site-title">Add new site</h2><p>Create a station in this workspace. Existing DLS2 drivers and historical data are not changed.</p></div><button className="btn ghost compact" disabled={siteCreateBusy} onClick={()=>setSiteCreateOpen(false)}>×</button></div>{siteCreateError&&<div className="mgrv2-notice error">{siteCreateError}</div>}<div style={{display:"grid",gap:14}}><label><span>Site code</span><input autoFocus value={siteDraft.code} onChange={e=>setSiteDraft(x=>({...x,code:e.target.value.toUpperCase()}))} placeholder="DXM3" maxLength={8}/></label><label><span>Display name</span><input value={siteDraft.displayName} onChange={e=>setSiteDraft(x=>({...x,displayName:e.target.value}))} placeholder="DXM3 Operations"/></label><div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12}}><label><span>Region</span><input value={siteDraft.region} onChange={e=>setSiteDraft(x=>({...x,region:e.target.value}))} placeholder="North West"/></label><label><span>Country</span><input value={siteDraft.country} onChange={e=>setSiteDraft(x=>({...x,country:e.target.value}))} placeholder="United Kingdom"/></label></div><div style={{display:"flex",justifyContent:"flex-end",gap:10}}><button className="btn ghost" disabled={siteCreateBusy} onClick={()=>setSiteCreateOpen(false)}>Cancel</button><button className="btn primary" disabled={siteCreateBusy||!siteDraft.code.trim()} onClick={createSiteFromDashboard}>{siteCreateBusy?"Creating…":"Create site"}</button></div></div></section></div>}</div>;
}
