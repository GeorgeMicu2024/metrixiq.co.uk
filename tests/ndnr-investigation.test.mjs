import test from "node:test";
import assert from "node:assert/strict";
import { ndnrRoute, ndnrTracking, parseNdnrReport, matchNdnrParcels, groupNdnrByRoute, isNdnrReturnScan, applyNdnrDriverAssignments, findNdnrDriverSuggestions } from "../lib/ndnr/ndnrMatching.mjs";
import { buildNdnrExportSvg } from "../lib/ndnr/ndnrPngExport.mjs";
import { NAV_GROUPS } from "../components/dashboard/navigation.js";

const slackText = `📦 NDNR Report — DCSL
Generated:: 07/11/2026 08:57 PM
NDNR Report
Please find below the Not Delivered Not Received parcels.
Total NDNR Parcels: 12
Route: CA__A174 (8 parcels)
• UK5000001001
• UK5000001002
• UK5000001003
• UK5000001004
• UK5000001005
• UK5000001006
• UK5000001007
• UK5000001008
Route: CA__A201 (4 parcels)
• UK5000001009
• UK5000001010
• UK5000001011
• UK5000001012
Today
This message is not a parcel.`;

const csvRow = (tracking, route, name, status = "Returned to station", scan = "2026-11-07 22:01:00") => ({
  "Scannable Id": tracking, "Route Code": route, "Transporter Name": name,
  "Package Status": status, "Time of last scan": scan, "Transporter Id": "AEXAMPLE1234",
});

test("NDNR screenshot parser extracts all UK IDs by route without Slack UI noise", () => {
  const report = parseNdnrReport(slackText);
  assert.equal(report.parcels.length, 12);
  assert.equal(report.generatedDate, "07/11/2026");
  assert.deepEqual(report.warnings, []);
  assert.equal(report.parcels.filter(item => item.report_route === "CA_A174").length, 8);
  assert.equal(report.parcels.filter(item => item.report_route === "CA_A201").length, 4);
  assert.equal(ndnrRoute("CA__A174"), "CA_A174");
  assert.equal(ndnrTracking("UK5O00001001"), "UK5000001001");
});

test("NDNR marks Amazon Returned to station + scan time as confirmed", () => {
  const report = parseNdnrReport(slackText);
  const packageRows = report.parcels.map(item => csvRow(item.tracking_id, item.report_route, item.report_route === "CA_A174" ? "Sample Route Driver" : "Sample Second Driver"));
  // One unassigned parcel: only the route driver is inferred, never silently assumed.
  packageRows[9]["Transporter Name"] = "";
  const matched = matchNdnrParcels(report, packageRows);
  assert.equal(matched.length, 12);
  assert.equal(matched.filter(item => item.state === "returned").length, 12);
  assert.equal(matched.find(item => item.tracking_id === "UK5000001010").driver_name, "Sample Second Driver");
  assert.equal(matched.find(item => item.tracking_id === "UK5000001010").driver_inferred, true);
  assert.deepEqual(groupNdnrByRoute(matched).map(group => [group.route, group.parcels.length]), [["CA_A174", 8], ["CA_A201", 4]]);
});

test("NDNR requires timestamp and latest status; no earlier RTS false positives", () => {
  const report = parseNdnrReport("Route: CA__A174 (3 parcels)\nUK5000001001\nUK5000001002\nUK5000001003");
  const packageRows = [
    csvRow("UK5000001001", "CA_A174", "One"),
    csvRow("UK5000001002", "CA_A174", "One", "Returned to station", ""),
    csvRow("UK5000001003", "CA_A174", "One", "Returned to station", "2026-11-07 18:00:00"),
    csvRow("UK5000001003", "CA_A174", "One", "Out for delivery", "2026-11-07 20:00:00"),
  ];
  const rows = matchNdnrParcels(report, packageRows);
  assert.deepEqual(rows.map(row => row.state), ["returned", "review", "awaiting"]);
  assert.equal(isNdnrReturnScan("Returned to station", ""), false);
  assert.equal(isNdnrReturnScan("Returned to station", "2026-11-07 20:00:00"), true);
});

test("NDNR export contains route groups, all parcels and escaped values", () => {
  const report = parseNdnrReport(slackText);
  const rows = matchNdnrParcels(report, report.parcels.map(item => csvRow(item.tracking_id, item.report_route, "Sample & <name>")));
  const { svg, height } = buildNdnrExportSvg(rows, { site: "DZM1", reportDate: "07/11/2026" });
  assert.ok(height > 1000);
  assert.match(svg, /NDNR  \/  RETURN STATUS/);
  assert.match(svg, /UK5000001001/);
  assert.match(svg, /UK5000001012/);
  assert.match(svg, /RTS SCANNED/);
  assert.match(svg, /Sample &amp; &lt;name&gt;/);
  assert.doesNotMatch(svg, /Sample & <name>/);
});

test("NDNR is a distinct main-menu tab immediately below CHECK LOR", () => {
  const quick = NAV_GROUPS.find(group => group.label === "MAIN").items.map(item => item[0]);
  assert.equal(quick.indexOf("ndnr"), quick.indexOf("check-lor") + 1);
  assert.equal(NAV_GROUPS.flatMap(group => group.items).filter(item => item[0] === "ndnr").length, 1);
});

test("an Amazon unassigned parcel can be named manually without changing scans or other routes", () => {
  const report = parseNdnrReport("Route: CA__A195 (1 parcel)\nUK5000001013\nRoute: CA__A196 (1 parcel)\nUK5000001014");
  const csv = [
    { "Scannable Id": "UK5000001013", "Route Code": "CA_A195", "Transporter Name": "", "Transporter Id": "unassigned", "Package Status": "Returned to station", "Time of last scan": "2026-11-08 18:32:39" },
    csvRow("UK5000001014", "CA_A196", "Sample Assigned Driver"),
  ];
  const original = matchNdnrParcels(report, csv);
  assert.equal(original[0].driver_name, "Unassigned driver");
  assert.equal(original[0].state, "returned");
  const assigned = applyNdnrDriverAssignments(original, { CA_A195: " Conrad  Example " });
  assert.equal(assigned[0].driver_name, "Conrad  Example");
  assert.equal(assigned[0].driver_assigned, true);
  assert.equal(assigned[0].state, "returned");
  assert.equal(assigned[1].driver_name, "Sample Assigned Driver");
  assert.equal(original[0].driver_name, "Unassigned driver");
  assert.equal(applyNdnrDriverAssignments(original, {})[0].driver_name, "Unassigned driver");
});

test("NDNR driver search includes cross-station Driver Master records and matches surnames", () => {
  const directory = [
    { name: "Conrad Middle Sample", site: "DLS2" },
    { name: "Connor Third J Sample", site: "DZM1" },
    { name: "Conrad Example", site: "DLS2" },
    { name: "Sample Driver Three", site: "DZM1" },
  ];
  assert.deepEqual(findNdnrDriverSuggestions(directory, "Example").map(row => row.name), ["Conrad Example"]);
  assert.ok(findNdnrDriverSuggestions(directory, "Con").some(row => row.name === "Conrad Example"));
  assert.deepEqual(findNdnrDriverSuggestions(directory, "").map(row => row.name), []);
});
