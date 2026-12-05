"use client";

import { useState } from "react";
import { TeamManagementView } from "./TeamManagementView";
import RolesPermissionsV2 from "./RolesPermissionsV2";
import { teamSeatLimit } from "../../lib/config/plans";

export default function TeamAccessHub({ effectivePlan = "", ...props }) {
  const [tab,setTab]=useState("team");
  const seats=props.platformAdmin?null:teamSeatLimit(String(effectivePlan||"").toLowerCase());
  return <div>
    {seats!=null&&<div role="note" className="mx-trial-banner" style={{display:"block",margin:"0 0 12px",padding:"10px 14px",borderRadius:12,background:"#eef5ff",border:"1px solid #c9dcff",color:"#163a6b",fontSize:13}}>
      {seats>0
        ?<><b>Your plan includes {seats} team members</b> besides the owner (invites waiting to be accepted count too). Professional has unlimited team members.</>
        :<><b>Team access starts on the Starter plan.</b> Choose a plan in Plans &amp; Billing to invite managers.</>}
    </div>}
    <div className="gov-tabs">
      <button className={tab==="team"?"active":""} onClick={()=>setTab("team")}>Team & Invites</button>
      <button className={tab==="permissions"?"active":""} onClick={()=>setTab("permissions")}>Roles & Permissions</button>
    </div>
    {tab==="team"
      ? <TeamManagementView {...props}/>
      : <RolesPermissionsV2 {...props}/>}
  </div>;
}
