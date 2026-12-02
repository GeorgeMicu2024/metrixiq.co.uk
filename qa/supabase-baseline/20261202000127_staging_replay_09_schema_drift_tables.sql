set local search_path=public,extensions,pg_catalog;
create table public."concessions_weekly_snapshots" ("id" uuid default gen_random_uuid() not null,
"organization_id" uuid not null,
"site" text not null,
"week_label" text not null,
"driver_id" uuid,
"driver_trid" text not null,
"driver_name" text not null,
"dnr" integer default 0 not null,
"source_file" text not null,
"created_at" timestamp with time zone default now() not null,
"updated_at" timestamp with time zone default now() not null);
alter table public."concessions_weekly_snapshots" enable row level security;
revoke all on public."concessions_weekly_snapshots" from public,anon;
grant all on public."concessions_weekly_snapshots" to authenticated,service_role;
create table public."driver_site_assignments" ("id" uuid default gen_random_uuid() not null,
"organization_id" uuid not null,
"driver_id" uuid not null,
"site" text not null,
"is_home" boolean default false not null,
"active" boolean default true not null,
"valid_from" date,
"valid_to" date,
"metadata" jsonb default '{}'::jsonb not null,
"created_by" uuid default auth.uid(),
"created_at" timestamp with time zone default now() not null,
"updated_at" timestamp with time zone default now() not null);
alter table public."driver_site_assignments" enable row level security;
revoke all on public."driver_site_assignments" from public,anon;
grant all on public."driver_site_assignments" to authenticated,service_role;
create table public."manager_chat_mentions" ("id" uuid default gen_random_uuid() not null,
"organization_id" uuid not null,
"message_id" uuid not null,
"mentioned_user_id" uuid not null,
"mentioned_by" uuid not null,
"created_at" timestamp with time zone default now() not null,
"read_at" timestamp with time zone);
alter table public."manager_chat_mentions" enable row level security;
revoke all on public."manager_chat_mentions" from public,anon;
grant all on public."manager_chat_mentions" to authenticated,service_role;
create table public."manager_chat_messages" ("id" uuid default gen_random_uuid() not null,
"organization_id" uuid not null,
"site" text,
"sender_id" uuid not null,
"body" text not null,
"created_at" timestamp with time zone default now() not null,
"edited_at" timestamp with time zone,
"reply_to_id" uuid,
"deleted_at" timestamp with time zone,
"attachment_path" text,
"attachment_name" text,
"attachment_type" text,
"attachment_size" bigint);
alter table public."manager_chat_messages" enable row level security;
revoke all on public."manager_chat_messages" from public,anon;
grant all on public."manager_chat_messages" to authenticated,service_role;
create table public."manager_chat_pins" ("id" uuid default gen_random_uuid() not null,
"organization_id" uuid not null,
"message_id" uuid not null,
"pinned_by" uuid not null,
"created_at" timestamp with time zone default now() not null);
alter table public."manager_chat_pins" enable row level security;
revoke all on public."manager_chat_pins" from public,anon;
grant all on public."manager_chat_pins" to authenticated,service_role;
create table public."manager_chat_reactions" ("id" uuid default gen_random_uuid() not null,
"organization_id" uuid not null,
"message_id" uuid not null,
"user_id" uuid not null,
"emoji" text not null,
"created_at" timestamp with time zone default now() not null);
alter table public."manager_chat_reactions" enable row level security;
revoke all on public."manager_chat_reactions" from public,anon;
grant all on public."manager_chat_reactions" to authenticated,service_role;
create table public."manager_direct_messages" ("id" uuid default gen_random_uuid() not null,
"organization_id" uuid not null,
"sender_id" uuid not null,
"recipient_id" uuid not null,
"body" text not null,
"created_at" timestamp with time zone default now() not null,
"read_at" timestamp with time zone);
alter table public."manager_direct_messages" enable row level security;
revoke all on public."manager_direct_messages" from public,anon;
grant all on public."manager_direct_messages" to authenticated,service_role;
alter table public."concessions_weekly_snapshots" add constraint "concessions_weekly_dnr_check" CHECK ((dnr >= 0));
alter table public."concessions_weekly_snapshots" add constraint "concessions_weekly_snapshots_pkey" PRIMARY KEY (id);
alter table public."concessions_weekly_snapshots" add constraint "concessions_weekly_unique" UNIQUE (organization_id, site, week_label, driver_trid);
alter table public."concessions_weekly_snapshots" add constraint "concessions_weekly_week_check" CHECK ((week_label ~ '^W[0-9]{2}$'::text));
alter table public."driver_site_assignments" add constraint "driver_site_assignments_organization_id_driver_id_site_key" UNIQUE (organization_id, driver_id, site);
alter table public."driver_site_assignments" add constraint "driver_site_assignments_pkey" PRIMARY KEY (id);
alter table public."driver_site_assignments" add constraint "driver_site_assignments_site_format" CHECK ((site ~ '^[A-Z]{2,5}[0-9]{1,3}$'::text));
alter table public."driver_site_assignments" add constraint "driver_site_assignments_valid_dates" CHECK (((valid_to IS NULL) OR (valid_from IS NULL) OR (valid_to >= valid_from)));
alter table public."manager_chat_mentions" add constraint "manager_chat_mentions_message_id_mentioned_user_id_key" UNIQUE (message_id, mentioned_user_id);
alter table public."manager_chat_mentions" add constraint "manager_chat_mentions_pkey" PRIMARY KEY (id);
alter table public."manager_chat_messages" add constraint "manager_chat_messages_body_check" CHECK (((char_length(btrim(body)) >= 1) AND (char_length(btrim(body)) <= 4000)));
alter table public."manager_chat_messages" add constraint "manager_chat_messages_pkey" PRIMARY KEY (id);
alter table public."manager_chat_pins" add constraint "manager_chat_pins_message_id_key" UNIQUE (message_id);
alter table public."manager_chat_pins" add constraint "manager_chat_pins_pkey" PRIMARY KEY (id);
alter table public."manager_chat_reactions" add constraint "manager_chat_reactions_emoji_check" CHECK ((emoji = ANY (ARRAY['👍'::text, '❤️'::text, '✅'::text])));
alter table public."manager_chat_reactions" add constraint "manager_chat_reactions_message_id_user_id_emoji_key" UNIQUE (message_id, user_id, emoji);
alter table public."manager_chat_reactions" add constraint "manager_chat_reactions_pkey" PRIMARY KEY (id);
alter table public."manager_direct_messages" add constraint "manager_direct_messages_body_check" CHECK (((char_length(btrim(body)) >= 1) AND (char_length(btrim(body)) <= 4000)));
alter table public."manager_direct_messages" add constraint "manager_direct_messages_check" CHECK ((sender_id <> recipient_id));
alter table public."manager_direct_messages" add constraint "manager_direct_messages_pkey" PRIMARY KEY (id);
alter table public."concessions_weekly_snapshots" add constraint "concessions_weekly_snapshots_driver_id_fkey" FOREIGN KEY (driver_id) REFERENCES drivers(id) ON DELETE SET NULL;
alter table public."concessions_weekly_snapshots" add constraint "concessions_weekly_snapshots_organization_id_fkey" FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
alter table public."driver_site_assignments" add constraint "driver_site_assignments_driver_id_fkey" FOREIGN KEY (driver_id) REFERENCES drivers(id) ON DELETE CASCADE;
alter table public."driver_site_assignments" add constraint "driver_site_assignments_organization_id_fkey" FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
alter table public."manager_chat_mentions" add constraint "manager_chat_mentions_mentioned_by_fkey" FOREIGN KEY (mentioned_by) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public."manager_chat_mentions" add constraint "manager_chat_mentions_mentioned_user_id_fkey" FOREIGN KEY (mentioned_user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public."manager_chat_mentions" add constraint "manager_chat_mentions_message_id_fkey" FOREIGN KEY (message_id) REFERENCES manager_chat_messages(id) ON DELETE CASCADE;
alter table public."manager_chat_mentions" add constraint "manager_chat_mentions_organization_id_fkey" FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
alter table public."manager_chat_messages" add constraint "manager_chat_messages_organization_id_fkey" FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
alter table public."manager_chat_messages" add constraint "manager_chat_messages_reply_to_id_fkey" FOREIGN KEY (reply_to_id) REFERENCES manager_chat_messages(id) ON DELETE SET NULL;
alter table public."manager_chat_messages" add constraint "manager_chat_messages_sender_id_fkey" FOREIGN KEY (sender_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public."manager_chat_pins" add constraint "manager_chat_pins_message_id_fkey" FOREIGN KEY (message_id) REFERENCES manager_chat_messages(id) ON DELETE CASCADE;
alter table public."manager_chat_pins" add constraint "manager_chat_pins_organization_id_fkey" FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
alter table public."manager_chat_pins" add constraint "manager_chat_pins_pinned_by_fkey" FOREIGN KEY (pinned_by) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public."manager_chat_reactions" add constraint "manager_chat_reactions_message_id_fkey" FOREIGN KEY (message_id) REFERENCES manager_chat_messages(id) ON DELETE CASCADE;
alter table public."manager_chat_reactions" add constraint "manager_chat_reactions_organization_id_fkey" FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
alter table public."manager_chat_reactions" add constraint "manager_chat_reactions_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public."manager_direct_messages" add constraint "manager_direct_messages_organization_id_fkey" FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
alter table public."manager_direct_messages" add constraint "manager_direct_messages_recipient_id_fkey" FOREIGN KEY (recipient_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public."manager_direct_messages" add constraint "manager_direct_messages_sender_id_fkey" FOREIGN KEY (sender_id) REFERENCES auth.users(id) ON DELETE CASCADE;
CREATE INDEX concessions_weekly_driver_idx ON public.concessions_weekly_snapshots USING btree (organization_id, driver_trid);
CREATE INDEX concessions_weekly_org_site_week_idx ON public.concessions_weekly_snapshots USING btree (organization_id, site, week_label DESC);
CREATE UNIQUE INDEX driver_site_assignments_one_home_idx ON public.driver_site_assignments USING btree (organization_id, driver_id) WHERE (is_home AND active);
CREATE INDEX driver_site_assignments_org_site_idx ON public.driver_site_assignments USING btree (organization_id, site, active);
CREATE INDEX manager_chat_mentions_user_idx ON public.manager_chat_mentions USING btree (organization_id, mentioned_user_id, read_at, created_at DESC);
CREATE INDEX manager_chat_messages_org_created_idx ON public.manager_chat_messages USING btree (organization_id, created_at DESC);
CREATE INDEX manager_chat_messages_org_site_created_idx ON public.manager_chat_messages USING btree (organization_id, site, created_at DESC);
CREATE INDEX manager_dm_org_pair_idx ON public.manager_direct_messages USING btree (organization_id, sender_id, recipient_id, created_at DESC);
create policy "concessions_weekly_delete_ops" on public."concessions_weekly_snapshots" as PERMISSIVE for DELETE to authenticated using ((private.has_org_role(organization_id, ARRAY['owner'::text, 'admin'::text, 'manager'::text]) AND private.can_access_site(organization_id, site)));
create policy "concessions_weekly_insert_ops" on public."concessions_weekly_snapshots" as PERMISSIVE for INSERT to authenticated with check ((private.has_org_role(organization_id, ARRAY['owner'::text, 'admin'::text, 'manager'::text]) AND private.can_access_site(organization_id, site)));
create policy "concessions_weekly_select_members" on public."concessions_weekly_snapshots" as PERMISSIVE for SELECT to authenticated using (private.can_access_site(organization_id, site));
create policy "concessions_weekly_update_ops" on public."concessions_weekly_snapshots" as PERMISSIVE for UPDATE to authenticated using ((private.has_org_role(organization_id, ARRAY['owner'::text, 'admin'::text, 'manager'::text]) AND private.can_access_site(organization_id, site))) with check ((private.has_org_role(organization_id, ARRAY['owner'::text, 'admin'::text, 'manager'::text]) AND private.can_access_site(organization_id, site)));
create policy "driver_site_assignments_delete" on public."driver_site_assignments" as PERMISSIVE for DELETE to authenticated using ((private.has_org_role(organization_id, ARRAY['owner'::text, 'admin'::text]) AND private.can_access_driver(organization_id, driver_id)));
create policy "driver_site_assignments_insert" on public."driver_site_assignments" as PERMISSIVE for INSERT to authenticated with check ((private.has_org_role(organization_id, ARRAY['owner'::text, 'admin'::text, 'manager'::text]) AND private.can_access_site(organization_id, site) AND (EXISTS ( SELECT 1
   FROM drivers d
  WHERE ((d.id = driver_site_assignments.driver_id) AND (d.organization_id = d.organization_id))))));
create policy "driver_site_assignments_select" on public."driver_site_assignments" as PERMISSIVE for SELECT to authenticated using ((private.is_org_member(organization_id) AND private.can_access_site(organization_id, site)));
create policy "driver_site_assignments_update" on public."driver_site_assignments" as PERMISSIVE for UPDATE to authenticated using ((private.has_org_role(organization_id, ARRAY['owner'::text, 'admin'::text, 'manager'::text]) AND private.can_access_site(organization_id, site))) with check ((private.has_org_role(organization_id, ARRAY['owner'::text, 'admin'::text, 'manager'::text]) AND private.can_access_site(organization_id, site) AND (EXISTS ( SELECT 1
   FROM drivers d
  WHERE ((d.id = driver_site_assignments.driver_id) AND (d.organization_id = d.organization_id))))));
create policy "chat_mentions_insert" on public."manager_chat_mentions" as PERMISSIVE for INSERT to authenticated with check (((mentioned_by = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM organization_members me
  WHERE ((me.organization_id = manager_chat_mentions.organization_id) AND (me.user_id = ( SELECT auth.uid() AS uid))))) AND (EXISTS ( SELECT 1
   FROM organization_members them
  WHERE ((them.organization_id = manager_chat_mentions.organization_id) AND (them.user_id = manager_chat_mentions.mentioned_user_id))))));
create policy "chat_mentions_read" on public."manager_chat_mentions" as PERMISSIVE for UPDATE to authenticated using ((mentioned_user_id = ( SELECT auth.uid() AS uid))) with check ((mentioned_user_id = ( SELECT auth.uid() AS uid)));
create policy "chat_mentions_select" on public."manager_chat_mentions" as PERMISSIVE for SELECT to authenticated using (((mentioned_user_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM organization_members om
  WHERE ((om.organization_id = manager_chat_mentions.organization_id) AND (om.user_id = ( SELECT auth.uid() AS uid)))))));
create policy "manager_chat_insert" on public."manager_chat_messages" as PERMISSIVE for INSERT to authenticated with check (((sender_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM organization_members om
  WHERE ((om.organization_id = manager_chat_messages.organization_id) AND (om.user_id = ( SELECT auth.uid() AS uid))))) AND ((site IS NULL) OR (EXISTS ( SELECT 1
   FROM organization_members om
  WHERE ((om.organization_id = manager_chat_messages.organization_id) AND (om.user_id = ( SELECT auth.uid() AS uid)) AND ((COALESCE(array_length(om.site_scope, 1), 0) = 0) OR (manager_chat_messages.site = ANY (om.site_scope)))))))));
create policy "manager_chat_select" on public."manager_chat_messages" as PERMISSIVE for SELECT to authenticated using (((EXISTS ( SELECT 1
   FROM organization_members om
  WHERE ((om.organization_id = manager_chat_messages.organization_id) AND (om.user_id = ( SELECT auth.uid() AS uid))))) AND ((site IS NULL) OR (EXISTS ( SELECT 1
   FROM organization_members om
  WHERE ((om.organization_id = manager_chat_messages.organization_id) AND (om.user_id = ( SELECT auth.uid() AS uid)) AND ((COALESCE(array_length(om.site_scope, 1), 0) = 0) OR (manager_chat_messages.site = ANY (om.site_scope)))))))));
create policy "manager_chat_update_own" on public."manager_chat_messages" as PERMISSIVE for UPDATE to authenticated using ((sender_id = ( SELECT auth.uid() AS uid))) with check ((sender_id = ( SELECT auth.uid() AS uid)));
create policy "chat_pins_delete" on public."manager_chat_pins" as PERMISSIVE for DELETE to authenticated using ((EXISTS ( SELECT 1
   FROM organization_members om
  WHERE ((om.organization_id = manager_chat_pins.organization_id) AND (om.user_id = ( SELECT auth.uid() AS uid))))));
create policy "chat_pins_insert" on public."manager_chat_pins" as PERMISSIVE for INSERT to authenticated with check (((pinned_by = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM organization_members om
  WHERE ((om.organization_id = manager_chat_pins.organization_id) AND (om.user_id = ( SELECT auth.uid() AS uid)))))));
create policy "chat_pins_select" on public."manager_chat_pins" as PERMISSIVE for SELECT to authenticated using ((EXISTS ( SELECT 1
   FROM organization_members om
  WHERE ((om.organization_id = manager_chat_pins.organization_id) AND (om.user_id = ( SELECT auth.uid() AS uid))))));
create policy "chat_reactions_delete" on public."manager_chat_reactions" as PERMISSIVE for DELETE to authenticated using ((user_id = ( SELECT auth.uid() AS uid)));
create policy "chat_reactions_insert" on public."manager_chat_reactions" as PERMISSIVE for INSERT to authenticated with check (((user_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM organization_members om
  WHERE ((om.organization_id = manager_chat_reactions.organization_id) AND (om.user_id = ( SELECT auth.uid() AS uid)))))));
create policy "chat_reactions_select" on public."manager_chat_reactions" as PERMISSIVE for SELECT to authenticated using ((EXISTS ( SELECT 1
   FROM organization_members om
  WHERE ((om.organization_id = manager_chat_reactions.organization_id) AND (om.user_id = ( SELECT auth.uid() AS uid))))));
create policy "manager_dm_insert" on public."manager_direct_messages" as PERMISSIVE for INSERT to authenticated with check (((sender_id = ( SELECT auth.uid() AS uid)) AND (recipient_id <> sender_id) AND (EXISTS ( SELECT 1
   FROM organization_members me
  WHERE ((me.organization_id = manager_direct_messages.organization_id) AND (me.user_id = ( SELECT auth.uid() AS uid))))) AND (EXISTS ( SELECT 1
   FROM organization_members them
  WHERE ((them.organization_id = manager_direct_messages.organization_id) AND (them.user_id = manager_direct_messages.recipient_id))))));
create policy "manager_dm_select" on public."manager_direct_messages" as PERMISSIVE for SELECT to authenticated using ((((sender_id = ( SELECT auth.uid() AS uid)) OR (recipient_id = ( SELECT auth.uid() AS uid))) AND (EXISTS ( SELECT 1
   FROM organization_members om
  WHERE ((om.organization_id = manager_direct_messages.organization_id) AND (om.user_id = ( SELECT auth.uid() AS uid)))))));
create policy "manager_dm_update_read" on public."manager_direct_messages" as PERMISSIVE for UPDATE to authenticated using ((recipient_id = ( SELECT auth.uid() AS uid))) with check ((recipient_id = ( SELECT auth.uid() AS uid)));
alter table public.dls4_pod_daily add column exclude_dcr boolean not null default false, add column exclude_pod boolean not null default false, add column exclusion_reason text, add column exclusion_updated_at timestamptz;
alter table public.imports add column site text;
alter table public.mentor_daily_snapshots add column site text;