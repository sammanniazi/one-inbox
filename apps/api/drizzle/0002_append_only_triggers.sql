-- Approved records and the audit trail can be inserted but never changed or deleted.
CREATE FUNCTION reject_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME USING ERRCODE = 'restrict_violation';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER approved_records_append_only BEFORE UPDATE OR DELETE ON approved_records
  FOR EACH ROW EXECUTE FUNCTION reject_change();
--> statement-breakpoint
CREATE TRIGGER record_events_append_only BEFORE UPDATE OR DELETE ON record_events
  FOR EACH ROW EXECUTE FUNCTION reject_change();
