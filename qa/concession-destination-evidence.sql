-- Reviewed staging-only schema candidate. No raw addresses or customer names.
-- Destination references must be opaque, stable identifiers from an authorised
-- source. No hashing of addresses or inferring identity from a postcode.
BEGIN;
CREATE TABLE public.concession_destination_evidence (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  feedback_event_id uuid NOT NULL REFERENCES public.feedback_events(id) ON DELETE CASCADE,
  site text NOT NULL CHECK (site ~ '^[A-Z]{3}[0-9]{1,2}$'),
  destination_ref text NOT NULL CHECK (destination_ref ~ '^[A-Z0-9][A-Z0-9_-]{5,95}$'),
  verified_by uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  verified_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '90 days'),
  CONSTRAINT concession_destination_evidence_event_unique UNIQUE (organization_id, feedback_event_id),
  CONSTRAINT concession_destination_evidence_retention CHECK (expires_at > verified_at AND expires_at <= verified_at + interval '90 days')
);
COMMENT ON TABLE public.concession_destination_evidence IS 'Restricted manager-reviewed opaque destination evidence for DNR investigation; no raw addresses. Not an abuse designation. Expired rows require an approved physical deletion process.';
CREATE INDEX concession_destination_evidence_org_site_ref_idx ON public.concession_destination_evidence (organization_id, site, destination_ref);
CREATE INDEX concession_destination_evidence_expiry_idx ON public.concession_destination_evidence (expires_at);
ALTER TABLE public.concession_destination_evidence ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.concession_destination_evidence FROM PUBLIC, anon, authenticated;
GRANT SELECT, DELETE ON public.concession_destination_evidence TO authenticated;
GRANT INSERT (organization_id, feedback_event_id, site, destination_ref) ON public.concession_destination_evidence TO authenticated;

CREATE POLICY destination_evidence_select_manager
ON public.concession_destination_evidence FOR SELECT TO authenticated
USING (
  expires_at > now()
  AND private.has_org_role(organization_id, ARRAY['owner','admin','manager']::text[])
  AND private.has_workspace_permission(organization_id, 'manage_incidents')
  AND private.can_access_site(organization_id, site)
  AND EXISTS (
    SELECT 1 FROM public.feedback_events f
    WHERE f.id = concession_destination_evidence.feedback_event_id
      AND f.organization_id = concession_destination_evidence.organization_id
      AND f.site = concession_destination_evidence.site
      AND f.dnr_concession IS TRUE
      AND nullif(btrim(f.tracking_id), '') IS NOT NULL
  )
);
CREATE POLICY destination_evidence_insert_manager
ON public.concession_destination_evidence FOR INSERT TO authenticated
WITH CHECK (
  verified_by = (SELECT auth.uid())
  AND verified_at <= now()
  AND expires_at > now()
  AND private.has_org_role(organization_id, ARRAY['owner','admin','manager']::text[])
  AND private.has_workspace_permission(organization_id, 'manage_incidents')
  AND private.can_access_site(organization_id, site)
  AND EXISTS (
    SELECT 1 FROM public.feedback_events f
    WHERE f.id = concession_destination_evidence.feedback_event_id
      AND f.organization_id = concession_destination_evidence.organization_id
      AND f.site = concession_destination_evidence.site
      AND f.dnr_concession IS TRUE
      AND nullif(btrim(f.tracking_id), '') IS NOT NULL
      AND regexp_replace(upper(coalesce(f.postal_code, '')), '[[:space:]]+', '', 'g') ~ '^([A-Z]{1,2}[0-9][0-9A-Z]?[0-9][A-Z]{2}|GIR0AA)$'
  )
);
CREATE POLICY destination_evidence_delete_manager
ON public.concession_destination_evidence FOR DELETE TO authenticated
USING (
  private.has_org_role(organization_id, ARRAY['owner','admin','manager']::text[])
  AND private.has_workspace_permission(organization_id, 'manage_incidents')
  AND private.can_access_site(organization_id, site)
);
COMMIT;
