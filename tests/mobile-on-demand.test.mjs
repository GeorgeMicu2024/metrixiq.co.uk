import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const dashboard=fs.readFileSync("components/DashboardClient.jsx","utf8");
const directory=fs.readFileSync("components/drivers/DriverDirectoryView.jsx","utf8");
const auth=fs.readFileSync("components/LandingAuth.jsx","utf8");

test("Operational views and persistence engine are loaded on demand rather than at dashboard startup",()=>{
 for(const name of ["CdfView","DriverFeedbackView","DriverDirectoryView","DriverMasterView","IadcView","PodQualityView","Dls4PodYesterday","CustomerComplianceView","MentorView","DailyConcessionsView","ConcessionsView","CoachingV3","CheckLorView","NdnrView","CheckMentorView","Driver360V2","DriverScorecardsView","SiteScorecardsView"]){
  assert.match(dashboard,new RegExp("const "+name+" = dynamic\\("));
  assert.doesNotMatch(dashboard,new RegExp("import "+name+" from"));
 }
 const imported=dashboard.slice(dashboard.indexOf("async function imported("),dashboard.indexOf("async function logout("));
 assert.match(imported,/await import\("\.\.\/lib\/data\/importWorkflow"\)/);
 assert.doesNotMatch(dashboard,/import \{ persistWorkspaceImport \} from/);
});
test("Driver directory limits rendered rows while filtering and ranking every driver",()=>{
 assert.match(directory,/const filtered = useMemo\(\(\) => \{\s*return drivers/);
 assert.match(directory,/const pageSize = 50/);
 assert.match(directory,/filtered\.slice\(first, first \+ pageSize\)/);
 assert.match(directory,/visibleDrivers\.map\(\(driver\)/);
 assert.match(directory,/setPage\(1\), \[localQuery, risk, coverage\]/);
 assert.match(directory,/aria-label="Driver directory pages"/);
 assert.match(directory,/disabled=\{currentPage===pageCount\}/);
 assert.match(directory,/onOpen\?\.\(driver\)/);
});
test("Homepage modal defers the SDK and records successful password sign-in only",()=>{
 assert.match(auth,/async function loadSupabase\(\)/);
 assert.match(auth,/await import\("\.\.\/lib\/supabase\/client"\)/);
 assert.equal((auth.match(/await loadSupabase\(\)/g)||[]).length,4);
 assert.match(auth,/async function resendConfirmation\(\)\s*\{[\s\S]*?const supabase = await loadSupabase\(\);[\s\S]*?requestSignupConfirmation\(supabase,/);
 assert.doesNotMatch(auth,/^import .*from ["'][^"']*supabase\/client["']/m);
 assert.match(auth,/signInWithPassword[\s\S]*?if \(error\) throw error;\s*try \{ sessionStorage\.setItem\("metrixiq\.signinDuration"/);
 assert.match(auth,/signInWithOAuth/);
 assert.match(auth,/resetPasswordForEmail/);
});
