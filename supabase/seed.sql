-- LeadTrack Seed Data (Reference Catalogs Only — Zero Real Customer Info)
-- Demonstration user accounts should be created through Supabase Auth Dashboard
-- or an Admin provisioning script using environment variables (never hardcoded keys).

insert into public.lead_stages (name, code, sort_order, is_terminal, terminal_outcome, color) values
  ('New', 'new', 1, false, null, '#2563EB'),
  ('Contacted', 'contacted', 2, false, null, '#0891B2'),
  ('Met', 'met', 3, false, null, '#0D9488'),
  ('Canvassing', 'canvassing', 4, false, null, '#7C3AED'),
  ('DO Meeting', 'do_meeting', 5, false, null, '#D97706'),
  ('Proposal Submitted', 'proposal_submitted', 6, false, null, '#4F46E5'),
  ('Policy Issued', 'policy_issued', 7, true, 'won', '#16A34A'),
  ('Lost', 'lost', 8, true, 'lost', '#DC2626')
on conflict (code) do nothing;

insert into public.products (name, code, category, description) values
  ('Term Shield Plan', 'TERM_SHIELD', 'Protection', 'Pure term protection plan with flexible riders'),
  ('Family Endowment Plus', 'ENDOW_PLUS', 'Savings', 'Combined life cover with guaranteed maturity savings'),
  ('Retirement Pension Care', 'PENSION_CARE', 'Retirement', 'Long-term annuity and retirement income plan'),
  ('Child Future Builder', 'CHILD_FUTURE', 'Education', 'Milestone-linked education savings protection'),
  ('Health Assurance Rider', 'HEALTH_ASSURE', 'Health', 'Comprehensive hospitalization and critical illness cover')
on conflict (code) do nothing;

insert into public.lead_sources (name, code, description) values
  ('Referral', 'REFERRAL', 'Existing policyholder or client referral'),
  ('Cold Outreach', 'COLD_CALL', 'Direct field canvassing or phone outreach'),
  ('Digital Inquiry', 'DIGITAL', 'Online web form or campaign inquiry'),
  ('Community Event', 'EVENT', 'Local seminar, camp, or awareness workshop'),
  ('Walk-In', 'WALK_IN', 'Direct office walk-in inquiry')
on conflict (code) do nothing;
