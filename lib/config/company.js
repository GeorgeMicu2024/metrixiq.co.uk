// Legal details of the company behind MetrixIQ, shown in the website footer,
// Privacy Policy and Terms. Fill in the empty ones when known; empty values
// are simply left out of the text.
export const COMPANY = Object.freeze({
  legalName: "Metrixiq Limited",
  companyNumber: "", // Companies House number, e.g. "12345678"
  registeredIn: "England and Wales",
  registeredOffice: "", // e.g. "1 Example Street, London, AB1 2CD"
  icoNumber: "", // ICO data protection registration, e.g. "ZB123456"
});

// "MetrixIQ is a trading name of Metrixiq Limited, registered in England and Wales (company no. 12345678). Registered office: …. ICO registration: …."
export function companyLegalLine(company = COMPANY) {
  const parts = ["MetrixIQ is a trading name of " + company.legalName];
  if (company.companyNumber) parts[0] += `, registered in ${company.registeredIn} (company no. ${company.companyNumber})`;
  let text = parts[0] + ".";
  if (company.registeredOffice) text += " Registered office: " + company.registeredOffice + ".";
  if (company.icoNumber) text += " ICO registration: " + company.icoNumber + ".";
  return text;
}

// The name shared by MetrixIQ and SwitchHubIQ. A brand only, not a registered company.
export const FAMILY = Object.freeze({
  name: "MGIQ",
  sister: "SwitchHubIQ",
  sisterUrl: "https://switchhubiq.co.uk",
});
