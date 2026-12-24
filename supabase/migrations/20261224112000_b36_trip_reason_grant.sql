-- 02 §6.3.3 Grants, amended: members do not read why a trip was cancelled from the table. No client reads this
-- column; the definer RPCs give the reason to those who may have it, with private reasons shown as other.
revoke select (cancel_reason_code) on public.trips from authenticated;
