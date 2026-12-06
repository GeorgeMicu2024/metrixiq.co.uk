import test from "node:test";
import assert from "node:assert/strict";
import {isPublicAnalyticsPath,analyticsLocation,analyticsReferrer,canTrackPublicPage,PUBLIC_ANALYTICS_PATH_PATTERN} from "../lib/analytics/publicAnalyticsScope.js";
test("public-only path filter rejects authentication, workspace, driver, unknown and query paths",()=>{
  const pattern=new RegExp(PUBLIC_ANALYTICS_PATH_PATTERN);
  for(const path of ["/","/pricing","/resources/example","/use-cases/delivery","/about/"]){assert.equal(isPublicAnalyticsPath(path),true,path);assert.equal(pattern.test(path),true,path);}
  for(const path of ["/app","/app/finance","/auth/callback","/login","/d/secret","/api/admin","/resources/a/b","/unknown","/pricing?email=test","/resources/../app"]){assert.equal(isPublicAnalyticsPath(path),false,path);assert.equal(pattern.test(path),false,path);}
});
test("tracking is only consented production marketing traffic",()=>{
  const loc=new URL("https://metrixiq.co.uk/pricing?token=secret");
  assert.equal(canTrackPublicPage(loc,"metrixiq_analytics_consent=accepted"),true);
  assert.equal(canTrackPublicPage(loc,"metrixiq_analytics_consent=rejected"),false);
  assert.equal(canTrackPublicPage(new URL("https://metrixiq.co.uk/app"),"metrixiq_analytics_consent=accepted"),false);
  assert.equal(canTrackPublicPage(new URL("https://preview.vercel.app/"),"metrixiq_analytics_consent=accepted"),false);
  assert.equal(analyticsLocation(loc.origin,loc.pathname),"https://metrixiq.co.uk/pricing");
  assert.equal(analyticsReferrer("https://metrixiq.co.uk/d/private-token",loc.origin),"");
  assert.equal(analyticsReferrer("https://example.com/private?q=secret",loc.origin),"https://example.com/");
});
