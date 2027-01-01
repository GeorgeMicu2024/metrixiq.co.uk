import { resourceFaqSchema } from "./resourceFaqs.js";
import { SITE_NAME, SITE_URL } from "./site";

export const RESOURCE_ARTICLES = {
  "driver-performance-scorecard-guide": {
    slug: "driver-performance-scorecard-guide",
    path: "/resources/driver-performance-scorecard-guide",
    title: "Driver Performance Scorecard Guide",
    description:
      "A practical guide to building driver performance scorecards for delivery operations, including metrics, trend context, data quality and coaching use.",
    eyebrow: "PRACTICAL GUIDE",
    h1: "How to build a driver performance scorecard that managers can actually use.",
    intro:
      "A useful driver scorecard does more than rank people. It should make performance easier to understand, connect the headline result to supporting evidence and help a manager decide what to review next.",
    readingTime: "8 min read",
    updated: "28 September 2026",
    relatedSolution: "/driver-performance-scorecards",
    relatedSolutionLabel: "Driver Performance Scorecards",
    sections: [
      {
        title: "Start with the management decision",
        paragraphs: [
          "Before choosing metrics, define what the scorecard is supposed to help a manager decide. In delivery operations that usually means identifying sustained strong performance, detecting meaningful deterioration, separating isolated events from repeated patterns and focusing coaching on behaviour that can be changed.",
          "A scorecard becomes less useful when it mixes every available metric without a clear operational purpose. The better approach is to select measures that are understandable, repeatable and connected to a management action."
        ]
      },
      {
        title: "Use a balanced set of metrics",
        paragraphs: [
          "A driver scorecard normally needs more than one dimension. Safety, delivery quality, compliance and customer-impact measures can behave differently, so a single metric rarely explains the full picture.",
          "The exact weighting depends on the operation, but the structure should remain transparent. Managers should be able to see which metric changed the overall result and whether the change is material enough to justify follow-up."
        ],
        bullets: [
          "Use metrics with a stable definition across reporting periods.",
          "Keep the direction of good performance obvious: higher-is-better or lower-is-better.",
          "Avoid hidden weighting logic that managers cannot explain.",
          "Keep missing data visible instead of silently treating it as a neutral score."
        ]
      },
      {
        title: "Preserve week-over-week context",
        paragraphs: [
          "One reporting period can be noisy. A useful scorecard keeps enough historical context to show whether a result is new, improving, declining or broadly stable.",
          "That context changes the management conversation. A single weak result after a long period of strong performance is different from the same result after three consecutive declines. The scorecard should make that distinction easy to see."
        ]
      },
      {
        title: "Separate performance from data quality",
        paragraphs: [
          "Bad data and bad performance are not the same thing. If a driver identity is unmatched, a report is incomplete or a metric is missing, the system should flag the data-quality issue before it is interpreted as a performance problem.",
          "This is especially important when several operational systems use different names, IDs or reporting schedules. Identity reconciliation and source traceability are part of scorecard reliability, not an optional extra."
        ]
      },
      {
        title: "Use the scorecard as the start of coaching, not the end",
        paragraphs: [
          "The strongest scorecards lead directly into a focused coaching conversation. The manager should be able to identify the metric that moved, review the supporting trend and agree a clear next action.",
          "At the next reporting period, the same driver history should make it easy to see whether the targeted behaviour improved. This closes the loop between reporting and operational management."
        ]
      }
    ]
  },

  "fleet-performance-kpis": {
    slug: "fleet-performance-kpis",
    path: "/resources/fleet-performance-kpis",
    title: "Fleet Performance KPIs for Delivery Operations",
    description:
      "A practical framework for selecting and reviewing fleet performance KPIs across drivers, sites and recurring delivery operations.",
    eyebrow: "KPI FRAMEWORK",
    h1: "Fleet performance KPIs: what to track and how to keep them actionable.",
    intro:
      "The value of a fleet KPI is not the number itself. The value comes from knowing what changed, where the change came from and whether a manager can act on it.",
    readingTime: "7 min read",
    updated: "28 September 2026",
    relatedSolution: "/fleet-performance-management",
    relatedSolutionLabel: "Fleet Performance Management",
    sections: [
      {
        title: "Choose KPIs that answer operational questions",
        paragraphs: [
          "Fleet reporting becomes cluttered when every available measure is promoted to a headline KPI. A better framework starts with the questions senior and site managers repeatedly need to answer: Are drivers operating safely? Is delivery quality stable? Are compliance behaviours improving? Which sites or drivers are driving the change?",
          "Once the operational questions are clear, the KPI set can be kept smaller and more meaningful."
        ]
      },
      {
        title: "Group metrics by purpose",
        paragraphs: [
          "Grouping KPIs helps managers interpret them quickly and reduces the risk of comparing unrelated measures as if they represented the same type of performance."
        ],
        bullets: [
          "Safety: driving behaviour, risk events and recurring safety signals.",
          "Delivery quality: successful completion, proof quality and customer-impact measures.",
          "Compliance: process adherence and evidence that required actions were completed correctly.",
          "Productivity and execution: operational throughput and repeatable execution measures.",
          "Data quality: missing, unmatched or stale evidence that could distort the performance view."
        ]
      },
      {
        title: "Keep site and driver drilldown available",
        paragraphs: [
          "A fleet average can hide large differences between sites. The same is true inside a site, where a small number of drivers can create most of the movement in a metric.",
          "Good KPI reporting therefore needs a clear path from fleet to site to driver. Managers should be able to move from the headline trend into the underlying contributors without rebuilding the analysis in a separate spreadsheet."
        ]
      },
      {
        title: "Use thresholds carefully",
        paragraphs: [
          "Thresholds are useful for prioritisation, but they should not replace trend context. A driver just above a threshold but deteriorating rapidly may need more attention than a stable driver just below it.",
          "Where targets are used, keep their source, definition and effective period explicit. This avoids confusion when operational standards change over time."
        ]
      },
      {
        title: "Review movement, not only rank",
        paragraphs: [
          "Rank can be motivational, but movement often provides more operational value. A driver who moves from poor to fair may represent a successful coaching intervention even if the absolute rank remains low.",
          "Weekly KPI review should therefore include both current status and direction of travel."
        ]
      }
    ]
  },

  "delivery-driver-coaching-guide": {
    slug: "delivery-driver-coaching-guide",
    path: "/resources/delivery-driver-coaching-guide",
    title: "Delivery Driver Coaching Guide",
    description:
      "A practical driver coaching framework for delivery operations using performance evidence, trends and measurable follow-up.",
    eyebrow: "COACHING GUIDE",
    h1: "A practical framework for evidence-led driver coaching.",
    intro:
      "Effective coaching is specific, evidence-led and measurable. The aim is not to repeat a score to the driver; it is to connect the score to a behaviour, agree what should change and review the result later.",
    readingTime: "7 min read",
    updated: "28 September 2026",
    relatedSolution: "/driver-coaching-software",
    relatedSolutionLabel: "Driver Coaching Software",
    sections: [
      {
        title: "Coach the behaviour, not the label",
        paragraphs: [
          "Broad labels such as good, fair or poor are useful summaries, but they do not tell a driver what to do differently. Coaching should identify the specific metric or operational behaviour behind the result.",
          "A manager should be able to explain the evidence in simple terms and link it to an action the driver can control."
        ]
      },
      {
        title: "Check whether the issue is isolated or repeated",
        paragraphs: [
          "Before coaching, review earlier reporting periods. A single event may require a reminder, while repeated deterioration may justify a more structured improvement plan.",
          "Historical context also makes coaching fairer because it shows whether the driver has otherwise been consistent or whether the same issue has already been discussed."
        ]
      },
      {
        title: "Keep the coaching conversation focused",
        bullets: [
          "Start with one or two priority behaviours rather than every weak metric.",
          "Use recent evidence the driver can recognise and understand.",
          "Agree what good performance should look like in the next reporting period.",
          "Record the follow-up date or review point."
        ]
      },
      {
        title: "Review the next period against the same evidence",
        paragraphs: [
          "Coaching becomes measurable when the next period is compared with the reason the coaching happened. If the targeted metric improves, the manager can recognise the progress. If it does not, the history provides a stronger basis for the next action.",
          "This closed-loop process is more useful than isolated coaching notes because it connects management action to an observable performance outcome."
        ]
      },
      {
        title: "Use coaching data to improve the wider operation",
        paragraphs: [
          "Repeated coaching themes across many drivers can signal a process problem rather than an individual problem. If the same issue appears across one site or one reporting period, managers should investigate training, communication or operational conditions as well as individual performance."
        ]
      }
    ]
  },

  "fleet-compliance-monitoring-guide": {
    slug: "fleet-compliance-monitoring-guide",
    path: "/resources/fleet-compliance-monitoring-guide",
    title: "Fleet Compliance Monitoring Guide",
    description:
      "A practical guide to monitoring recurring fleet and driver compliance evidence across delivery operations and multiple sites.",
    eyebrow: "COMPLIANCE GUIDE",
    h1: "How to build a repeatable fleet compliance monitoring process.",
    intro:
      "Compliance monitoring works best when the team can identify exceptions quickly, trace them to the correct driver and site, and keep enough history to recognise repeated issues.",
    readingTime: "7 min read",
    updated: "28 September 2026",
    relatedSolution: "/fleet-compliance-monitoring",
    relatedSolutionLabel: "Fleet Compliance Monitoring",
    sections: [
      {
        title: "Define the evidence before the target",
        paragraphs: [
          "A compliance percentage is only useful if everyone understands what evidence sits behind it. Start by defining the event, action or record that proves the process was followed.",
          "This prevents a common reporting problem where the team debates the score instead of reviewing the underlying behaviour."
        ]
      },
      {
        title: "Review exceptions first",
        paragraphs: [
          "Managers rarely need to read every compliant record. The operational value comes from finding the missing, late or weak evidence that needs attention.",
          "An exception-first view makes daily review faster and leaves more time for coaching or operational correction."
        ]
      },
      {
        title: "Keep driver and site context attached",
        paragraphs: [
          "Compliance issues are easier to act on when the record already includes the correct driver, site and reporting date. If identity matching happens manually every time, the compliance process becomes slow and inconsistent.",
          "A structured workspace should preserve that identity context across imports and future reporting periods."
        ]
      },
      {
        title: "Separate a one-off miss from a recurring pattern",
        paragraphs: [
          "A single missed action and a repeated compliance problem should not trigger the same response. Historical context helps managers decide whether the next step is a reminder, targeted coaching or a broader operational review.",
          "The same logic applies at site level. Repeated exceptions across multiple drivers can indicate a communication or process issue rather than several unrelated individual failures."
        ]
      },
      {
        title: "Close the loop with follow-up",
        bullets: [
          "Record the exception and the relevant source evidence.",
          "Assign the management action or coaching priority.",
          "Check the next reporting period for improvement.",
          "Escalate repeated issues using the organisation's own operational process."
        ]
      }
    ]
  },

  "delivery-operations-data-quality": {
    slug: "delivery-operations-data-quality",
    path: "/resources/delivery-operations-data-quality",
    title: "Delivery Operations Data Quality",
    description:
      "How to improve data quality in delivery operations by handling driver identity, duplicate records, missing metrics and reporting-period consistency.",
    eyebrow: "DATA QUALITY",
    h1: "Delivery operations data quality: the foundation behind reliable performance reporting.",
    intro:
      "Performance analytics can only be trusted when the records behind it are matched to the right driver, site and reporting period. Data-quality controls make that reliability visible.",
    readingTime: "8 min read",
    updated: "28 September 2026",
    relatedSolution: "/fleet-data-analytics",
    relatedSolutionLabel: "Fleet Data Analytics",
    sections: [
      {
        title: "Driver identity is a data-quality problem",
        paragraphs: [
          "The same person can appear differently across operational systems: full name, shortened name, transporter ID, encrypted identifier or another source-specific reference. If those identities are not reconciled, the same driver can be split into several records or matched to the wrong history.",
          "Identity mapping should therefore be explicit, reusable and auditable rather than hidden inside one import."
        ]
      },
      {
        title: "Duplicate data should be detected, not silently averaged",
        paragraphs: [
          "Duplicate rows can be legitimate when a source contains multiple events for one driver, but they can also result from repeated uploads or inconsistent source files.",
          "The system should preserve enough source information to explain why a duplicate exists before it affects a driver or site metric."
        ]
      },
      {
        title: "Missing is not the same as zero",
        paragraphs: [
          "A missing value, a zero score and a report that does not contain the metric are three different states. Treating them as equivalent can make a dashboard look complete while changing the underlying meaning.",
          "Reliable analytics should retain the distinction and surface incomplete evidence where it matters."
        ]
      },
      {
        title: "Keep reporting periods consistent",
        paragraphs: [
          "Daily and weekly data should not be mixed without an explicit rule. The same metric can mean something different when it represents one day, a rolling period or an official weekly scorecard.",
          "Store the reporting date, reporting granularity and source file alongside the metric so later analysis can compare like with like."
        ]
      },
      {
        title: "Make data-quality issues visible to managers",
        bullets: [
          "Show unmatched driver records that require reconciliation.",
          "Flag missing or stale source data before the dashboard is interpreted.",
          "Keep source-file and reporting-period context available for investigation.",
          "Track manual mappings so repeated imports become more reliable over time."
        ]
      }
    ]
  },
  // ---- Import guides: how to get each Amazon report and import it ----

  "import-amazon-reports-overview": {
    slug: "import-amazon-reports-overview",
    path: "/resources/import-amazon-reports-overview",
    kind: "import-guide",
    title: "Which Amazon DSP Reports to Import into MetrixIQ",
    description:
      "A step-by-step overview for UK Amazon DSPs: which weekly and daily reports to download from the DSP portal and how to import them into MetrixIQ.",
    eyebrow: "IMPORT GUIDE",
    h1: "Which Amazon DSP reports to import, and how often.",
    intro:
      "MetrixIQ reads the reports you already download from the Amazon Logistics DSP portal and from eDriving Mentor. This page lists each one, what it fills in MetrixIQ and links to a step-by-step guide for it.",
    readingTime: "4 min read",
    updated: "16 December 2026",
    isoDate: "2026-12-16",
    relatedSolution: "/driver-performance-scorecards",
    relatedSolutionLabel: "Driver Performance Scorecards",
    sections: [
      {
        title: "The reports MetrixIQ reads",
        paragraphs: [
          "Import the same files you download from the portal. Do not open and re-save them in Excel first, and keep the original file names: MetrixIQ reads the station code and the week from the file name and the report itself."
        ],
        bullets: [
          "DSP Weekly Scorecard (PDF, weekly): driver scores, tiers and the station result. Fills Driver Scorecards and Site Scorecards.",
          "Customer Delivery Feedback, CDF (HTML, weekly): negative feedback per driver with postcodes. Fills CDF Feedback and the Concessions Heatmap.",
          "DWC-IADC report (HTML, weekly or daily): in-app delivery workflow compliance per driver. Fills the IADC page.",
          "POD report (PDF, weekly): photo-on-delivery results per driver. Fills the POD page.",
          "Contact Compliance report (HTML, weekly): notify-of-arrival compliance per driver. Fills Customer Compliance.",
          "eMentor Driver Report (Excel from eDriving, daily or weekly): driving safety scores. Fills Mentor and the FICO column.",
          "A driver list with Transporter IDs and names (Excel or CSV): matches IDs to real names everywhere."
        ]
      },
      {
        title: "A simple weekly routine",
        steps: [
          "When the new week's reports are published in the DSP portal, download the scorecard PDF and the weekly supplementary reports for each station.",
          "In MetrixIQ open Import Center from the main menu.",
          "Drag all the files in at once, or press Add files and select them together.",
          "Press Analyse queue. Each file is checked and sent to the station found in its name or content.",
          "If a file was already imported, choose Merge, Replace previous or Ignore next to it.",
          "Press Save approved files. The scorecards, CDF, heatmap and coaching pages update straight away."
        ]
      },
      {
        title: "Daily files",
        paragraphs: [
          "The eMentor Driver Report and the daily IADC report can be imported every day. When MetrixIQ spots an eMentor file it asks whether to store it as daily history or as the weekly scorecard FICO, so daily and weekly figures stay separate."
        ]
      },
      {
        title: "If a file is not recognised",
        bullets: [
          "Check it is the original download and not a copy saved from Excel or a screenshot.",
          "Check the file name still contains the station code (for example DLS2) and the week.",
          "If the station cannot be found, pick it in the Fallback Site box at the top of Import Center and analyse again.",
          "Still stuck? Send the file name and a short description through the contact page and we will check it."
        ]
      }
    ]
  },

  "import-amazon-dsp-weekly-scorecard": {
    slug: "import-amazon-dsp-weekly-scorecard",
    path: "/resources/import-amazon-dsp-weekly-scorecard",
    kind: "import-guide",
    title: "How to Import the Amazon DSP Weekly Scorecard PDF",
    description:
      "Step-by-step: download the weekly DSP scorecard PDF from the Amazon Logistics portal and import it into MetrixIQ to see every driver's score and tier.",
    eyebrow: "IMPORT GUIDE",
    h1: "How to import the weekly DSP scorecard PDF.",
    intro:
      "The weekly DSP scorecard is the main report MetrixIQ uses. One PDF gives the station result and every driver's metrics, and MetrixIQ turns it into ranked driver scorecards and a week-by-week history.",
    readingTime: "3 min read",
    updated: "16 December 2026",
    isoDate: "2026-12-16",
    relatedSolution: "/driver-performance-scorecards",
    relatedSolutionLabel: "Driver Performance Scorecards",
    sections: [
      {
        title: "Step 1: download the scorecard from the DSP portal",
        steps: [
          "Sign in to the Amazon Logistics DSP portal (logistics.amazon.co.uk).",
          "Open Performance and choose the scorecard for your station.",
          "Pick the week you want. The scorecard is usually published a few days after the week ends.",
          "Download the PDF. The file name looks like UK-YOURDSP-DLS2-Week47-DSP-Scorecard.pdf. Do not rename it.",
          "Repeat for each station you run."
        ]
      },
      {
        title: "Step 2: import it into MetrixIQ",
        steps: [
          "Open Import Center from the main menu.",
          "Drag the PDF in, or press Add files. You can add several weeks or stations together.",
          "Press Analyse queue. MetrixIQ reads the station and week and shows how many drivers it found.",
          "Check the Unmatched number. If some Transporter IDs have no name yet, import your driver list as well.",
          "Press Save approved files."
        ]
      },
      {
        title: "Where you will see it",
        bullets: [
          "Driver Scorecards: every driver's score, tier and each metric, worst first or best first.",
          "Site Scorecards: the station's overall result and how it compares with earlier weeks.",
          "Driver Feedback and Driver Coaching: ready-made messages and coaching points for the drivers who need them."
        ]
      },
      {
        title: "Tips",
        bullets: [
          "Import older weeks too: four to eight weeks of history make the trends much more useful.",
          "If a week was imported twice by mistake, choose Replace previous or Ignore before saving, or use Rollback in Import history."
        ]
      }
    ]
  },

  "import-amazon-cdf-report": {
    slug: "import-amazon-cdf-report",
    path: "/resources/import-amazon-cdf-report",
    kind: "import-guide",
    title: "How to Import the Amazon CDF Report (Customer Delivery Feedback)",
    // Shorter title for search results (Google cuts titles after ~60 characters).
    seoTitle: "Import the Amazon CDF Report (Customer Feedback)",
    description:
      "Download the Customer Delivery Feedback (CDF) HTML report from the Amazon DSP portal and import it into MetrixIQ to fill CDF Feedback and the Concessions Heatmap.",
    eyebrow: "IMPORT GUIDE",
    h1: "How to import the CDF report and fill the Concessions Heatmap.",
    intro:
      "The Customer Delivery Feedback (CDF) report lists each negative customer comment with the driver, the tracking ID and the postcode. MetrixIQ uses it for the CDF Feedback page and to draw the Concessions Heatmap.",
    readingTime: "3 min read",
    updated: "16 December 2026",
    isoDate: "2026-12-16",
    relatedSolution: "/driver-coaching-software",
    relatedSolutionLabel: "Driver Coaching Software",
    sections: [
      {
        title: "Step 1: download the CDF report",
        steps: [
          "Sign in to the Amazon Logistics DSP portal (logistics.amazon.co.uk).",
          "Open Performance, then the Supplementary reports tab, and choose your station and the week.",
          "Find the Customer Delivery Feedback report (the file name contains CDF) and download it.",
          "Keep it as the HTML file the portal gives you. Do not open it and save it again from your browser or Excel."
        ]
      },
      {
        title: "Step 2: import it into MetrixIQ",
        steps: [
          "Open Import Center from the main menu.",
          "Drag the CDF file in, or press Add files.",
          "Press Analyse queue, check the station and the number of feedback rows, then press Save approved files."
        ]
      },
      {
        title: "Where you will see it",
        bullets: [
          "CDF Feedback: every comment by driver and by type, so you know what each driver must change.",
          "Concessions Heatmap: the postcodes with the most feedback and DNR concessions, so you can brief drivers on problem streets.",
          "Driver Coaching: drivers with repeated feedback are suggested for coaching."
        ]
      },
      {
        title: "Important",
        paragraphs: [
          "The heatmap is built only from the CDF report imported here, because it is the report that carries the postcode and the DNR concession for each parcel. Files uploaded on the Concessions page do not change the heatmap."
        ]
      }
    ]
  },

  "import-amazon-dwc-iadc-report": {
    slug: "import-amazon-dwc-iadc-report",
    path: "/resources/import-amazon-dwc-iadc-report",
    kind: "import-guide",
    title: "How to Import the Amazon DWC-IADC Report",
    description:
      "Step-by-step: download the DWC-IADC (in-app delivery workflow compliance) HTML report from the Amazon DSP portal and import it into MetrixIQ.",
    eyebrow: "IMPORT GUIDE",
    h1: "How to import the DWC-IADC report.",
    intro:
      "The DWC-IADC report shows how well each driver follows the in-app delivery workflow. MetrixIQ reads both the weekly summary and the daily breakdown from the same file.",
    readingTime: "2 min read",
    updated: "16 December 2026",
    isoDate: "2026-12-16",
    relatedSolution: "/fleet-compliance-monitoring",
    relatedSolutionLabel: "Fleet Compliance Monitoring",
    sections: [
      {
        title: "Step 1: download the report",
        steps: [
          "Sign in to the Amazon Logistics DSP portal (logistics.amazon.co.uk).",
          "Open Performance, then Supplementary reports, and choose your station and the week.",
          "Download the DWC-IADC report. The file name looks like UK-YOURDSP-DLS2-DWC-IADC-Report_2026-47.html. Do not rename it."
        ]
      },
      {
        title: "Step 2: import it into MetrixIQ",
        steps: [
          "Open Import Center from the main menu.",
          "Drag the HTML file in, or press Add files.",
          "Press Analyse queue, then Save approved files."
        ]
      },
      {
        title: "Where you will see it",
        bullets: [
          "IADC: each driver's compliance for the week and for each day, with the drivers below target first.",
          "You can hide drivers who have left from the IADC list; the choice is saved for your whole team."
        ]
      }
    ]
  },

  "import-amazon-pod-report": {
    slug: "import-amazon-pod-report",
    path: "/resources/import-amazon-pod-report",
    kind: "import-guide",
    title: "How to Import the Amazon POD Report (Photo on Delivery)",
    // Shorter title for search results (Google cuts titles after ~60 characters).
    seoTitle: "Import the Amazon POD Report (Photo on Delivery)",
    description:
      "Download the weekly Photo on Delivery (POD) quality report from the Amazon DSP portal and import it into MetrixIQ to see POD results per driver.",
    eyebrow: "IMPORT GUIDE",
    h1: "How to import the POD (photo on delivery) report.",
    intro:
      "The POD report shows how many delivery photos were accepted or rejected for each driver, and why. MetrixIQ turns it into a per-driver list so you can coach the right people.",
    readingTime: "2 min read",
    updated: "16 December 2026",
    isoDate: "2026-12-16",
    relatedSolution: "/fleet-compliance-monitoring",
    relatedSolutionLabel: "Fleet Compliance Monitoring",
    sections: [
      {
        title: "Step 1: download the report",
        steps: [
          "Sign in to the Amazon Logistics DSP portal (logistics.amazon.co.uk).",
          "Open Performance, then Supplementary reports, and choose your station and the week.",
          "Download the POD report (PDF). Keep the original file name."
        ]
      },
      {
        title: "Step 2: import it into MetrixIQ",
        steps: [
          "Open Import Center from the main menu.",
          "Drag the PDF in, or press Add files.",
          "Press Analyse queue, then Save approved files."
        ]
      },
      {
        title: "Where you will see it",
        bullets: [
          "POD: each driver's acceptance rate and rejection reasons, such as blurry photo, package not visible or photo too close.",
          "The POD result also shows on Driver Scorecards next to the other metrics."
        ]
      }
    ]
  },

  "import-amazon-contact-compliance-report": {
    slug: "import-amazon-contact-compliance-report",
    path: "/resources/import-amazon-contact-compliance-report",
    kind: "import-guide",
    title: "How to Import the Amazon Contact Compliance Report",
    // Shorter title for search results (Google cuts titles after ~60 characters).
    seoTitle: "Import the Amazon Contact Compliance Report",
    description:
      "Step-by-step: download the Contact Compliance HTML report from the Amazon DSP portal and import it into MetrixIQ to track notify-of-arrival per driver.",
    eyebrow: "IMPORT GUIDE",
    h1: "How to import the Contact Compliance report.",
    intro:
      "Contact Compliance (CC) measures whether drivers contact the customer when the delivery needs it, for example a notify-of-arrival message. MetrixIQ shows it per driver and per week.",
    readingTime: "2 min read",
    updated: "16 December 2026",
    isoDate: "2026-12-16",
    relatedSolution: "/fleet-compliance-monitoring",
    relatedSolutionLabel: "Fleet Compliance Monitoring",
    sections: [
      {
        title: "Step 1: download the report",
        steps: [
          "Sign in to the Amazon Logistics DSP portal (logistics.amazon.co.uk).",
          "Open Performance, then Supplementary reports, and choose your station and the week.",
          "Download the Contact Compliance report (HTML). Keep the original file name."
        ]
      },
      {
        title: "Step 2: import it into MetrixIQ",
        steps: [
          "Open Import Center from the main menu.",
          "Drag the file in, or press Add files.",
          "Press Analyse queue, then Save approved files."
        ]
      },
      {
        title: "Where you will see it",
        bullets: [
          "Customer Compliance: each driver's compliance rate, worst first, with the weekly trend.",
          "Driver Feedback: a ready message for drivers below target reminding them how to contact the customer."
        ]
      }
    ]
  },

  "import-ementor-driver-report": {
    slug: "import-ementor-driver-report",
    path: "/resources/import-ementor-driver-report",
    kind: "import-guide",
    title: "How to Import the eMentor Driver Report from eDriving",
    // Shorter title for search results (Google cuts titles after ~60 characters).
    seoTitle: "Import the eMentor Driver Report (eDriving)",
    description:
      "Export the eDriving Mentor Driver Report to Excel and import it into MetrixIQ as daily history or as the weekly scorecard FICO for each driver.",
    eyebrow: "IMPORT GUIDE",
    h1: "How to import the eMentor Driver Report.",
    intro:
      "eDriving Mentor scores how safely each driver drives: acceleration, braking, cornering, distraction and speeding. MetrixIQ keeps the daily scores and the weekly FICO separately, so you can coach daily without changing the weekly scorecard.",
    readingTime: "3 min read",
    updated: "16 December 2026",
    isoDate: "2026-12-16",
    relatedSolution: "/driver-coaching-software",
    relatedSolutionLabel: "Driver Coaching Software",
    sections: [
      {
        title: "Step 1: export the report from eDriving",
        steps: [
          "Sign in to eDriving Mentor (vrm-mentor.edriving.com).",
          "Open the Driver Report.",
          "Set the time frame: Daily for yesterday's scores, or Weekly for the scorecard week.",
          "Filter to your station if you run more than one.",
          "Export the report to Excel and keep the file as it is."
        ]
      },
      {
        title: "Step 2: import it into MetrixIQ",
        steps: [
          "Open Import Center from the main menu.",
          "Drag the Excel file in, or press Add files.",
          "MetrixIQ spots the eMentor file and asks for the storage mode: choose Daily history and the date, or Weekly scorecard FICO and the week.",
          "Press Analyse queue, then Save approved files."
        ]
      },
      {
        title: "Matching names",
        paragraphs: [
          "eDriving can hide driver names behind codes. If names show as codes or Unknown, import your Mentor name list or driver list once, and MetrixIQ will remember who is who for every later import."
        ]
      },
      {
        title: "Where you will see it",
        bullets: [
          "Mentor: each driver's score and the events behind it, lowest first.",
          "CHECK eMentor: a quick daily check of who drove yesterday and who has no trip.",
          "Driver Scorecards: the weekly FICO next to the other metrics."
        ]
      }
    ]
  },

  "import-driver-list-transporter-ids": {
    slug: "import-driver-list-transporter-ids",
    path: "/resources/import-driver-list-transporter-ids",
    kind: "import-guide",
    title: "How to Import Your Driver List (Transporter IDs and Names)",
    // Shorter title for search results (Google cuts titles after ~60 characters).
    seoTitle: "Import Your Driver List with Transporter IDs",
    description:
      "Import a simple Excel or CSV list of Transporter IDs and driver names so every Amazon report in MetrixIQ shows real names instead of IDs.",
    eyebrow: "IMPORT GUIDE",
    h1: "How to import your driver list once, so every report shows names.",
    intro:
      "Amazon reports identify drivers by Transporter ID. A one-off driver list tells MetrixIQ the name behind each ID, and new starters can be added at any time.",
    readingTime: "2 min read",
    updated: "16 December 2026",
    isoDate: "2026-12-16",
    relatedSolution: "/fleet-data-analytics",
    relatedSolutionLabel: "Fleet Data Analytics",
    sections: [
      {
        title: "Step 1: prepare the list",
        steps: [
          "Use an Excel or CSV file with one row per driver.",
          "Add a column called Transporter ID and a column with the driver's name (Name, or First Name and Last Name).",
          "Optional: add a Station column if you run more than one station.",
          "Save it with a clear name such as Driver_Master.xlsx."
        ]
      },
      {
        title: "Step 2: import it",
        steps: [
          "Open Import Center from the main menu.",
          "Drag the file in, or press Add files.",
          "Press Analyse queue, then Save approved files."
        ]
      },
      {
        title: "Keeping it up to date",
        bullets: [
          "Import the list again when new drivers start; existing names are kept.",
          "Drivers still without a name after an import are listed on the Data Quality page, where you can match them by hand."
        ]
      }
    ]
  },

  // ---- Articles for UK Amazon Delivery Service Partners ----

  "amazon-dsp-scorecard-explained": {
    slug: "amazon-dsp-scorecard-explained",
    path: "/resources/amazon-dsp-scorecard-explained",
    kind: "dsp-article",
    title: "Amazon DSP Scorecard Explained: Metrics, Tiers and What Moves Them",
    // Shorter title for search results (Google cuts titles after ~60 characters).
    seoTitle: "Amazon DSP Scorecard Explained: Metrics and Tiers",
    description:
      "A plain-English guide for UK Amazon DSP owners and managers to the weekly scorecard: DCR, DSC, LoR, POD, CC, CDF, FICO and the Fantastic to Poor tiers.",
    eyebrow: "AMAZON DSP GUIDE",
    h1: "The Amazon DSP scorecard explained, metric by metric.",
    intro:
      "Every week the DSP scorecard decides your standing and, with it, your incentives and route allocation. This guide explains what each metric measures, how the tiers work and where managers usually win or lose points.",
    readingTime: "7 min read",
    updated: "16 December 2026",
    isoDate: "2026-12-16",
    relatedSolution: "/driver-performance-scorecards",
    relatedSolutionLabel: "Driver Performance Scorecards",
    sections: [
      {
        title: "How the scorecard is built",
        paragraphs: [
          "The scorecard combines safety, delivery quality and customer experience into one overall score for the station, and gives each driver their own score and tier. The tiers run from Fantastic Plus and Fantastic, through Great and Fair, down to Poor.",
          "Amazon publishes the targets for each tier on the scorecard itself and adjusts them from time to time, so always read the current week's targets rather than last quarter's. The structure, however, stays the same: a few metrics carry most of the weight, and a small number of drivers usually cause most of the lost points."
        ]
      },
      {
        title: "Safety: FICO and driving behaviour",
        paragraphs: [
          "The safety part comes from the telematics app (eDriving Mentor in the UK). The FICO-style safe driving score summarises acceleration, braking, cornering, speeding and phone distraction. Daily Mentor scores are the earliest warning you get: a driver who drops for three days in a row will show on the weekly scorecard."
        ]
      },
      {
        title: "Delivery quality: DCR, DSC and LoR",
        bullets: [
          "DCR (Delivery Completion Rate): the share of parcels delivered rather than returned. Missed time windows, access problems and late dispatch all pull it down.",
          "DSC DPMO (Delivery Success Conditions): defects per million parcels for deliveries that were marked delivered but went wrong, such as a customer reporting the parcel was not received. It replaced the older DNR measure for most DSPs.",
          "LoR DPMO (Lost on Road): parcels lost between the station and the customer. A single lost bag can cost a lot here, so end-of-route checks matter."
        ]
      },
      {
        title: "Compliance: POD and CC",
        bullets: [
          "POD (Photo on Delivery): the share of delivery photos accepted. Rejections are usually blurry photos, the parcel not visible or the photo taken too close.",
          "CC (Contact Compliance): whether the driver contacted the customer when the delivery required it, for example a notify-of-arrival message."
        ]
      },
      {
        title: "Customer experience: CDF and CE",
        bullets: [
          "CDF DPMO (Customer Delivery Feedback): negative feedback from customers per million deliveries, such as parcel left in the wrong place or driver did not follow instructions.",
          "CE (Customer Escalations): serious complaints escalated by customers. Few in number, but each one matters."
        ]
      },
      {
        title: "Where to focus first",
        paragraphs: [
          "Sort drivers by each metric, worst first, and look for overlap. In most stations the same handful of drivers sit at the bottom of two or three metrics. A short, specific conversation with those drivers, backed by their own numbers, moves the station score faster than a general reminder to everyone.",
          "Keep at least four to eight weeks of history. One bad week is noise; three bad weeks in a row is a pattern worth a formal coaching record."
        ]
      }
    ]
  },

  "reduce-cdf-dpmo-amazon-dsp": {
    slug: "reduce-cdf-dpmo-amazon-dsp",
    path: "/resources/reduce-cdf-dpmo-amazon-dsp",
    kind: "dsp-article",
    title: "How to Reduce CDF DPMO: A Practical Plan for Amazon DSPs",
    // Shorter title for search results (Google cuts titles after ~60 characters).
    seoTitle: "How to Reduce CDF DPMO at an Amazon DSP",
    description:
      "Practical steps UK Amazon DSPs can take to cut Customer Delivery Feedback (CDF) DPMO: find repeat drivers and postcodes, brief routes and follow up weekly.",
    eyebrow: "AMAZON DSP GUIDE",
    h1: "How to reduce CDF DPMO without nagging every driver.",
    intro:
      "Customer Delivery Feedback is one of the hardest scorecard metrics to control, because it comes from customers. But the feedback is rarely random: it clusters on a few drivers, a few habits and a few streets.",
    readingTime: "6 min read",
    updated: "16 December 2026",
    isoDate: "2026-12-16",
    relatedSolution: "/driver-coaching-software",
    relatedSolutionLabel: "Driver Coaching Software",
    sections: [
      {
        title: "Read the comments, not just the number",
        paragraphs: [
          "CDF DPMO tells you how much feedback you received; the CDF report tells you why. Group the comments by type: left in an unsafe place, did not follow delivery instructions, driver was unprofessional, parcel damaged, not delivered to the door. Each type needs a different fix."
        ]
      },
      {
        title: "Find the repeat drivers",
        paragraphs: [
          "Rank drivers by CDF over the last four weeks, not just last week. Drivers with feedback in three or four of those weeks need a one-to-one conversation with their own examples. Drivers with a single comment usually need nothing more than a quick mention."
        ]
      },
      {
        title: "Find the repeat postcodes",
        paragraphs: [
          "Map the feedback by postcode. Flats with shared entrances, rural addresses without clear safe places and streets with strict customer notes produce feedback week after week. Brief the drivers who cover those routes before they go out, and add notes to the route if you can."
        ]
      },
      {
        title: "Fix the habits behind the feedback",
        bullets: [
          "Read the customer notes on every stop, especially safe-place and neighbour instructions.",
          "Never leave parcels in view of the street or in the rain.",
          "Take a clear POD photo that shows the parcel and the door, so disputes can be checked.",
          "Knock or ring and wait before choosing a safe place.",
          "Be polite and visible: customers remember how they were treated as much as where the parcel was left."
        ]
      },
      {
        title: "Follow up every week",
        paragraphs: [
          "Share a short weekly message: the station's CDF against the target, the three most common reasons and what to do about each. Tag only the drivers who need to act. Then check next week's report and close the loop, so drivers see that the feedback is read and that improvement is noticed."
        ]
      }
    ]
  },

  "reduce-dsc-dnr-concessions-amazon-dsp": {
    slug: "reduce-dsc-dnr-concessions-amazon-dsp",
    path: "/resources/reduce-dsc-dnr-concessions-amazon-dsp",
    kind: "dsp-article",
    title: "How to Reduce DNR Concessions and DSC DPMO at Your DSP",
    // Shorter title for search results (Google cuts titles after ~60 characters).
    seoTitle: "How to Reduce DNR Concessions and DSC DPMO",
    description:
      "How UK Amazon DSP managers can cut 'delivered not received' concessions and DSC DPMO: safer drop-offs, better POD, fast DNR investigations and postcode briefings.",
    eyebrow: "AMAZON DSP GUIDE",
    h1: "How to reduce DNR concessions and improve DSC.",
    intro:
      "A DNR concession happens when a customer says a parcel marked delivered never arrived. Each one counts against Delivery Success Conditions (DSC), and a handful of drivers or addresses usually account for most of them.",
    readingTime: "6 min read",
    updated: "16 December 2026",
    isoDate: "2026-12-16",
    relatedSolution: "/fleet-compliance-monitoring",
    relatedSolutionLabel: "Fleet Compliance Monitoring",
    sections: [
      {
        title: "Know where the concessions come from",
        paragraphs: [
          "Look at concessions by driver and by postcode over several weeks. Repeat addresses point to access or safe-place problems; repeat drivers point to habits. A heatmap of concessions by postcode makes the pattern obvious in seconds."
        ]
      },
      {
        title: "Make every drop-off provable",
        bullets: [
          "Hand the parcel to the customer or a household member whenever possible.",
          "When using a safe place, choose one the customer asked for and that cannot be seen from the street.",
          "Take a POD photo that clearly shows the parcel in its location and a recognisable part of the property.",
          "Never mark a parcel delivered before it is actually delivered."
        ]
      },
      {
        title: "Answer DNR investigations quickly and accurately",
        paragraphs: [
          "Amazon gives DSPs a short window to respond to DNR investigations. Check each package's delivery record before answering: the drop-off method, the time and the customer notes. Flag cases where the record contradicts the report rather than guessing, because a wrong answer helps nobody."
        ]
      },
      {
        title: "Brief the routes that need it",
        paragraphs: [
          "Before dispatch, tell drivers on high-risk routes which streets or buildings produced concessions last week and what to do differently there. Two sentences at the van door prevent more concessions than a long message in the group chat."
        ]
      },
      {
        title: "Coach the repeat drivers",
        paragraphs: [
          "A driver with concessions in several weeks needs a one-to-one with their own examples and a clear rule for next week. Record the conversation so you can check the result on the next scorecard."
        ]
      }
    ]
  },

  "ementor-fico-score-coaching": {
    slug: "ementor-fico-score-coaching",
    path: "/resources/ementor-fico-score-coaching",
    kind: "dsp-article",
    title: "eMentor and FICO Scores: Coaching Safer Driving at Your DSP",
    // Shorter title for search results (Google cuts titles after ~60 characters).
    seoTitle: "eMentor FICO Scores: Coaching Safer Driving",
    description:
      "How UK Amazon DSPs can use daily eDriving Mentor scores to coach safer driving: find the events behind low scores, act early and protect the weekly FICO.",
    eyebrow: "AMAZON DSP GUIDE",
    h1: "Use daily eMentor scores to protect your weekly FICO.",
    intro:
      "The weekly safety score is built from the same telematics data you can see every day in eDriving Mentor. Managers who act on the daily data rarely get surprised by the weekly scorecard.",
    readingTime: "5 min read",
    updated: "16 December 2026",
    isoDate: "2026-12-16",
    relatedSolution: "/driver-coaching-software",
    relatedSolutionLabel: "Driver Coaching Software",
    sections: [
      {
        title: "Check yesterday's scores every morning",
        paragraphs: [
          "Export yesterday's Driver Report from eDriving Mentor and sort it lowest score first. Check who drove but has no trip recorded: a missing trip often means the app was not running, which is its own problem."
        ]
      },
      {
        title: "Look at the events, not only the score",
        bullets: [
          "Phone distraction: the most common and the easiest to fix with a clear rule.",
          "Speeding: usually a few roads on the route; tell the driver which ones.",
          "Hard braking and acceleration: often linked to rushing; check the route plan.",
          "Cornering: watch for drivers new to large vans."
        ]
      },
      {
        title: "Act within a day",
        paragraphs: [
          "A short conversation the same day, using the driver's own events, works better than a warning at the end of the week. Tag the lowest few drivers in the morning message, keep the tone firm and specific, and recognise drivers who improved."
        ]
      },
      {
        title: "Assign the training",
        paragraphs: [
          "eDriving assigns short training modules after risky events. Make completing them part of the routine and check completion weekly; unfinished training is an easy point to lose."
        ]
      },
      {
        title: "Track the trend",
        paragraphs: [
          "Keep daily history for every driver. A driver whose score falls three days in a row needs attention before the week closes; a driver who recovered after coaching deserves to hear that it was noticed."
        ]
      }
    ]
  },

  "amazon-dsp-weekly-performance-routine": {
    slug: "amazon-dsp-weekly-performance-routine",
    path: "/resources/amazon-dsp-weekly-performance-routine",
    kind: "dsp-article",
    title: "A Weekly Performance Routine for Amazon DSP Managers",
    // Shorter title for search results (Google cuts titles after ~60 characters).
    seoTitle: "Weekly Performance Routine for Amazon DSPs",
    description:
      "A simple weekly and daily routine for UK Amazon DSP managers: import the reports, find the drivers who need action, send clear feedback and record coaching.",
    eyebrow: "AMAZON DSP GUIDE",
    h1: "A weekly performance routine that fits into a busy DSP.",
    intro:
      "Most DSP managers spend hours every week copying reports into spreadsheets. A fixed routine, with the same reports in the same order, gets the important work done in a fraction of the time.",
    readingTime: "5 min read",
    updated: "16 December 2026",
    isoDate: "2026-12-16",
    relatedSolution: "/delivery-operations-software",
    relatedSolutionLabel: "Delivery Operations Software",
    sections: [
      {
        title: "Every morning (10 minutes)",
        steps: [
          "Check yesterday's eMentor scores and tag the lowest drivers.",
          "Review DNR investigations that are still open and answer the urgent ones.",
          "Brief drivers on routes with recent concessions before dispatch."
        ]
      },
      {
        title: "When the weekly scorecard arrives (30 minutes)",
        steps: [
          "Download the scorecard PDF and the weekly supplementary reports (CDF, POD, IADC, Contact Compliance) for each station.",
          "Import them together, so every page shows the same week.",
          "Check the station result against the target and note the one or two metrics that cost the most.",
          "List the drivers at the bottom of those metrics."
        ]
      },
      {
        title: "Feedback and coaching (30 minutes)",
        steps: [
          "Send the team a short message: the result, the main concern and what to do about it.",
          "Recognise the top performers by name.",
          "Hold short one-to-ones with the repeat drivers, using their own numbers.",
          "Record each conversation so next week's check is quick."
        ]
      },
      {
        title: "Once a month",
        bullets: [
          "Compare the last four weeks for each station: which metrics improved and which did not.",
          "Check that coached drivers actually improved; change the approach for those who did not.",
          "Update your driver list with new starters and leavers."
        ]
      },
      {
        title: "Why a routine works",
        paragraphs: [
          "Drivers respond to consistency. When feedback arrives at the same time every week, is based on their own numbers and is followed up, performance improves without constant chasing. The routine also makes it easy for another manager to cover when you are away."
        ]
      }
    ]
  },

  "what-is-dpmo-amazon-dsp": {
    slug: "what-is-dpmo-amazon-dsp",
    path: "/resources/what-is-dpmo-amazon-dsp",
    kind: "dsp-article",
    title: "What Is DPMO? The Number Behind DSC, CDF and LoR Explained",
    seoTitle: "What Is DPMO on the Amazon DSP Scorecard?",
    description:
      "DPMO means defects per million opportunities. How to work it out for CDF, DSC and LoR, why one parcel moves a driver so much, and how to read it fairly.",
    eyebrow: "AMAZON DSP GUIDE",
    h1: "What DPMO means, and how to work it out.",
    intro:
      "DPMO stands for defects per million opportunities. On a DSP scorecard it turns a handful of problem parcels into a number you can compare between drivers, stations and weeks, whatever their volume. Lower is better.",
    readingTime: "5 min read",
    updated: "1 January 2027",
    isoDate: "2027-01-01",
    relatedSolution: "/driver-performance-scorecards",
    relatedSolutionLabel: "Driver Performance Scorecards",
    sections: [
      {
        title: "The sum",
        paragraphs: [
          "Divide the number of defects by the number of parcels delivered, then multiply by one million.",
          "For example, a driver delivers 1,200 parcels in a week and gets two pieces of negative feedback. Two divided by 1,200, times 1,000,000, is a DPMO of about 1,667."
        ]
      },
      {
        title: "Which scorecard metrics use it",
        bullets: [
          "CDF DPMO: negative customer delivery feedback per million deliveries.",
          "DSC DPMO: parcels marked delivered that went wrong, such as a customer saying theirs never arrived.",
          "LoR DPMO: parcels lost on the road."
        ]
      },
      {
        title: "What one parcel does to a driver",
        paragraphs: [
          "The fewer parcels someone delivers, the harder one defect hits. These are the same single mistake at different volumes:"
        ],
        bullets: [
          "300 parcels in the week: about 3,333 DPMO.",
          "600 parcels: about 1,667.",
          "1,200 parcels: about 833.",
          "20,000 parcels, a whole station: 50."
        ]
      },
      {
        title: "How to read it fairly",
        paragraphs: [
          "Look at the count next to the DPMO. A part-time driver with one defect can look worse than a full-time driver with three, and the second one is the person who needs the conversation.",
          "Use four weeks together rather than one. Add up the defects, add up the parcels, then do the sum. Never average the weekly DPMO figures, because a quiet week would count as much as a busy one."
        ]
      },
      {
        title: "How many defects you can afford",
        paragraphs: [
          "Turn the sum around to see your room for the week. Take the target from the current scorecard, multiply by the parcels you expect to deliver, and divide by one million.",
          "If a target were 1,000 DPMO and the station delivered 25,000 parcels, the limit would be 25 defects across the whole team. That number is easier to brief than a DPMO figure. Amazon changes the targets, so always use the ones on this week's scorecard."
        ]
      },
      {
        title: "What to do with it on Monday",
        steps: [
          "Sort drivers by the number of defects over four weeks, then by DPMO.",
          "Read the parcels behind the top five. Look for the same street, the same habit or the same kind of property.",
          "Speak to those drivers with their own examples.",
          "Check the same list next week."
        ]
      }
    ]
  },

  "dsp-driver-coaching-conversation": {
    slug: "dsp-driver-coaching-conversation",
    path: "/resources/dsp-driver-coaching-conversation",
    kind: "dsp-article",
    title: "How to Run a Driver Coaching Conversation: Script and Record",
    seoTitle: "DSP Driver Coaching: Conversation Script and Record",
    description:
      "A ten-minute coaching conversation for DSP managers: what to prepare, what to say, example wording for CDF, DSC and eMentor, and what to write down after.",
    eyebrow: "AMAZON DSP GUIDE",
    h1: "A ten-minute driver coaching conversation, with the words to use.",
    intro:
      "Most coaching fails because it's vague. 'Your numbers are down' gives a driver nothing to do differently. This is a short conversation built on one metric, two real examples and one change for next week.",
    readingTime: "6 min read",
    updated: "1 January 2027",
    isoDate: "2027-01-01",
    relatedSolution: "/driver-coaching-software",
    relatedSolutionLabel: "Driver Coaching Software",
    sections: [
      {
        title: "Before you start",
        steps: [
          "Pick one metric. If three are poor, choose the one with the clearest cause.",
          "Find two real examples from the last two weeks, with the date and the street.",
          "Check the route. A new area, a late dispatch or a broken van may explain it.",
          "Look up what you agreed last time."
        ]
      },
      {
        title: "The conversation",
        steps: [
          "Say what's good first, and mean it: 'You finished every route this week.'",
          "Name the one thing: 'I want to talk about customer feedback. You had four comments in two weeks.'",
          "Show the examples and ask: 'Talk me through this one. What happened?'",
          "Listen. You'll often hear something the report can't show.",
          "Agree one change: 'For the next week, read the customer note before you leave the van.'",
          "Say when you'll look again: 'We'll check it together next Wednesday.'"
        ]
      },
      {
        title: "Example wording by metric",
        bullets: [
          "CDF: 'Three of these say the parcel was left in view of the street. Where could it have gone instead?'",
          "DSC: 'The customer says it never arrived. Your photo shows the parcel but not the door. Next time, get the door in the picture.'",
          "POD: 'These five were rejected because they're too close. Take one step back.'",
          "eMentor: 'Your score dropped on Tuesday and Wednesday, and it was phone distraction both times. Where does your phone sit when you drive?'"
        ]
      },
      {
        title: "What to avoid",
        bullets: [
          "Coaching in front of other drivers or in the group chat.",
          "Comparing one driver with another by name.",
          "Bringing up six problems at once.",
          "Threatening. If it becomes a formal matter, follow your company's process and get advice first."
        ]
      },
      {
        title: "What to write down",
        bullets: [
          "The date, the driver and who spoke to them.",
          "The metric, and the number on the day.",
          "The two examples you showed.",
          "What the driver said caused it.",
          "The one change you agreed, and the date you'll check."
        ]
      },
      {
        title: "Close the loop",
        paragraphs: [
          "Look at the same number on the day you promised. If it improved, tell them, because that's the part managers forget. If it didn't, ask what got in the way before you repeat the same advice. Two or three short conversations with a record are worth far more than one long one nobody remembers."
        ]
      }
    ]
  }
};

export const RESOURCE_LIST = Object.values(RESOURCE_ARTICLES);
export const IMPORT_GUIDE_LIST = RESOURCE_LIST.filter((article) => article.kind === "import-guide");
export const DSP_ARTICLE_LIST = RESOURCE_LIST.filter((article) => article.kind === "dsp-article");
export const GENERAL_RESOURCE_LIST = RESOURCE_LIST.filter((article) => !article.kind);

export function buildArticleSchemas(article) {
  const faq = resourceFaqSchema(article, SITE_URL);
  return [...buildArticleBaseSchemas(article), ...(faq ? [faq] : [])];
}

function buildArticleBaseSchemas(article) {
  const url = `${SITE_URL}${article.path}`;
  const isoDate = article.isoDate || "2026-09-28";

  return [
    {
      "@context": "https://schema.org",
      "@type": "Article",
      "@id": `${url}#article`,
      headline: article.h1,
      description: article.description,
      datePublished: isoDate,
      dateModified: isoDate,
      mainEntityOfPage: url,
      author: { "@id": `${SITE_URL}/#organization` },
      publisher: { "@id": `${SITE_URL}/#organization` },
      image: `${SITE_URL}/opengraph-image`
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      "@id": `${url}#breadcrumb`,
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Home", item: SITE_URL },
        { "@type": "ListItem", position: 2, name: "Resources", item: `${SITE_URL}/resources` },
        { "@type": "ListItem", position: 3, name: article.title, item: url }
      ]
    }
  ];
}

export function resourceHubSchema() {
  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    "@id": `${SITE_URL}/resources#collection`,
    url: `${SITE_URL}/resources`,
    name: `Resources | ${SITE_NAME}`,
    description:
      "Practical guides for delivery operations covering driver performance, scorecards, KPIs, compliance, coaching and data quality.",
    isPartOf: { "@id": `${SITE_URL}/#website` }
  };
}
