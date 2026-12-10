-- MasterBook meetings: NEW tables only (prefix mbm_). Changes nothing existing. Run once in Supabase > SQL Editor.
create extension if not exists btree_gist;
create table if not exists mbm_hosts(user_id uuid primary key references auth.users on delete cascade);
create table if not exists mbm_meeting_types(id uuid primary key default gen_random_uuid(), name text not null, duration_min int not null check(duration_min between 10 and 240), active boolean not null default true);
create table if not exists mbm_availability(id uuid primary key default gen_random_uuid(), weekday int not null check(weekday between 0 and 6), start_time time not null, end_time time not null);
create table if not exists mbm_time_off(id uuid primary key default gen_random_uuid(), starts_at timestamptz not null, ends_at timestamptz not null);
create table if not exists mbm_bookings(id uuid primary key default gen_random_uuid(), type_id uuid not null references mbm_meeting_types, starts_at timestamptz not null, ends_at timestamptz not null,
 client_name text not null, client_email text not null, client_phone text, note text, status text not null default 'confirmed' check(status in('confirmed','cancelled')),
 cancel_token uuid not null default gen_random_uuid(), created_at timestamptz default now(),
 constraint mbm_no_overlap exclude using gist(tstzrange(starts_at,ends_at) with &&) where (status='confirmed'));
create or replace function mbm_is_host() returns boolean language sql security definer set search_path=public stable as $$ select exists(select 1 from mbm_hosts where user_id=auth.uid()) $$;
alter table mbm_hosts enable row level security; alter table mbm_meeting_types enable row level security; alter table mbm_availability enable row level security; alter table mbm_time_off enable row level security; alter table mbm_bookings enable row level security;
drop policy if exists h_sel on mbm_hosts; create policy h_sel on mbm_hosts for select using(user_id=auth.uid());
drop policy if exists t_sel on mbm_meeting_types; create policy t_sel on mbm_meeting_types for select using(active or mbm_is_host());
drop policy if exists t_all on mbm_meeting_types; create policy t_all on mbm_meeting_types for all using(mbm_is_host()) with check(mbm_is_host());
drop policy if exists a_all on mbm_availability; create policy a_all on mbm_availability for all using(mbm_is_host()) with check(mbm_is_host());
drop policy if exists o_all on mbm_time_off; create policy o_all on mbm_time_off for all using(mbm_is_host()) with check(mbm_is_host());
drop policy if exists b_sel on mbm_bookings; create policy b_sel on mbm_bookings for select using(mbm_is_host());
drop policy if exists b_upd on mbm_bookings; create policy b_upd on mbm_bookings for update using(mbm_is_host()) with check(mbm_is_host());
-- no public insert/select on bookings: clients only use the functions below
create or replace function mbm_free_slots(p_day date,p_type uuid) returns table(slot timestamptz) language sql security definer set search_path=public as $$
 select s from mbm_meeting_types t join mbm_availability w on w.weekday=extract(dow from p_day)
 cross join lateral generate_series((p_day+w.start_time) at time zone 'Africa/Johannesburg',(p_day+w.end_time) at time zone 'Africa/Johannesburg'-make_interval(mins=>t.duration_min),make_interval(mins=>t.duration_min)) s
 where t.id=p_type and t.active and s>=now()+interval '2 hours'
 and not exists(select 1 from mbm_bookings b where b.status='confirmed' and tstzrange(b.starts_at,b.ends_at)&&tstzrange(s,s+make_interval(mins=>t.duration_min)))
 and not exists(select 1 from mbm_time_off o where tstzrange(o.starts_at,o.ends_at)&&tstzrange(s,s+make_interval(mins=>t.duration_min))) order by s $$;
create or replace function mbm_book(p_type uuid,p_start timestamptz,p_name text,p_email text,p_phone text,p_note text) returns json language plpgsql security definer set search_path=public as $$
declare d int; r mbm_bookings; begin
 if length(trim(coalesce(p_name,'')))<2 or p_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Please enter a valid name and email'; end if;
 if not exists(select 1 from mbm_free_slots((p_start at time zone 'Africa/Johannesburg')::date,p_type) where slot=p_start) then raise exception 'That time is no longer available'; end if;
 select duration_min into d from mbm_meeting_types where id=p_type;
 insert into mbm_bookings(type_id,starts_at,ends_at,client_name,client_email,client_phone,note) values(p_type,p_start,p_start+make_interval(mins=>d),left(trim(p_name),120),lower(trim(p_email)),left(p_phone,40),left(p_note,1000)) returning * into r;
 return json_build_object('id',r.id,'cancel_token',r.cancel_token,'starts_at',r.starts_at); end $$;
create or replace function mbm_cancel(p_token uuid) returns void language plpgsql security definer set search_path=public as $$
declare r mbm_bookings; begin select * into r from mbm_bookings where cancel_token=p_token and status='confirmed';
 if not found then raise exception 'Booking not found or already cancelled'; end if;
 if r.starts_at<now()+interval '24 hours' then raise exception 'Cancellations need at least 24 hours notice. Please contact us directly.'; end if;
 update mbm_bookings set status='cancelled' where id=r.id; end $$;
grant execute on function mbm_free_slots, mbm_book, mbm_cancel to anon, authenticated;
-- Starter data (edit later in Table Editor): meeting types and Mon-Fri 09:00-17:00
insert into mbm_meeting_types(name,duration_min) select 'Intro call',30 where not exists(select 1 from mbm_meeting_types);
insert into mbm_meeting_types(name,duration_min) select 'Discovery meeting',45 where (select count(*) from mbm_meeting_types)=1;
insert into mbm_availability(weekday,start_time,end_time) select d,'09:00','17:00' from generate_series(1,5) d where not exists(select 1 from mbm_availability);
-- Make the business owner the host (use the email you register with on #/host):
-- insert into mbm_hosts select id from auth.users where email='YOUR-EMAIL';

-- ===== Part 2: owner settings, email tracking (safe to re-run) =====
create table if not exists mbm_settings(id int primary key default 1 check(id=1), business_name text not null default 'MasterBook', owner_name text, notify_email text);
insert into mbm_settings(id) values(1) on conflict do nothing;
alter table mbm_settings enable row level security;
drop policy if exists s_all on mbm_settings; create policy s_all on mbm_settings for all using(mbm_is_host()) with check(mbm_is_host());
alter table mbm_bookings add column if not exists email_booked boolean not null default false;
alter table mbm_bookings add column if not exists email_cancelled boolean not null default false;
create or replace function mbm_public_info() returns json language sql security definer set search_path=public stable as $$ select json_build_object('business_name',business_name,'owner_name',owner_name) from mbm_settings where id=1 $$;
grant execute on function mbm_public_info to anon, authenticated;
