"use client";
import { useState } from "react";
import { CUSTOM_REQUEST_TYPES, customRequestText } from "../lib/email/customRequest.mjs";
import "./custom-request.css";

function formValue(form){
  const values=new FormData(form);
  return Object.fromEntries(["company","email","type","sites","requirements","website"].map(key=>[key,String(values.get(key)||"")]));
}

export default function CustomSolutionRequest({contactEmail,contactPhone,phoneDisplay}) {
  const [status,setStatus]=useState("");
  const [sending,setSending]=useState(false);
  const [sent,setSent]=useState(false);

  function openEmailDraft(value){
    window.location.href="mailto:"+contactEmail+"?subject="+encodeURIComponent("MetrixIQ custom solution enquiry")+"&body="+encodeURIComponent(customRequestText(value));
    setStatus("Your email draft is ready in your email app. Attach any anonymised sample reports, then send it to "+contactEmail+". If nothing opened, use Copy request or call us.");
  }

  async function submit(event){
    event.preventDefault();
    const form=event.currentTarget;
    const value=formValue(form);
    setSending(true);setStatus("");
    try {
      const response=await fetch("/api/custom-request",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(value)});
      const result=await response.json().catch(()=>({}));
      if(response.ok&&result.ok){setSent(true);form.reset();setStatus("Thank you. Your request has been sent and we will reply by email within one working day.");return;}
      if(!result.fallback){setStatus(result.error||"Something went wrong. Please try again or call us.");return;}
    } catch {
      // Network problem: fall through to the email app or copy.
    } finally { setSending(false); }
    if(contactEmail)openEmailDraft(value);
    else await copy(customRequestText(value));
  }

  async function copy(body){
    try { await navigator.clipboard.writeText(body);setStatus("Request copied. "+(contactEmail?"Email it to "+contactEmail+".":"Call us on "+phoneDisplay+" to discuss it.")); }
    catch {setStatus("Could not copy automatically. Please copy your requirements from the form and contact us.");}
  }

  return <div>
    <span className="custom-request-kicker">CUSTOM REPORTS &amp; AUTOMATION</span>
    <h2>Request a custom solution</h2>
    <p>Describe the report, dashboard or workflow you need. We will discuss the scope and provide a tailored quote.</p>
    <form className="custom-request-form" onSubmit={submit}>
      <div className="custom-request-fields">
        <label>Company name<input name="company" autoComplete="organization" required maxLength={120} placeholder="Your company"/></label>
        <label>Work email<input name="email" type="email" autoComplete="email" required maxLength={160} placeholder="you@company.co.uk"/></label>
        <label>Type of solution<select name="type" required defaultValue=""><option value="" disabled>Select a solution</option>{CUSTOM_REQUEST_TYPES.map(type=><option key={type}>{type}</option>)}</select></label>
        <label>Number of sites (optional)<input name="sites" type="number" min="1" max="10000" placeholder="e.g. 5"/></label>
      </div>
      <label>Describe your requirements<textarea name="requirements" required minLength={10} maxLength={1400} rows={5} placeholder="What reports do you use today? What would you like to automate or generate?"/></label>
      <label className="custom-request-trap" aria-hidden="true">Website<input name="website" tabIndex={-1} autoComplete="off"/></label>
      <p className="custom-request-hint">We will ask for any Excel, CSV or PDF samples by email after we receive your request. Please remove personal data and confidential identifiers from sample files. <a href="/privacy">Privacy policy</a>.</p>
      <div className="custom-request-actions">
        <button type="submit" disabled={sending||sent}>{sending?"Sending…":sent?"Request sent ✓":"Send request →"}</button>
        <button type="button" className="secondary" onClick={event=>{const form=event.currentTarget.form;if(form.reportValidity())copy(customRequestText(formValue(form)));}}>Copy request</button>
        <a href={"tel:"+contactPhone}>Call {phoneDisplay}</a>
      </div>
      {status&&<p className="custom-request-status" role="status">{status}</p>}
    </form>
  </div>;
}
