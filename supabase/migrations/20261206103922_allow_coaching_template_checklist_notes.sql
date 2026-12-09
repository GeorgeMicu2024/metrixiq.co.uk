-- Coaching V3 records the selected template checklist as an audit note.
-- Preserve all existing permitted types and reject unknown types.
alter table public.coaching_case_notes
 drop constraint coaching_case_notes_note_type_check,
 add constraint coaching_case_notes_note_type_check
 check (note_type in ('note','action','driver_response','follow_up','outcome','template'));
