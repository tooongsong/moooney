-- Day of the month a credit card's statement closes, 1–31. The balance on this
-- day is what the issuer reports, so it is the day to pay down before.
alter table payment_methods add column if not exists statement_day integer;
