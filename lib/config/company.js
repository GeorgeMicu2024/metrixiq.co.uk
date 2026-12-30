// Who runs MetrixIQ, shown in the Privacy Policy and Terms. The website footer
// only says MGIQ. No limited company is registered yet (confirmed 30 December
// 2026), so never name one here until it is on the Companies House register.
// Empty values are left out of the text.
export const COMPANY = Object.freeze({
  operator: "George Micu",
  address: "", // e.g. "1 Example Street, Leeds, LS1 2AB"
  icoNumber: "", // ICO data protection registration, e.g. "ZB123456"
});

// "MetrixIQ is run by George Micu, a sole trader. Address: …. ICO registration: …. MetrixIQ is part of MGIQ, a brand name and not a registered company."
export function companyLegalLine(company = COMPANY) {
  let text = "MetrixIQ is run by " + company.operator + ", a sole trader.";
  if (company.address) text += " Address: " + company.address + ".";
  if (company.icoNumber) text += " ICO registration: " + company.icoNumber + ".";
  return text + " It is part of MGIQ, which is a brand name and not a registered company.";
}
