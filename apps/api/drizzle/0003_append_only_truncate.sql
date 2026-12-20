-- Row triggers do not fire on TRUNCATE, so block it separately.
CREATE TRIGGER approved_records_no_truncate BEFORE TRUNCATE ON approved_records
  FOR EACH STATEMENT EXECUTE FUNCTION reject_change();
--> statement-breakpoint
CREATE TRIGGER record_events_no_truncate BEFORE TRUNCATE ON record_events
  FOR EACH STATEMENT EXECUTE FUNCTION reject_change();
