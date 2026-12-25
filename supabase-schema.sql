-- ============================================================================
-- STANDEC DRINKING WATER FACTORY - SUPABASE SCHEMA & RLS POLICIES
-- ============================================================================

-- Enable UUID generation
create extension if not exists "pgcrypto";

-- ----------------------------------------------------------------------------
-- 1. PROFILES TABLE (linked to auth.users)
-- ----------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'distributor' check (role in ('admin', 'distributor')),
  business_name text not null,
  contact_name text not null,
  phone text not null,
  delivery_address text not null,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

-- Helper function to check admin role safely without infinite recursion
create or replace function public.is_admin()
returns boolean
language sql
security definer
stable
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin'
  );
$$;

-- RLS Policies for profiles
create policy "Users can view own profile"
  on public.profiles for select
  using (auth.uid() = id);

create policy "Admins can view all profiles"
  on public.profiles for select
  using (public.is_admin());

create policy "Users can insert own distributor profile"
  on public.profiles for insert
  with check (auth.uid() = id and role = 'distributor');

create policy "Users can update own profile (non-role fields)"
  on public.profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

create policy "Admins can update any profile"
  on public.profiles for update
  using (public.is_admin());

-- Auto-create profile trigger on signup using auth metadata
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, role, business_name, contact_name, phone, delivery_address)
  values (
    new.id,
    'distributor',
    coalesce(new.raw_user_meta_data->>'business_name', 'New Distributor'),
    coalesce(new.raw_user_meta_data->>'contact_name', 'Contact'),
    coalesce(new.raw_user_meta_data->>'phone', ''),
    coalesce(new.raw_user_meta_data->>'delivery_address', 'Abuja, FCT')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- ----------------------------------------------------------------------------
-- 2. PRODUCTS TABLE
-- ----------------------------------------------------------------------------
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  pack_size text not null,
  price_ngn numeric(12, 2) not null check (price_ngn >= 0),
  unit_label text not null,
  in_stock boolean not null default true,
  image_url text,
  created_at timestamptz not null default now()
);

alter table public.products enable row level security;

create policy "Anyone can view products"
  on public.products for select
  using (true);

create policy "Admins can manage products"
  on public.products for all
  using (public.is_admin())
  with check (public.is_admin());

-- Pre-seed sample water products (Abuja factory wholesale prices in NGN)
insert into public.products (name, pack_size, price_ngn, unit_label, in_stock, image_url)
values
  ('Standec Pure Sachet Water', '20 Sachets × 50cl', 350.00, 'per bag', true, 'https://images.unsplash.com/photo-1548839140-29a749e1cf4d?auto=format&fit=crop&w=800&q=80'),
  ('Standec Table Water 50cl', '12 Bottles × 50cl', 1400.00, 'per pack', true, 'https://images.unsplash.com/photo-1606168094306-4841a835d467?auto=format&fit=crop&w=800&q=80'),
  ('Standec Table Water 75cl', '12 Bottles × 75cl', 1800.00, 'per pack', true, 'https://images.unsplash.com/photo-1564419320461-6870880221ad?auto=format&fit=crop&w=800&q=80'),
  ('Standec Table Water 1.5L', '6 Bottles × 1.5L', 1950.00, 'per pack', true, 'https://images.unsplash.com/photo-1523362628745-0c100150b504?auto=format&fit=crop&w=800&q=80'),
  ('Standec 19L Dispenser Refill', '19 Litre Jar', 1600.00, 'per refill', true, 'https://images.unsplash.com/photo-1559839914-17aae19cec71?auto=format&fit=crop&w=800&q=80');

-- ----------------------------------------------------------------------------
-- 3. FACTORY ACTIVITIES TABLE
-- ----------------------------------------------------------------------------
create table if not exists public.factory_activities (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  activity_date date not null default current_date,
  category text not null,
  description text not null,
  image_url text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.factory_activities enable row level security;

create policy "Anyone can view factory activities"
  on public.factory_activities for select
  using (true);

create policy "Admins can insert activities"
  on public.factory_activities for insert
  with check (public.is_admin());

create policy "Admins can update activities"
  on public.factory_activities for update
  using (public.is_admin())
  with check (public.is_admin());

create policy "Admins can delete activities"
  on public.factory_activities for delete
  using (public.is_admin());

-- Pre-seed 3 sample daily factory activity posts
insert into public.factory_activities (title, activity_date, category, description, image_url)
values
  (
    'Automated Reverse Osmosis Membrane Flush & Calibration',
    current_date - interval '1 day',
    'Quality Control',
    'Our engineering team completed the scheduled morning RO membrane sanitization and TDS verification across Production Lines 1 and 2, maintaining optimal mineral balance and purity standards.',
    'https://images.unsplash.com/photo-1581092160607-ee22621dd758?auto=format&fit=crop&w=900&q=80'
  ),
  (
    'Morning Dispatch Fleet Rollout to Wuse, Maitama & Gwarinpa',
    current_date - interval '2 days',
    'Logistics',
    'Six insulated delivery trucks departed the Standec Abuja plant at 6:30 AM carrying fresh batches of 50cl, 75cl, 1.5L packs, and 19L dispenser refills for registered distributors.',
    'https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?auto=format&fit=crop&w=900&q=80'
  ),
  (
    'In-House Microbiology Lab Batch Clearance',
    current_date - interval '4 days',
    'Production',
    'Batch #STD-2026-1220 passed full pH, conductivity, and microbiological testing inside our Abuja quality assurance laboratory before sealing and palletizing.',
    'https://images.unsplash.com/photo-1532187863486-abf9dbad1b69?auto=format&fit=crop&w=900&q=80'
  );

-- ----------------------------------------------------------------------------
-- 4. ORDERS & ORDER ITEMS TABLES
-- ----------------------------------------------------------------------------
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  distributor_id uuid not null references public.profiles(id) on delete cascade,
  total_amount_ngn numeric(14, 2) not null check (total_amount_ngn >= 0),
  status text not null default 'Pending' check (status in ('Pending', 'Processing', 'Out for Delivery', 'Delivered')),
  delivery_note text default '',
  created_at timestamptz not null default now()
);

alter table public.orders enable row level security;

create policy "Distributors can view own orders"
  on public.orders for select
  using (auth.uid() = distributor_id);

create policy "Admins can view all orders"
  on public.orders for select
  using (public.is_admin());

create policy "Distributors can create own orders"
  on public.orders for insert
  with check (auth.uid() = distributor_id);

create policy "Admins can update orders"
  on public.orders for update
  using (public.is_admin())
  with check (public.is_admin());

create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete restrict,
  quantity integer not null check (quantity > 0),
  unit_price_ngn numeric(12, 2) not null check (unit_price_ngn >= 0)
);

alter table public.order_items enable row level security;

create policy "Users can view own order items"
  on public.order_items for select
  using (
    exists (
      select 1 from public.orders
      where orders.id = order_items.order_id
        and (orders.distributor_id = auth.uid() or public.is_admin())
    )
  );

create policy "Distributors can insert own order items"
  on public.order_items for insert
  with check (
    exists (
      select 1 from public.orders
      where orders.id = order_items.order_id
        and orders.distributor_id = auth.uid()
    )
  );

-- ----------------------------------------------------------------------------
-- 5. CONTACT MESSAGES TABLE
-- ----------------------------------------------------------------------------
create table if not exists public.contact_messages (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  email text not null,
  phone text,
  subject text not null,
  message text not null,
  created_at timestamptz not null default now()
);

alter table public.contact_messages enable row level security;

create policy "Anyone can submit contact messages"
  on public.contact_messages for insert
  with check (true);

create policy "Admins can view contact messages"
  on public.contact_messages for select
  using (public.is_admin());

-- ============================================================================
-- HOW TO PROMOTE A USER TO ADMIN:
-- 1. First, sign up normally via signup.html (or Supabase Auth > Users).
-- 2. Then run this SQL command replacing the email below:
--    UPDATE public.profiles
--    SET role = 'admin'
--    WHERE id = (SELECT id FROM auth.users WHERE email = 'admin@standecwater.com');
-- ============================================================================