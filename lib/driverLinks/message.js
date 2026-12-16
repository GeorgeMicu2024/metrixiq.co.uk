// The text sent with the link (WhatsApp, SMS, copy).
export function driverLinkMessage(name, url) {
  const first = String(name || "").trim().split(/\s+/)[0] || "there";
  return [
    `Hi ${first} 👋`,
    "",
    "Here you can view your scorecards: your weekly score, what went well and what you can improve, week by week. Open the CE tab to see your customer escalations.",
    "",
    `👉 ${url}`,
    "",
    "The link is private to you and works for 24 hours. You can change the language at the top of the page.",
    "",
    "Thank you for your hard work! 🚚",
  ].join("\n");
}

