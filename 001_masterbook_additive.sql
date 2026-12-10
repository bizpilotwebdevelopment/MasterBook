-- MASTER BOOK: ADDITIVE migration. Creates only new mb_* objects; drops/changes nothing existing.
-- Run in Supabase > SQL Editor. Safe to re-run.
create extension if not exists btree_gist;
create table if not exists mb_profiles(id uuid primary key references auth.users on delete cascade, full_name text, role text not null default 'investor' check(role in('investor','adviser','admin')), created_at timestamptz default now());
create table if not exists mb_advisers(id uuid primary key default gen_random_uuid(), user_id uuid unique not null references auth.users on delete cascade,
 display_name text not null, bio text, expertise text, consult_type text default 'Initial consultation', location text, fsp_number text,
 price_zar numeric(10,2) not null default 0, duration_min int not null default 60 check(duration_min between 15 and 240),
 verification_status text not null default 'pending' check(verification_status in('pending','listed_unverified','verified','suspended')), created_at timestamptz default now());
create table if not exists mb_availability(id uuid primary key default gen_random_uuid(), adviser_id uuid not null references mb_advisers on delete cascade, weekday int not null check(weekday between 0 and 6), start_time time not null, end_time time not null);
create table if not exists mb_time_off(id uuid primary key default gen_random_uuid(), adviser_id uuid not null references mb_advisers on delete cascade, starts_at timestamptz not null, ends_at timestamptz not null);
create table if not exists mb_appointments(id uuid primary key default gen_random_uuid(), adviser_id uuid not null references mb_advisers, investor_id uuid not null references auth.users,
 starts_at timestamptz not null, ends_at timestamptz not null, status text not null default 'confirmed' check(status in('confirmed','cancelled','completed')), created_at timestamptz default now(),
 constraint mb_no_double_booking exclude using gist(adviser_id with =, tstzrange(starts_at,ends_at) with &&) where (status='confirmed'));
create or replace function mb_is_admin() returns boolean language sql security definer set search_path=public stable as $$ select exists(select 1 from mb_profiles where id=auth.uid() and role='admin') $$;
-- new users are always 'investor'; roles can only be changed by an admin in the dashboard/SQL
create or replace function mb_new_user() returns trigger language plpgsql security definer set search_path=public as $$ begin insert into mb_profiles(id,full_name) values(new.id,new.raw_user_meta_data->>'full_name') on conflict do nothing; return new; end $$;
drop trigger if exists mb_on_signup on auth.users; create trigger mb_on_signup after insert on auth.users for each row execute function mb_new_user();
alter table mb_profiles enable row level security; alter table mb_advisers enable row level security; alter table mb_availability enable row level security; alter table mb_time_off enable row level security; alter table mb_appointments enable row level security;
drop policy if exists p_prof_sel on mb_profiles; create policy p_prof_sel on mb_profiles for select using(id=auth.uid() or mb_is_admin());
drop policy if exists p_prof_upd on mb_profiles; create policy p_prof_upd on mb_profiles for update using(id=auth.uid()) with check(id=auth.uid() and role=(select role from mb_profiles where id=auth.uid()));
drop policy if exists p_adv_sel on mb_advisers; create policy p_adv_sel on mb_advisers for select using(verification_status in('listed_unverified','verified') or user_id=auth.uid() or mb_is_admin());
drop policy if exists p_adv_ins on mb_advisers; create policy p_adv_ins on mb_advisers for insert with check(user_id=auth.uid() and verification_status='pending');
drop policy if exists p_adv_upd on mb_advisers; create policy p_adv_upd on mb_advisers for update using(user_id=auth.uid() or mb_is_admin()) with check(mb_is_admin() or (user_id=auth.uid() and verification_status=(select verification_status from mb_advisers where user_id=auth.uid())));
drop policy if exists p_av_all on mb_availability; create policy p_av_all on mb_availability for all using(exists(select 1 from mb_advisers a where a.id=adviser_id and (a.user_id=auth.uid() or mb_is_admin()))) with check(exists(select 1 from mb_advisers a where a.id=adviser_id and a.user_id=auth.uid()));
drop policy if exists p_to_all on mb_time_off; create policy p_to_all on mb_time_off for all using(exists(select 1 from mb_advisers a where a.id=adviser_id and a.user_id=auth.uid())) with check(exists(select 1 from mb_advisers a where a.id=adviser_id and a.user_id=auth.uid()));
drop policy if exists p_ap_sel on mb_appointments; create policy p_ap_sel on mb_appointments for select using(investor_id=auth.uid() or mb_is_admin() or exists(select 1 from mb_advisers a where a.id=adviser_id and a.user_id=auth.uid()));
drop policy if exists p_ap_upd on mb_appointments; create policy p_ap_upd on mb_appointments for update using(investor_id=auth.uid() or mb_is_admin() or exists(select 1 from mb_advisers a where a.id=adviser_id and a.user_id=auth.uid())) with check(status in('cancelled','completed'));
-- (no insert policy: bookings are created only through mb_book below)
create or replace function mb_free_slots(p_adviser uuid,p_day date) returns table(slot timestamptz) language sql security definer set search_path=public as $$
 select s from mb_advisers a join mb_availability w on w.adviser_id=a.id and w.weekday=extract(dow from p_day)
 cross join lateral generate_series((p_day+w.start_time) at time zone 'Africa/Johannesburg',(p_day+w.end_time) at time zone 'Africa/Johannesburg'-make_interval(mins=>a.duration_min),make_interval(mins=>a.duration_min)) s
 where a.id=p_adviser and a.verification_status in('listed_unverified','verified') and s>now()
 and not exists(select 1 from mb_appointments x where x.adviser_id=a.id and x.status='confirmed' and tstzrange(x.starts_at,x.ends_at)&&tstzrange(s,s+make_interval(mins=>a.duration_min)))
 and not exists(select 1 from mb_time_off t where t.adviser_id=a.id and tstzrange(t.starts_at,t.ends_at)&&tstzrange(s,s+make_interval(mins=>a.duration_min))) order by s $$;
create or replace function mb_book(p_adviser uuid,p_start timestamptz) returns uuid language plpgsql security definer set search_path=public as $$
declare d int; id uuid; begin
 if auth.uid() is null then raise exception 'Please log in'; end if;
 if exists(select 1 from mb_advisers where id=p_adviser and user_id=auth.uid()) then raise exception 'You cannot book yourself'; end if;
 if not exists(select 1 from mb_free_slots(p_adviser,(p_start at time zone 'Africa/Johannesburg')::date) where slot=p_start) then raise exception 'That time is no longer available'; end if;
 select duration_min into d from mb_advisers where id=p_adviser;
 insert into mb_appointments(adviser_id,investor_id,starts_at,ends_at) values(p_adviser,auth.uid(),p_start,p_start+make_interval(mins=>d)) returning mb_appointments.id into id; return id; end $$;
grant execute on function mb_free_slots,mb_book to authenticated; grant execute on function mb_free_slots to anon;
-- To make yourself admin (run once, using YOUR user id from Authentication > Users):
-- update mb_profiles set role='admin' where id='YOUR-USER-UUID';
