-- 02 §6.3.3 Grants, amended: members do not read why a trip was cancelled from the table. No client reads this
-- column; the definer RPCs give a driver their own trip's reason and a rider their booking's.
revoke select (cancel_reason_code) on public.trips from authenticated;
