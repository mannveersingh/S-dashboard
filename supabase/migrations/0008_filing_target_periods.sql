-- 13 Dec 2026 (Mannveer): filing targets are per PERIOD (e.g. 11–20 Dec ₹5,28,000, ₹66,000 a day), not monthly.
alter table filing_targets rename column monthly_target to period_target;
alter table filing_targets add column if not exists end_date date;
alter table filing_targets drop constraint if exists filing_targets_period_chk;
alter table filing_targets add constraint filing_targets_period_chk check (end_date is null or end_date >= start_date);
comment on table filing_targets is 'Filing department collection targets (Mannveer). One row = one target period start_date..end_date: period_target = total second payment to collect in the period, daily_target = per working day. staff_id null = every filing officer.';
update filing_targets set start_date = '2026-12-11', end_date = '2026-12-20', period_target = 528000, daily_target = 66000,
  note = 'Mannveer 13 Dec 2026 – 11 to 20 Dec target for every filing officer', updated_at = now()
where staff_id is null and start_date = '2026-12-01';
