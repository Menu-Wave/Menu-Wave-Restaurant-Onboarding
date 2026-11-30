insert into public.restaurants values (1, 'pilot', true), (2, 'other', true);
insert into public.subscription_plans values (1, 'growth', true), (2, 'starter', true);
insert into public.subscriptions values
  (1, 1, 'trialing', now() + interval '1 hour', null, null),
  (2, 1, 'trialing', now() + interval '1 hour', null, null);
insert into menu_wave_gaming.restaurant_settings (restaurant_id, enabled, pilot_allowed)
values (1, true, true), (2, true, false);

do $$
begin
  assert not public.menu_wave_gaming_status('pilot'), 'global gate must default off';
  assert not has_function_privilege('anon', 'public.menu_wave_gaming_status(text)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'public.menu_wave_gaming_status(text)', 'EXECUTE');
  assert not has_schema_privilege('anon', 'menu_wave_gaming', 'USAGE');
  assert has_function_privilege('service_role', 'public.menu_wave_gaming_status(text)', 'EXECUTE');
end
$$;

update menu_wave_gaming.platform_gate set enabled = true;
do $$
begin
  assert public.menu_wave_gaming_status('pilot'), 'valid Growth trial should pass';
  assert not public.menu_wave_gaming_status('other'), 'non-pilot tenant must be denied';

  update public.subscriptions set plan_id = 2 where restaurant_id = 1;
  assert not public.menu_wave_gaming_status('pilot'), 'Starter must be denied';

  update public.subscriptions set plan_id = 1, trial_end = now() where restaurant_id = 1;
  assert not public.menu_wave_gaming_status('pilot'), 'expired trial must be denied';

  update public.subscriptions
    set status = 'active', current_period_start = now() - interval '1 hour',
        current_period_end = now() + interval '1 hour' where restaurant_id = 1;
  assert public.menu_wave_gaming_status('pilot'), 'valid paid period should pass';

  update public.subscriptions set status = 'past_due' where restaurant_id = 1;
  assert not public.menu_wave_gaming_status('pilot'), 'past due must be denied';

  update public.subscriptions set status = 'active' where restaurant_id = 1;
  update menu_wave_gaming.restaurant_settings set enabled = false where restaurant_id = 1;
  assert not public.menu_wave_gaming_status('pilot'), 'opt-out must deny';
end
$$;

update menu_wave_gaming.restaurant_settings set enabled = true where restaurant_id = 1;
do $$
declare
  fixture_table uuid;
  fixture_parent uuid;
  fixture_child uuid;
  deadline timestamptz := now() + interval '4 minutes';
begin
  insert into menu_wave_gaming.tables(restaurant_id, number) values (1, 1) returning id into fixture_table;
  insert into menu_wave_gaming.visits(restaurant_id, table_id, credential_hash, expires_at)
  values (1, fixture_table, repeat('a', 64), deadline) returning id into fixture_parent;
  assert menu_wave_gaming.create_invite(repeat('a', 64), repeat('b', 64)) = deadline;
  fixture_child := menu_wave_gaming.join_invite(repeat('b', 64), repeat('c', 64));
  assert fixture_child is not null, 'valid invite should join';
  assert (select expires_at from menu_wave_gaming.visits where id = fixture_child) = deadline;
  assert (select parent_id from menu_wave_gaming.visits where id = fixture_child) = fixture_parent;
  assert menu_wave_gaming.join_invite(repeat('b', 64), repeat('d', 64)) is null, 'invite cannot be reused';
  assert menu_wave_gaming.create_invite(repeat('c', 64), repeat('d', 64)) is null, 'child cannot invite';
  assert menu_wave_gaming.create_invite(repeat('a', 64), repeat('d', 64)) is not null;
  assert menu_wave_gaming.create_invite(repeat('a', 64), repeat('e', 64)) is not null;
  assert menu_wave_gaming.create_invite(repeat('a', 64), repeat('f', 64)) is null, 'creation is throttled';
  update menu_wave_gaming.platform_gate set enabled = false;
  assert menu_wave_gaming.join_invite(repeat('d', 64), repeat('f', 64)) is null, 'kill switch blocks joins';
end
$$;
