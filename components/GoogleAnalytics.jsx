"use client";

import { lazy, Suspense, useEffect, useLayoutEffect, useState } from "react";
import { analyticsLocation, analyticsReferrer, canTrackPublicPage } from "../lib/analytics/publicAnalyticsScope";
import Script from "next/script";

const CONSENT_COOKIE = "metrixiq_analytics_consent";
const CONSENT_EVENT = "metrixiq:open-cookie-settings";
const WebVitalsReporter = lazy(() => import("./WebVitalsReporter"));

function readConsent() {
  if (typeof document === "undefined") return null;
  const match = document.cookie
    .split("; ")
    .find((entry) => entry.startsWith(`${CONSENT_COOKIE}=`));
  const value = match?.split("=")[1] || "";
  return value === "accepted" || value === "rejected" ? value : null;
}

function storeConsent(value) {
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie =
    `${CONSENT_COOKIE}=${value}; Path=/; Max-Age=15552000; SameSite=Lax${secure}`;
}

export default function GoogleAnalytics({ openSettingsToken = 0, pathname }) {
  const measurementId = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID;
  const validMeasurementId =
    typeof measurementId === "string" && /^G-[A-Z0-9]+$/i.test(measurementId);

  const [consent, setConsent] = useState(undefined);

  useEffect(() => {
    if (!validMeasurementId) return undefined;

    setConsent(openSettingsToken ? null : readConsent());

    const openSettings = () => setConsent(null);
    window.addEventListener(CONSENT_EVENT, openSettings);

    return () => window.removeEventListener(CONSENT_EVENT, openSettings);
  }, [validMeasurementId, openSettingsToken]);

  useLayoutEffect(() => {
    if (!validMeasurementId) return;
    const flag="ga-disable-"+measurementId;
    window[flag]=consent!=="accepted" || !canTrackPublicPage(window.location,document.cookie);
    return()=>{window[flag]=true;};
  },[validMeasurementId,measurementId,consent,pathname]);

  // Register a pre-navigation guard before the external analytics script runs.
  useEffect(()=>{
    if(!validMeasurementId)return;
    const flag="ga-disable-"+measurementId;
    const protect=next=>{try{const url=new URL(next??window.location.href,window.location.href);window[flag]=!canTrackPublicPage(url,document.cookie);}catch{window[flag]=true;}};
    const push=window.history.pushState,replace=window.history.replaceState;
    const wrap=original=>function(state,unused,url){protect(url);return original.apply(this,arguments);};
    const guardedPush=wrap(push),guardedReplace=wrap(replace);
    window.history.pushState=guardedPush;window.history.replaceState=guardedReplace;
    const onPop=()=>protect(window.location.href);
    window.addEventListener("popstate",onPop,true);
    return()=>{window[flag]=true;if(window.history.pushState===guardedPush)window.history.pushState=push;if(window.history.replaceState===guardedReplace)window.history.replaceState=replace;window.removeEventListener("popstate",onPop,true);};
  },[validMeasurementId,measurementId]);

  useEffect(() => {
    if (consent !== "accepted") return undefined;

    const trackClick = (event) => {
      const target = event.target?.closest?.("[data-track-event]");
      if (!target || typeof window.gtag !== "function" || !canTrackPublicPage(window.location,document.cookie)) return;

      let params = {};
      try {
        params = JSON.parse(target.getAttribute("data-track-params") || "{}");
      } catch {
        params = {};
      }

      // Explicitly select only known, non-personal marketing CTA fields.
      const safe={};for(const field of ["cta_label","cta_location"])if(typeof params[field]==="string"&&/^[a-z0-9 _-]{1,80}$/i.test(params[field]))safe[field]=params[field];
      window.gtag("event", "cta_click", {...safe,page_location:analyticsLocation(window.location.origin,window.location.pathname),page_referrer:analyticsReferrer(document.referrer,window.location.origin)});
    };

    document.addEventListener("click", trackClick, true);
    return () => document.removeEventListener("click", trackClick, true);
  }, [consent]);

  useEffect(()=>{
    if(consent!=="accepted"||!validMeasurementId||!canTrackPublicPage(window.location,document.cookie))return;
    const page=analyticsLocation(window.location.origin,window.location.pathname);
    if(!page)return;
    window.dataLayer=window.dataLayer||[];
    window.gtag=window.gtag||function(){window.dataLayer.push(arguments);};
    const id=measurementId;
    if(!window.__metrixiqGAConfigured){
      window.gtag("js",new Date());
      window.gtag("config",id,{send_page_view:false,allow_google_signals:false,allow_ad_personalization_signals:false,page_location:page,page_referrer:analyticsReferrer(document.referrer,window.location.origin)});
      window.__metrixiqGAConfigured=true;
    }
    window.gtag("consent","update",{analytics_storage:"granted",ad_storage:"denied",ad_user_data:"denied",ad_personalization:"denied"});
    if(window.__metrixiqLastGAPath!==page){window.__metrixiqLastGAPath=page;window.gtag("event","page_view",{page_location:page,page_referrer:analyticsReferrer(document.referrer,window.location.origin)});}
  },[consent,pathname,measurementId,validMeasurementId]);

  if (!validMeasurementId) return null;

  const choose = (value) => {
    storeConsent(value);
    if(value==="rejected"){window["ga-disable-"+measurementId]=true;window.__metrixiqLastGAPath=null;window.gtag?.("consent","update",{analytics_storage:"denied",ad_storage:"denied",ad_user_data:"denied",ad_personalization:"denied"});}
    setConsent(value);
  };

  return (
    <>
      {consent === "accepted" && typeof window !== "undefined" && canTrackPublicPage(window.location,document.cookie) && (
        <>
          <Suspense fallback={null}>
            <WebVitalsReporter />
          </Suspense>
          <Script
            src={`https://www.googletagmanager.com/gtag/js?id=${measurementId}`}
            strategy="afterInteractive"
          />
        </>
      )}

      {consent === null && (
        <aside className="analytics-consent" role="dialog" aria-label="Analytics cookie preferences">
          <div>
            <b>Analytics cookies</b>
            <p>
              MetrixIQ can use optional Google Analytics cookies to understand website usage
              and improve the public product experience. They are not loaded unless you accept.
            </p>
          </div>
          <div className="analytics-consent-actions">
            <button type="button" onClick={() => choose("rejected")}>Reject analytics</button>
            <button className="accept" type="button" onClick={() => choose("accepted")}>Accept analytics</button>
          </div>
        </aside>
      )}
    </>
  );
}

export { CONSENT_EVENT };
