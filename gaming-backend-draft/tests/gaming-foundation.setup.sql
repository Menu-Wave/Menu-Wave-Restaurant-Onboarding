-- Run only in a new disposable database with Supabase roles already present.
create table public.restaurants (id bigint primary key, slug text unique not null, is_active boolean not null);
create table public.subscription_plans (id bigint primary key, code text not null, is_active boolean not null);
create table public.subscriptions (
  restaurant_id bigint primary key references public.restaurants(id),
  plan_id bigint not null references public.subscription_plans(id),
  status text not null,
  trial_end timestamptz,
  current_period_start timestamptz,
  current_period_end timestamptz
);
