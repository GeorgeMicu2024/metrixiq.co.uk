// Questions DSP managers ask about each guide. Shown at the end of the guide
// and published as FAQPage structured data. Answers stay factual: what the
// Amazon reports contain and what MetrixIQ does with them.

export const RESOURCE_EXTRA_SECTIONS = {
  "import-amazon-dwc-iadc-report": [
    {
      title: "Common problems",
      bullets: [
        "The file was opened and saved again from a browser or Excel. Download it again from the portal and import the original HTML file.",
        "Drivers show without a name. The report lists Transporter IDs; import your driver list once and the names are filled in.",
        "The week looks empty after import. Check the station chosen in MetrixIQ: the report belongs to the station you downloaded it for.",
      ],
    },
  ],
  "import-amazon-pod-report": [
    {
      title: "Common problems",
      bullets: [
        "Only some drivers appear. The POD report lists the drivers who had deliveries that needed a photo that week; drivers without such deliveries are not in it.",
        "The rejection reasons look short. Amazon groups rejected photos by reason (for example blurry photo, no parcel in the photo, parcel too close); MetrixIQ keeps the same reasons so you can coach the exact habit.",
        "You imported the wrong week. Use Import history to roll the file back, then import the right week.",
      ],
    },
  ],
  "import-amazon-contact-compliance-report": [
    {
      title: "Common problems",
      bullets: [
        "A driver has a low CC with few deliveries. With a small number of parcels that need a contact, one missed call or text moves the percentage a lot; look at the count as well as the rate.",
        "The report was renamed. Keep the file name from the portal: it carries the station and the week MetrixIQ uses to file the data.",
        "Contact Compliance is not on the driver scorecard yet. Import the weekly DSP scorecard for the same week; CC from both reports is shown together.",
      ],
    },
  ],
  "import-ementor-driver-report": [
    {
      title: "Common problems",
      bullets: [
        "Names do not match the driver list. eDriving accounts are often set up with a short name or a different spelling. Import your Mentor name list or driver list once and MetrixIQ remembers who is who for later imports.",
        "The weekly FICO does not appear on the scorecard. Import the weekly report with the weekly option and the right week, not as a daily file.",
        "Some drivers have no score. A driver with no trips logged in Mentor that day or week has no FICO; this is a missing score, not a zero.",
      ],
    },
  ],
  "import-driver-list-transporter-ids": [
    {
      title: "Common problems",
      bullets: [
        "The same driver appears twice. Two rows with different Transporter IDs are two different Amazon accounts; check which one Amazon uses before merging them.",
        "New starters show only an ID. Add them to the list when they start, or import the list again: existing drivers are kept and the new ones are added.",
        "A driver works at two stations. Give them one home station and add the second station on the Drivers page, so each station's scorecard shows them.",
      ],
    },
  ],
  "import-amazon-dsp-weekly-scorecard": [
    {
      title: "What the scorecard PDF contains",
      bullets: [
        "The station result: overall score, standing and the station-level metrics for safety, delivery quality, compliance and customer feedback.",
        "One row per driver, identified by Transporter ID, with the delivered parcels and each driver metric for the week.",
        "It does not include DNR concessions per driver or the eDriving FICO score. Import the concessions export and the eMentor report for the same week to complete each driver's scorecard.",
      ],
    },
  ],
};

export const RESOURCE_FAQS = {
  "import-amazon-reports-overview": [
    ["Which reports do I need to start?", "Start with the weekly DSP scorecard PDF for each station. It gives every driver's metrics for the week. Then add the CDF report, the POD report and the eMentor report to see the reasons behind the numbers and who needs coaching."],
    ["How long does the weekly import take?", "Once the files are downloaded, importing a station's weekly reports usually takes a few minutes: add the files, press Analyse queue, check the station and the number of drivers, then save."],
    ["Do I need to change the files before importing?", "No. Import the files exactly as the Amazon Logistics portal and eDriving give them. Renaming or re-saving a file can remove the station and week MetrixIQ reads from it."],
  ],
  "import-amazon-dsp-weekly-scorecard": [
    ["When is the weekly DSP scorecard published?", "Amazon usually publishes it a few days after the week ends. Import it as soon as it appears; each week is stored separately, so the weeks you imported before stay as they were."],
    ["Why are some drivers shown without a name?", "The scorecard lists drivers by Transporter ID. When MetrixIQ does not know the name behind an ID yet, it shows the ID. Import your driver list once and new starters as they join, so every ID has a name."],
    ["Does the scorecard include concessions or FICO?", "No. The PDF carries the delivery quality metrics. FICO comes from the eDriving eMentor report and DNR concessions from the Delivery Associates concessions export. Import both for the same week to complete each driver's scorecard."],
    ["Can I import several stations at once?", "Yes. Add the PDFs for all your stations in one go; MetrixIQ reads the station and week from each file. Check the list after Analyse queue before saving."],
  ],
  "import-amazon-cdf-report": [
    ["What is CDF DPMO?", "Customer Delivery Feedback DPMO is the number of negative customer feedback comments per million parcels delivered. A driver with 2 negative comments on 400 parcels has a CDF DPMO of 5,000."],
    ["How often should I import the CDF report?", "Every week, for every station, together with the scorecard. Feedback is easiest to coach while the driver still remembers the route and the customer."],
    ["Is every negative comment a DNR concession?", "No. CDF also counts comments about following delivery instructions, the condition of the parcel and the driver's behaviour. DNR concessions are the parcels the customer says never arrived."],
  ],
  "import-amazon-dwc-iadc-report": [
    ["What does the DWC-IADC report show?", "How closely each driver follows the in-app delivery workflow, week by week and day by day, so you can see whether a problem is a one-off or a habit."],
    ["Do I need a separate file for each day?", "No. The same file holds the weekly summary and the daily breakdown, and MetrixIQ reads both."],
    ["Who should I coach first?", "Drivers who miss the workflow on several days in the week. A single bad day is often a route problem; a pattern is a habit to coach."],
  ],
  "import-amazon-pod-report": [
    ["What counts as a good delivery photo?", "A clear photo that shows the parcel at the place it was left, in focus and well lit, so the customer can find it. Photos that are blurry, too close, too dark or without the parcel are rejected."],
    ["How is POD scored on the scorecard?", "POD is the share of accepted delivery photos out of all deliveries that needed a photo. A handful of rejected photos can move a driver from full points to fewer points, so coach the reasons, not just the rate."],
    ["How quickly should I act on rejected photos?", "Within a day or two. Show the driver their rejected photos and the reason; most POD problems are fixed by one clear example."],
  ],
  "import-amazon-contact-compliance-report": [
    ["What is Contact Compliance?", "The share of parcels that needed a call or text where the driver contacted the customer through the delivery app, including parcels not delivered because of Unable to Access, Unable to Locate or No Safe Location."],
    ["Why does Contact Compliance matter?", "It is one of the scorecard metrics and it protects the DSP when a parcel comes back: a missing call or text before returning a parcel counts against the driver and the station."],
    ["What should drivers do to get full points?", "Call and text from the app at the address before marking a parcel undeliverable, and wait for the timer to finish before returning it."],
  ],
  "import-ementor-driver-report": [
    ["What is the eMentor FICO score?", "The eDriving Mentor FICO Safe Driving Score rates how safely a driver drives, from 100 to 850, using braking, acceleration, cornering, speeding and phone distraction. Higher is better."],
    ["Should I import daily or weekly reports?", "Both, for different jobs. Daily reports let you coach yesterday's driving this morning. The weekly report gives the FICO that matches the weekly scorecard."],
    ["Why does a driver have no FICO this week?", "Usually because the driver did not log in to the Mentor app on their routes, so no trips were scored. Ask drivers to log in on every route."],
  ],
  "import-driver-list-transporter-ids": [
    ["What is a Transporter ID?", "The ID Amazon gives each delivery associate. Amazon reports identify drivers by this ID, so linking each ID to a name once lets every report show the right driver."],
    ["Where do I find my drivers' Transporter IDs?", "In the Amazon Logistics portal, in the list of your delivery associates. Export or copy the list with the names and Transporter IDs."],
    ["Do I need to import the list every week?", "No. Import it once, then import it again or add drivers when new starters join; existing names are kept. Drivers still without a name are listed on the Data Quality page."],
  ],
  "amazon-dsp-scorecard-explained": [
    ["What are the Amazon DSP scorecard tiers?", "Fantastic Plus, Fantastic, Great, Fair and Poor. The station's standing comes from its weekly score, and it affects incentives and route allocation."],
    ["Which metrics make up a driver's score?", "The driver scorecard covers safe driving (eDriving FICO), Delivery Completion Rate (DCR), Delivery Success Conditions (DSC DPMO), Lost on Road (LoR), Photo on Delivery (POD), Contact Compliance (CC), Customer Delivery Feedback (CDF DPMO), Customer Escalations (CE) and Pickup Success Behaviours (PSB)."],
    ["Why do customer escalations appear weeks later?", "Only confirmed escalations count, and they are counted four weeks after the delivery, once any appeal is closed. Week 45's scorecard counts what happened in Week 41."],
    ["Where do most DSPs lose points?", "Usually on customer feedback (CDF), delivery success conditions (DSC) and safe driving. These depend on a few drivers and a few habits, which is why a driver-by-driver view matters more than the station average."],
  ],
  "reduce-cdf-dpmo-amazon-dsp": [
    ["What is a good CDF DPMO?", "Lower is better. Amazon sets the target for Fantastic on the scorecard; the fastest way to get there is to find the few drivers and streets that cause most of the negative feedback."],
    ["How long does it take to bring CDF down?", "Feedback arrives after the delivery, so changes show over two to four weeks. Coach this week's repeat drivers and check their feedback each week after."],
    ["Should I share the comments with drivers?", "Yes, without the customer's personal details. A real comment is far more convincing than a number, and it tells the driver exactly what to change."],
  ],
  "reduce-dsc-dnr-concessions-amazon-dsp": [
    ["What is DSC DPMO?", "Delivery Success Conditions DPMO counts parcels the customer says they did not receive, per million delivered, when the delivery was made in a risky way: handed to someone else, left with a neighbour, put in a mailbox, left far from the address or without a photo, or against the customer's notes."],
    ["What is a DNR concession?", "A Delivered Not Received concession is a refund or replacement Amazon gives when a customer says a parcel marked delivered never arrived. Repeated concessions on one driver or address are the first thing to investigate."],
    ["What stops most DNR concessions?", "Scanning at the door, delivering to the exact address, following the delivery notes and taking a clear photo that shows where the parcel was left."],
  ],
  "ementor-fico-score-coaching": [
    ["What FICO score should drivers aim for?", "As high as possible on the 100–850 scale. Each point band on the scorecard is worth more points, so moving a driver from the high 700s to the 800s makes a visible difference to the station score."],
    ["Which events lower the FICO score most?", "Phone distraction, speeding, harsh braking, harsh acceleration and sharp cornering. Look at which event a driver repeats and coach that one."],
    ["How often should I check eMentor?", "Every morning for the day before. Acting within a day keeps the weekly FICO from being a surprise."],
  ],
  "amazon-dsp-weekly-performance-routine": [
    ["How much time does a weekly performance routine take?", "About an hour a week once the reports are imported: half an hour on the scorecard and half an hour on feedback and coaching, plus a few minutes each morning."],
    ["Who should run the routine?", "The station or operations manager who sees the drivers every day, so coaching happens face to face and quickly."],
    ["What should I share with the drivers?", "Each driver's own score and the one or two things to change this week. Ranked team results motivate many drivers; keep personal details private."],
  ],
};

// FAQPage structured data for a guide, or null when it has no questions.
export function resourceFaqSchema(article, siteUrl) {
  const faqs = RESOURCE_FAQS[article.slug];
  if (!faqs?.length) return null;
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    "@id": `${siteUrl}${article.path}#faq`,
    mainEntity: faqs.map(([question, answer]) => ({
      "@type": "Question",
      name: question,
      acceptedAnswer: { "@type": "Answer", text: answer },
    })),
  };
}
