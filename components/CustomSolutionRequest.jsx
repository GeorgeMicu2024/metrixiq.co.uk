"use client";
import { useState } from "react";

const types = ["Custom reports","Wave plan automation","Custom dashboards","Rota planning","Workflow automation","Excel / CSV / PDF processing","Other requirements"];

export default function CustomSolutionRequest({contactEmail,contactPhone,phoneDisplay}) {
  const [status,setStatus]=useState("");
  function requestText(form){
    const values=new FormData(form);
    return [
      "Hello MetrixIQ,",
      "",
      "I would like to discuss a custom solution.",
      "",
      "Company: "+values.get("company"),
      "Contact email: "+values.get("email"),
      "Solution type: "+values.get("type"),
      "Number of sites: "+(values.get("sites")||"Not specified"),
      "",
      "Requirements:",
      String(values.get("requirements")||""),
      "",
      "I can provide anonymised sample reports if needed."
    ].join("\n");
  }
  async function submit(event){
    event.preventDefault();
    const form=event.currentTarget;
    const body=requestText(form);
    if(contactEmail){
      window.location.href="mailto:"+contactEmail+"?subject="+encodeURIComponent("MetrixIQ custom solution enquiry")+"&body="+encodeURIComponent(body);
      setStatus("Your email draft is ready to open in your email app. Attach any anonymised sample reports, then send it to "+contactEmail+". Nothing has been sent yet.");
      return;
    }
    await copy(body);
  }
  async function copy(body){
    try { await navigator.clipboard.writeText(body);setStatus("Request copied. "+(contactEmail?"Email it to "+contactEmail+".":"Contact us by phone to discuss the request.")); }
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
        <label>Type of solution<select name="type" required defaultValue=""><option value="" disabled>Select a solution</option>{types.map(type=><option key={type}>{type}</option>)}</select></label>
        <label>Number of sites (optional)<input name="sites" type="number" min="1" max="10000" placeholder="e.g. 5"/></label>
      </div>
      <label>Describe your requirements<textarea name="requirements" required minLength={10} maxLength={1400} rows={5} placeholder="What reports do you use today? What would you like to automate or generate?"/></label>
      <p className="custom-request-hint">{contactEmail?"You can attach Excel, CSV or PDF samples in your email app after opening the draft.":"We can arrange a secure way to share Excel, CSV or PDF samples during the discussion."} Please remove personal data and confidential identifiers from sample files. <a href="/privacy">Privacy policy</a>.</p>
      <div className="custom-request-actions">
        <button type="submit">{contactEmail?"Prepare email request":"Copy request"} →</button>
        {contactEmail&&<button type="button" className="secondary" onClick={event=>{const form=event.currentTarget.form;if(form.reportValidity())copy(requestText(form));}}>Copy request</button>}
        <a href={"tel:"+contactPhone}>Call {phoneDisplay}</a>
      </div>
      {status&&<p className="custom-request-status" role="status">{status}</p>}
    </form>
  </div>;
}
