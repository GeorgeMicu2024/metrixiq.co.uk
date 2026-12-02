-- Staging only: align defaults, indexes and access rules with Production.
alter table public.concessions_weekly_snapshots alter column id set default pg_catalog.gen_random_uuid();
alter table public.driver_site_assignments alter column id set default pg_catalog.gen_random_uuid();
alter table public.manager_chat_mentions alter column id set default pg_catalog.gen_random_uuid();
alter table public.manager_chat_messages alter column id set default pg_catalog.gen_random_uuid();
alter table public.manager_chat_pins alter column id set default pg_catalog.gen_random_uuid();
alter table public.manager_chat_reactions alter column id set default pg_catalog.gen_random_uuid();
alter table public.manager_direct_messages alter column id set default pg_catalog.gen_random_uuid();
drop index if exists public.mentor_daily_org_date_source_unique;
alter table public.mentor_daily_snapshots add constraint mentor_daily_org_site_date_source_unique unique nulls not distinct (organization_id,site,report_date,source_identity_key);
create index mentor_daily_org_site_date_idx on public.mentor_daily_snapshots (organization_id,site,report_date desc);
create index imports_org_site_created_idx on public.imports (organization_id,site,created_at desc);
drop index if exists public.performance_alerts_driver_period_type_uidx;
create unique index performance_alerts_driver_site_period_type_uidx on public.performance_alerts(organization_id,driver_id,site,period_label,alert_type) nulls not distinct where driver_id is not null and period_label is not null;
drop policy if exists "chat_files_delete" on "storage"."objects";
create policy "chat_files_delete" on "storage"."objects" as PERMISSIVE for DELETE to authenticated using (((bucket_id = 'manager-chat'::text) AND (owner_id = ( SELECT (auth.uid())::text AS uid))));
drop policy if exists "chat_files_insert" on "storage"."objects";
create policy "chat_files_insert" on "storage"."objects" as PERMISSIVE for INSERT to authenticated with check (((bucket_id = 'manager-chat'::text) AND ((storage.foldername(name))[2] = (( SELECT auth.uid() AS uid))::text) AND (EXISTS ( SELECT 1
   FROM organization_members om
  WHERE (((om.organization_id)::text = (storage.foldername(objects.name))[1]) AND (om.user_id = ( SELECT auth.uid() AS uid)))))));
drop policy if exists "chat_files_select" on "storage"."objects";
create policy "chat_files_select" on "storage"."objects" as PERMISSIVE for SELECT to authenticated using (((bucket_id = 'manager-chat'::text) AND (EXISTS ( SELECT 1
   FROM organization_members om
  WHERE (((om.organization_id)::text = (storage.foldername(objects.name))[1]) AND (om.user_id = ( SELECT auth.uid() AS uid)))))));
drop policy if exists "performance_alerts_delete" on "public"."performance_alerts";
create policy "performance_alerts_delete" on "public"."performance_alerts" as PERMISSIVE for DELETE to authenticated using ((private.has_org_role(organization_id, ARRAY['owner'::text, 'admin'::text, 'manager'::text, 'dispatcher'::text]) AND
CASE
    WHEN (site IS NOT NULL) THEN private.can_access_site(organization_id, site)
    WHEN (driver_id IS NOT NULL) THEN private.can_access_driver(organization_id, driver_id)
    ELSE private.can_access_site(organization_id, site)
END));
drop policy if exists "performance_alerts_select" on "public"."performance_alerts";
create policy "performance_alerts_select" on "public"."performance_alerts" as PERMISSIVE for SELECT to authenticated using ((is_workspace_member(organization_id) AND (private.is_platform_privileged() OR
CASE
    WHEN (site IS NOT NULL) THEN private.can_access_site(organization_id, site)
    WHEN (driver_id IS NOT NULL) THEN private.can_access_driver(organization_id, driver_id)
    ELSE private.can_access_site(organization_id, site)
END)));
drop policy if exists "performance_alerts_update" on "public"."performance_alerts";
create policy "performance_alerts_update" on "public"."performance_alerts" as PERMISSIVE for UPDATE to authenticated using ((private.has_org_role(organization_id, ARRAY['owner'::text, 'admin'::text, 'manager'::text, 'dispatcher'::text]) AND
CASE
    WHEN (site IS NOT NULL) THEN private.can_access_site(organization_id, site)
    WHEN (driver_id IS NOT NULL) THEN private.can_access_driver(organization_id, driver_id)
    ELSE private.can_access_site(organization_id, site)
END)) with check ((private.has_org_role(organization_id, ARRAY['owner'::text, 'admin'::text, 'manager'::text, 'dispatcher'::text]) AND
CASE
    WHEN (site IS NOT NULL) THEN private.can_access_site(organization_id, site)
    WHEN (driver_id IS NOT NULL) THEN private.can_access_driver(organization_id, driver_id)
    ELSE private.can_access_site(organization_id, site)
END));
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types) values ('manager-chat','manager-chat',false,10485760,array['image/jpeg','image/png','image/webp','application/pdf','text/csv','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']) on conflict(id) do nothing;
alter publication supabase_realtime add table public.manager_chat_mentions,public.manager_chat_messages,public.manager_chat_pins,public.manager_chat_reactions,public.manager_direct_messages;
