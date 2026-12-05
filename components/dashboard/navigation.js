export const NAV_GROUPS = [
  // Frequently used pages stay visible; the remaining sections start collapsed.
  { label: "QUICK ACCESS", items: [["dashboard", "Home"], ["daily-dispatch", "Daily Dispatch"], ["check-lor", "CHECK LOR"], ["ndnr", "NDNR"], ["check-mentor", "CHECK eMentor"], ["site-scorecards", "Site Scorecards"], ["driver-scorecards", "Driver Scorecards"], ["performance", "Driver Feedback"], ["intelligence", "AI Analyst"]] },
  { label: "QUALITY & COMPLIANCE", items: [["iadc", "IADC"], ["pod", "POD"], ["dls4-pod-yesterday", "POD Yesterday"], ["dcr-yesterday", "DCR Yesterday"], ["dcr", "DCR"], ["cc", "Customer Compliance"], ["cdf", "CDF Feedback"], ["mentor", "Mentor"], ["concessions", "Concessions"], ["concession-heatmap", "Concessions Heatmap"], ["daily-concessions", "Daily Concessions"]] },
  { label: "OPERATIONS & MESSAGES", items: [["command-center", "Command Center"], ["evidence", "Evidence & Incidents"], ["coaching", "Driver Coaching"], ["manager-chat", "Manager Chat"], ["notifications", "Notifications"]] },
  { label: "PEOPLE & FEEDBACK", items: [["driver-master", "Driver Master"], ["drivers", "Drivers"], ["team", "Team & Access"]] },
  { label: "AI & REPORTS", items: [["ai-lab", "AI Lab"], ["simulator", "What-if Simulator"], ["management-views", "Management Views"], ["reports", "Report Builder"]] },
  { label: "DATA & TOOLS", items: [["imports", "Import Center"], ["data-quality", "Data Quality"], ["audit", "Audit Center"], ["integrations", "Integration Hub"], ["reliability", "Reliability Center"], ["developer-platform", "Integration & API"]] },
  { label: "FINANCE", items: [["finance", "Route Profitability Centre"]] },
  { label: "ADMINISTRATION", items: [["portfolio", "Enterprise Portfolio"], ["enterprise-settings", "Enterprise Settings"], ["billing", "Plans & Billing"], ["settings", "Settings"], ["admin", "Super Admin"]] },
];

export const NAV_ITEMS = NAV_GROUPS.flatMap((group) => group.items);
export const NAV_LABELS = Object.freeze(Object.fromEntries(NAV_ITEMS));

export const NAV_ICONS = Object.freeze({
  dashboard:"⌂","command-center":"▦","manager-control":"◉",automation:"⌁","mobile-manager":"▥","site-operations":"▣",
  "daily-dispatch":"＋","driver-master":"♙","site-scorecards":"▤","driver-scorecards":"◫",drivers:"◎",performance:"✉",iadc:"✓",dwc:"◇",pod:"◫","dls4-pod-yesterday":"▤","dcr-yesterday":"↗",dcr:"↗",cc:"◎",cdf:"◈",
  mentor:"◇",concessions:"◆","concession-heatmap":"▧","daily-concessions":"▤","check-lor":"⌕",ndnr:"▣","check-mentor":"✓",evidence:"⌕",coaching:"✓","manager-chat":"✉",notifications:"♢",intelligence:"✦",
  "ai-lab":"✧",simulator:"≈",imports:"⇧","data-quality":"⌁","management-views":"☷",audit:"◴",integrations:"⇄",
  reliability:"◌","developer-platform":"⌘",portfolio:"▦","enterprise-settings":"⚙",reports:"▤",
  finance:"£",billing:"£",settings:"⚙",team:"◉",admin:"♛",
});

export function navSection(index) {
  let offset=0;
  for(const group of NAV_GROUPS){
    if(index===offset)return group.label;
    offset+=group.items.length;
  }
  return "";
}

const PRIMARY_QUICK_ACCESS = new Set(["dashboard","daily-dispatch","site-scorecards","driver-scorecards","intelligence"]);

// Accept already-authorized items; disclosure never grants additional access.
export function quickAccessPresentation(items, expanded, active) {
  const displayed = expanded ? items : items.filter(([id]) => PRIMARY_QUICK_ACCESS.has(id) || id === active);
  const hasExtra = items.some(([id]) => !PRIMARY_QUICK_ACCESS.has(id) && id !== active);
  return { displayed, hasExtra };
}
