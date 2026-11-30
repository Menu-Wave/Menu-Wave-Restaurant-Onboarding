-- Phase 1 draft. Apply only after validating the affected schema against deployment.
begin;

create schema menu_wave_gaming;
revoke all on schema menu_wave_gaming from public, anon, authenticated;

create table menu_wave_gaming.platform_gate (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default false
);
insert into menu_wave_gaming.platform_gate default values;

create table menu_wave_gaming.restaurant_settings (
  restaurant_id bigint primary key references public.restaurants(id),
  enabled boolean not null default false,
  pilot_allowed boolean not null default false,
  updated_by uuid references auth.users(id),
  updated_at timestamptz not null default now()
);

create table menu_wave_gaming.tables (
  id uuid primary key default gen_random_uuid(),
  restaurant_id bigint not null references public.restaurants(id),
  number integer not null check (number > 0),
  archived_at timestamptz,
  unique (restaurant_id, id)
);
create unique index gaming_active_table_number
  on menu_wave_gaming.tables (restaurant_id, number) where archived_at is null;

create table menu_wave_gaming.visits (
  id uuid primary key default gen_random_uuid(),
  restaurant_id bigint not null,
  table_id uuid not null,
  credential_hash text not null unique check (credential_hash ~ '^[0-9a-f]{64}$'),
  parent_id uuid,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null check (expires_at > created_at),
  revoked_at timestamptz,
  foreign key (restaurant_id, table_id) references menu_wave_gaming.tables(restaurant_id, id),
  unique (restaurant_id, table_id, id),
  foreign key (restaurant_id, table_id, parent_id) references menu_wave_gaming.visits(restaurant_id, table_id, id)
);

create index gaming_visits_parent on menu_wave_gaming.visits (parent_id);

create table menu_wave_gaming.invites (
  id uuid primary key default gen_random_uuid(),
  restaurant_id bigint not null,
  table_id uuid not null,
  visit_id uuid not null,
  code_hash text not null unique check (code_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null check (
    expires_at > created_at and expires_at <= created_at + interval '5 minutes'
  ),
  used_at timestamptz,
  foreign key (restaurant_id, table_id, visit_id) references menu_wave_gaming.visits(restaurant_id, table_id, id)
);
create index gaming_invites_visit on menu_wave_gaming.invites (visit_id, created_at);

create table menu_wave_gaming.sessions (
  id uuid primary key default gen_random_uuid(),
  restaurant_id bigint not null,
  table_id uuid not null,
  visit_id uuid not null,
  game text not null check (game in ('word-kitchen', 'snake', 'memory-match', 'quick-tap')),
  rules_version integer not null check (rules_version > 0),
  challenge jsonb not null,
  started_at timestamptz not null default now(),
  finalized_at timestamptz,
  foreign key (restaurant_id, table_id, visit_id) references menu_wave_gaming.visits(restaurant_id, table_id, id),
  unique (restaurant_id, table_id, game, id)
);
create index gaming_sessions_visit on menu_wave_gaming.sessions (visit_id, game, started_at);

create table menu_wave_gaming.awards (
  session_id uuid primary key,
  restaurant_id bigint not null,
  table_id uuid not null,
  game text not null,
  points smallint not null check (points between 0 and 100),
  awarded_at timestamptz not null default now(),
  foreign key (restaurant_id, table_id, game, session_id)
    references menu_wave_gaming.sessions(restaurant_id, table_id, game, id)
);
create index gaming_awards_table on menu_wave_gaming.awards (restaurant_id, table_id, game);

revoke all on all tables in schema menu_wave_gaming from public, anon, authenticated;
alter table menu_wave_gaming.platform_gate enable row level security;
alter table menu_wave_gaming.restaurant_settings enable row level security;
alter table menu_wave_gaming.tables enable row level security;
alter table menu_wave_gaming.visits enable row level security;
alter table menu_wave_gaming.invites enable row level security;
alter table menu_wave_gaming.sessions enable row level security;
alter table menu_wave_gaming.awards enable row level security;

create function public.menu_wave_gaming_status(restaurant_slug text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.restaurants restaurant
    join menu_wave_gaming.restaurant_settings settings on settings.restaurant_id = restaurant.id
    join public.subscriptions subscription on subscription.restaurant_id = restaurant.id
    join public.subscription_plans plan on plan.id = subscription.plan_id
    cross join menu_wave_gaming.platform_gate gate
    where restaurant.slug = restaurant_slug and restaurant.is_active and gate.enabled
      and settings.enabled and settings.pilot_allowed and plan.is_active and plan.code in ('growth', 'pro')
      and (
        (subscription.status = 'trialing' and subscription.trial_end > now())
        or (subscription.status = 'active'
            and subscription.current_period_start <= now() and subscription.current_period_end > now())
      )
  );
$$;
-- Paid-through cancellation awaits verification of the provider's persisted lifecycle fields.
revoke all on function public.menu_wave_gaming_status(text) from public, anon, authenticated;
grant execute on function public.menu_wave_gaming_status(text) to service_role;

-- Internal operations. Callers pass digests produced by a trusted gateway.
-- Keep these routines private until the complete cookie and claim flow is wired.
create function menu_wave_gaming.create_invite(owner_hash text, invite_hash text)
returns timestamptz
language plpgsql set search_path = ''
as $$
declare
  parent menu_wave_gaming.visits%rowtype;
  deadline timestamptz;
  issued_at timestamptz;
begin
  select * into parent
  from menu_wave_gaming.visits
  where credential_hash = owner_hash and parent_id is null
  for update;

  if not found then
    return null;
  end if;
  issued_at := clock_timestamp();
  if parent.revoked_at is not null or parent.expires_at <= issued_at
     or not exists (
       select 1 from menu_wave_gaming.tables t join public.restaurants r on r.id = t.restaurant_id
       where t.id = parent.table_id and t.archived_at is null
         and public.menu_wave_gaming_status(r.slug)
     )
     or (select count(*) from menu_wave_gaming.visits where parent_id = parent.id) >= 8
     or (select count(*) from menu_wave_gaming.invites
          where visit_id = parent.id and used_at is null and expires_at > issued_at) >= 4
     or (select count(*) from menu_wave_gaming.invites
          where visit_id = parent.id and created_at > issued_at - interval '1 minute') >= 3 then
    return null;
  end if;

  deadline := least(parent.expires_at, issued_at + interval '5 minutes');
  insert into menu_wave_gaming.invites (restaurant_id, table_id, visit_id, code_hash, created_at, expires_at)
  values (parent.restaurant_id, parent.table_id, parent.id, invite_hash, issued_at, deadline);
  return deadline;
end;
$$;

create function menu_wave_gaming.join_invite(invite_hash text, visitor_hash text)
returns uuid
language plpgsql set search_path = ''
as $$
declare
  parent menu_wave_gaming.visits%rowtype;
  invite menu_wave_gaming.invites%rowtype;
  child_id uuid;
  joined_at timestamptz := clock_timestamp();
begin
  select * into invite from menu_wave_gaming.invites where code_hash = invite_hash;
  if not found then
    return null;
  end if;

  -- Serialize joins and invite generation for the same parent in one lock order.
  select * into parent from menu_wave_gaming.visits where id = invite.visit_id for update;
  select * into invite from menu_wave_gaming.invites where id = invite.id for update;
  joined_at := clock_timestamp();

  if not found or invite.used_at is not null or invite.expires_at <= joined_at
     or parent.revoked_at is not null or parent.expires_at <= joined_at
     or not exists (
       select 1 from menu_wave_gaming.tables t join public.restaurants r on r.id = t.restaurant_id
       where t.id = parent.table_id and t.archived_at is null
         and public.menu_wave_gaming_status(r.slug)
     )
     or (select count(*) from menu_wave_gaming.visits where parent_id = parent.id) >= 8 then
    return null;
  end if;

  insert into menu_wave_gaming.visits (restaurant_id, table_id, credential_hash, parent_id, created_at, expires_at)
  values (parent.restaurant_id, parent.table_id, visitor_hash, parent.id, joined_at, parent.expires_at)
  returning id into child_id;
  update menu_wave_gaming.invites set used_at = joined_at where id = invite.id;
  return child_id;
end;
$$;

revoke all on function menu_wave_gaming.create_invite(text, text) from public, anon, authenticated;
revoke all on function menu_wave_gaming.join_invite(text, text) from public, anon, authenticated;

commit;
