export const MAIN_NAV_LABEL = "MAIN";

// The sidebar shows only the MAIN pages. Every other page sits under one
// "More" button, grouped by topic, so a new customer is not faced with ~45 links.
export const NAV_GROUPS = [
  { label: MAIN_NAV_LABEL, items: [["dashboard", "Home"], ["daily-dispatch", "Daily Dispatch"], ["driver-scorecards", "Driver Scorecards"], ["performance", "Driver Feedback"], ["site-scorecards", "Site Scorecards"], ["check-lor", "CHECK LOR"], ["ndnr", "NDNR"], ["check-mentor", "CHECK eMentor"], ["coaching", "Driver Coaching"], ["drivers", "Drivers"], ["imports", "Import Center"]] },
  { label: "QUALITY & COMPLIANCE", items: [["cdf", "CDF Feedback"], ["concession-heatmap", "Concessions Heatmap"], ["concessions", "Concessions"], ["customer-escalations", "Customer Escalations"], ["daily-concessions", "Daily Concessions"], ["iadc", "IADC"], ["pod", "POD"], ["dls4-pod-yesterday", "POD Yesterday"], ["dcr-yesterday", "DCR Yesterday"], ["dcr", "DCR"], ["cc", "Customer Compliance"], ["mentor", "Mentor"]] },
  { label: "OPERATIONS & MESSAGES", items: [["command-center", "Command Center"], ["evidence", "Evidence & Incidents"], ["manager-chat", "Manager Chat"], ["notifications", "Notifications"]] },
  { label: "PEOPLE", items: [["driver-master", "Driver Master"], ["team", "Team & Access"]] },
  { label: "AI & REPORTS", items: [["intelligence", "AI Analyst"], ["reports", "Report Builder"], ["management-views", "Management Views"], ["simulator", "What-if Simulator"], ["ai-lab", "AI Lab"]] },
  { label: "DATA & TOOLS", items: [["data-quality", "Data Quality"], ["audit", "Audit Center"], ["integrations", "Integration Hub"], ["reliability", "Reliability Center"], ["developer-platform", "Integration & API"]] },
  { label: "FINANCE", items: [["finance", "Route Profitability Centre"]] },
  { label: "ADMINISTRATION", items: [["billing", "Plans & Billing"], ["settings", "Settings"], ["portfolio", "Enterprise Portfolio"], ["enterprise-settings", "Enterprise Settings"], ["admin", "Super Admin"]] },
];

export const NAV_ITEMS = NAV_GROUPS.flatMap((group) => group.items);
export const NAV_LABELS = Object.freeze(Object.fromEntries(NAV_ITEMS));

export const NAV_ICONS = Object.freeze({
  dashboard:"⌂","command-center":"▦","manager-control":"◉",automation:"⌁","mobile-manager":"▥","site-operations":"▣",
  "daily-dispatch":"＋","driver-master":"♙","site-scorecards":"▤","driver-scorecards":"◫",drivers:"◎",performance:"✉",iadc:"✓",dwc:"◇",pod:"◫","dls4-pod-yesterday":"▤","dcr-yesterday":"↗",dcr:"↗",cc:"◎",cdf:"◈",
  mentor:"◇",concessions:"◆","customer-escalations":"!","concession-heatmap":"▧","daily-concessions":"▤","check-lor":"⌕",ndnr:"▣","check-mentor":"✓",evidence:"⌕",coaching:"✓","manager-chat":"✉",notifications:"♢",intelligence:"✦",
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

// groups: [{ label, items }] already filtered to what the user may open.
// Returns the MAIN items, the groups shown under "More", and, while "More" is
// closed, the page being viewed when it lives under "More" (so it stays visible).
// Disclosure never grants access: only the items passed in can come out.
export function sidebarPresentation(groups, moreOpen, active) {
  const main = groups.find((group) => group.label === MAIN_NAV_LABEL)?.items || [];
  const more = groups.filter((group) => group.label !== MAIN_NAV_LABEL && group.items.length);
  const moreCount = more.reduce((sum, group) => sum + group.items.length, 0);
  const activeInMore = more.flatMap((group) => group.items).find(([id]) => id === active) || null;
  return {
    main,
    more: moreOpen ? more : [],
    moreCount,
    pinnedActive: !moreOpen && activeInMore ? activeInMore : null,
  };
}
