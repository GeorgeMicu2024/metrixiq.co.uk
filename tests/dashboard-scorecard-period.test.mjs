import test from "node:test";
import assert from "node:assert/strict";
import { matchesScorecardPeriod } from "../lib/dashboard/scorecardPeriod.js";

const card={site:"DZM1",year:2026,week:48};
const row={site:"DZM1",week_label:"W48",period_start:"2026-11-23",period_end:"2026-11-29"};
test("dashboard scorecard fallback is strictly site and ISO year/week scoped",()=>{
  assert.equal(matchesScorecardPeriod(row,card),true);
  assert.equal(matchesScorecardPeriod({...row,site:"DLS4"},card),false);
  assert.equal(matchesScorecardPeriod({...row,period_start:"2025-11-24",period_end:"2025-11-30"},card),false);
  assert.equal(matchesScorecardPeriod({...row,week_label:"W47"},card),false);
  assert.equal(matchesScorecardPeriod({...row,week_label:"2025-W48"},card),false);
  assert.equal(matchesScorecardPeriod({...row,period_end:"2026-12-06"},card),false);
});
test("ISO week-year follows Thursday rather than calendar year at New Year",()=>{
  assert.equal(matchesScorecardPeriod({site:"DZM1",week_label:"W53",period_start:"2026-12-28",period_end:"2027-01-03"},{site:"DZM1",year:2026,week:53}),true);
  assert.equal(matchesScorecardPeriod({site:"DZM1",week_label:"W01",period_start:"2024-12-30",period_end:"2025-01-05"},{site:"DZM1",year:2025,week:1}),true);
});
test("daily, missing-year and malformed records cannot populate weekly fallback",()=>{
  assert.equal(matchesScorecardPeriod({...row,raw_data:{metric_granularity:"daily"}},card),false);
  assert.equal(matchesScorecardPeriod({...row,week_label:"W48:2026-11-29"},card),false);
  assert.equal(matchesScorecardPeriod({site:"DZM1",week_label:"W48"},card),false);
  assert.equal(matchesScorecardPeriod({site:"DZM1",week_label:"2026-W48"},card),true);
  assert.equal(matchesScorecardPeriod({...row,period_start:"2026-02-30"},card),false);
  assert.equal(matchesScorecardPeriod({...row,site:null},card),false);
});
