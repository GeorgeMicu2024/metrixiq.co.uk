// Pure directory view helpers; never change account records or permissions.
export function filterAdminAccounts(accounts, query="", filter="all", sort="recent") {
  const q=String(query).trim().toLowerCase();
  const rows=accounts.filter(a=>{
    const hay=[a.full_name,a.email,a.organization_name,a.plan,a.subscription_status].filter(Boolean).join(" ").toLowerCase();
    const matches=filter==="all"||(filter==="paid"&&a.subscription_status==="active"&&a.plan!=="free")||a.subscription_status===filter||(filter==="suspended"&&a.suspended);
    return (!q||hay.includes(q))&&matches;
  });
  const date=v=>Number.isFinite(Date.parse(v))?Date.parse(v):0;
  const label=(a,k)=>String(a[k]||"").toLowerCase();
  const tie=(a,b)=>String(a.user_id||"").localeCompare(String(b.user_id||""))||String(a.organization_id||"").localeCompare(String(b.organization_id||""));
  return rows.sort((a,b)=>(sort==="activity"?date(b.last_login_at)-date(a.last_login_at):sort==="name"?label(a,"full_name").localeCompare(label(b,"full_name")):sort==="workspace"?label(a,"organization_name").localeCompare(label(b,"organization_name")):date(b.created_at)-date(a.created_at))||tie(a,b));
}
export function paginateAdminAccounts(rows, requested=1, size=25){
  const pageSize=Math.max(1,Math.floor(Number(size)||25));
  const totalPages=Math.max(1,Math.ceil(rows.length/pageSize));
  const page=Math.max(1,Math.min(totalPages,Math.floor(Number(requested)||1)));
  const offset=(page-1)*pageSize;
  return {rows:rows.slice(offset,offset+pageSize),page,totalPages,start:rows.length?offset+1:0,end:Math.min(rows.length,offset+pageSize)};
}
