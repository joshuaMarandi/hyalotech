-- Buyer self-registration: the server inserts an unverified profile; approvers are told,
-- only they can verify, and the buyer is told once verified.
select tests.set('rb', tests.create_user('selfbuyer@hyalo.test', 'buyer')::text);
select tests.set('ra', tests.create_user('admin41@hyalo.test', 'admin')::text);
select tests.set('rf', tests.create_user('farmer41@hyalo.test', 'farmer')::text);

-- As the registration server does (service role, no signed-in user).
insert into public.buyer_profiles (profile_id, business_name, buyer_type, phone, self_registered, verified_at)
values (tests.get('rb'), 'Lake Zone Traders', 'local', '+255700555666', true, now());
select tests.ok((select verified_at is null from public.buyer_profiles where profile_id = tests.get('rb')),
  'a self-registered profile starts unverified even if verified_at is sent');
select tests.ok((select count(*) = 1 from public.notifications where user_id = tests.get('ra') and kind = 'buyer_registered'),
  'admins are told a new buyer is waiting');
select tests.ok((select count(*) = 0 from public.notifications where user_id = tests.get('rf') and kind = 'buyer_registered'),
  'people who cannot verify buyers are not told');

select tests.login(tests.get('rb'));
select tests.throws($$select public.set_buyer_verified(tests.get('rb'), true)$$, 'a buyer cannot verify themselves');
update public.buyer_profiles set verified_at = now() where profile_id = tests.get('rb');
select tests.ok((select verified_at is null from public.buyer_profiles where profile_id = tests.get('rb')),
  'a buyer editing their profile cannot set the verified mark');

select tests.login(tests.get('ra'));
select tests.ok((select count(*) = 1 from public.buyer_profiles_list where id = tests.get('rb') and self_registered and full_name is not null),
  'admins see the buyer in the list');
select public.set_buyer_verified(tests.get('rb'), true);
select tests.ok((select verified_at is not null and verified_by = tests.get('ra') from public.buyer_profiles where profile_id = tests.get('rb')),
  'an admin verifies the buyer');
select tests.logout();
select tests.ok((select count(*) = 1 from public.notifications where user_id = tests.get('rb') and kind = 'buyer_verified'),
  'the buyer is told once verified');

select tests.login(tests.get('rf'));
select tests.ok((select count(*) = 0 from public.buyer_profiles_list), 'farmers do not see buyer profiles');
select tests.logout();
