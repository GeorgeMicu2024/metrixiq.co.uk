-- Pin search paths for immutable Smart Import helpers.
-- Validated against synthetic input in staging; no data or grant changes.
ALTER FUNCTION private.smart_import_issue(numeric,numeric,numeric,numeric,numeric,numeric) SET search_path = '';
ALTER FUNCTION private.smart_import_merge_raw(jsonb,jsonb) SET search_path = '';
ALTER FUNCTION private.smart_import_num(jsonb,text) SET search_path = '';
ALTER FUNCTION private.smart_import_performance(numeric,numeric,numeric,numeric) SET search_path = '';
ALTER FUNCTION private.smart_import_risk(numeric,numeric,numeric,numeric,numeric,numeric) SET search_path = '';
