// "First steps" checklist shown on Home for new workspaces.
// Pure logic so it can be tested without a browser.

export const GETTING_STARTED_KEY = "getting-started";

export function normalizeGettingStarted(value) {
  const source = value && typeof value === "object" ? value : {};
  const visited = source.visited && typeof source.visited === "object" ? source.visited : {};
  return {
    dismissed: Boolean(source.dismissed),
    visited: Object.fromEntries(Object.entries(visited).filter(([, v]) => v === true)),
  };
}

export function buildGettingStartedSteps({ hasReports = false, driverCount = 0, canOpen = () => true, visited = {} } = {}) {
  const steps = [];
  if (canOpen("imports")) {
    steps.push({
      id: "import",
      title: "Import your first weekly report",
      detail: "Drop in your DSP scorecard PDF, or a CDF, POD or eMentor file. MetrixIQ reads it for you.",
      action: "Open Import Center",
      target: "imports",
      done: Boolean(hasReports),
    });
  } else {
    steps.push({
      id: "unlock",
      title: "Unlock report imports",
      detail: "Start your free trial or choose a plan to import scorecards and quality reports.",
      action: "See plans",
      target: "billing",
      done: false,
    });
  }
  steps.push({
    id: "drivers",
    title: "Check your driver list",
    detail: "Drivers are added from your reports. Fix any names so every report matches the right person.",
    action: "Open drivers",
    target: canOpen("driver-master") ? "driver-master" : "drivers",
    done: driverCount > 0 && Boolean(visited.drivers),
  });
  if (canOpen("driver-scorecards")) {
    steps.push({
      id: "scorecards",
      title: "Review this week's driver scorecards",
      detail: "See who is doing well and who needs help. Send scorecards to drivers as WhatsApp images or PDF.",
      action: "Open driver scorecards",
      target: "driver-scorecards",
      done: Boolean(visited.scorecards),
    });
  }
  if (canOpen("coaching")) {
    steps.push({
      id: "coaching",
      title: "Start coaching drivers below target",
      detail: "Log a coaching conversation so you can see later if the driver improved.",
      action: "Open coaching",
      target: "coaching",
      done: Boolean(visited.coaching),
    });
  }
  if (canOpen("team")) {
    steps.push({
      id: "team",
      title: "Invite your managers",
      detail: "Give each manager their own login and choose what they can see.",
      action: "Invite people",
      target: "team",
      done: Boolean(visited.team),
    });
  }
  return steps;
}

export function shouldShowGettingStarted(state, steps) {
  const { dismissed } = normalizeGettingStarted(state);
  return !dismissed && steps.length > 0 && steps.some((step) => !step.done);
}
