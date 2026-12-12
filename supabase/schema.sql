-- ============================================================================
-- Personal Khata, Loan & WhatsApp Alert Application
-- Supabase (PostgreSQL) Database Schema
-- ============================================================================

-- Enable UUID generation extension if not already enabled
create extension if not exists "pgcrypto";

-- Shared trigger function to automatically maintain updated_at timestamps
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- 1. LOANS & UDHAAR TRACKER
-- ----------------------------------------------------------------------------
create table if not exists public.loans (
  id uuid primary key default gen_random_uuid(),
  person_name text not null,
  phone_number text,
  amount numeric(12, 2) not null check (amount > 0),
  reason text not null default '',
  loan_type text not null default 'payable' check (loan_type in ('payable', 'receivable')),
  due_date date not null,
  status text not null default 'pending' check (status in ('pending', 'cleared')),
  cleared_at timestamptz,
  last_alerted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_loans_status_due_date
  on public.loans (status, due_date asc);

drop trigger if exists trg_loans_updated_at on public.loans;
create trigger trg_loans_updated_at
  before update on public.loans
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 2. BILLS & RECURRING DUES
-- ----------------------------------------------------------------------------
create table if not exists public.bills (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  category text not null default 'Utility',
  amount numeric(12, 2) not null check (amount > 0),
  due_date date not null,
  recurrence text not null default 'monthly' check (recurrence in ('none', 'weekly', 'monthly', 'quarterly', 'yearly')),
  status text not null default 'unpaid' check (status in ('unpaid', 'paid')),
  paid_at timestamptz,
  last_alerted_at timestamptz,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_bills_status_due_date
  on public.bills (status, due_date asc);

drop trigger if exists trg_bills_updated_at on public.bills;
create trigger trg_bills_updated_at
  before update on public.bills
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 3. INCOME SOURCE LOG
-- ----------------------------------------------------------------------------
create table if not exists public.income_sources (
  id uuid primary key default gen_random_uuid(),
  source_type text not null check (source_type in ('Client', 'Salary', 'Repayment', 'Other')),
  source_name text not null,
  amount numeric(12, 2) not null check (amount > 0),
  received_date date not null default current_date,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_income_sources_received_date
  on public.income_sources (received_date desc);

drop trigger if exists trg_income_sources_updated_at on public.income_sources;
create trigger trg_income_sources_updated_at
  before update on public.income_sources
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 4. CUSTOM WHATSAPP REMINDERS
-- ----------------------------------------------------------------------------
create table if not exists public.custom_reminders (
  id uuid primary key default gen_random_uuid(),
  title text not null default 'Custom Reminder',
  recipient_phone text,
  message text not null,
  scheduled_at timestamptz not null,
  status text not null default 'pending' check (status in ('pending', 'sent', 'failed', 'cancelled')),
  sent_at timestamptz,
  error_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_custom_reminders_pending_schedule
  on public.custom_reminders (status, scheduled_at asc);

drop trigger if exists trg_custom_reminders_updated_at on public.custom_reminders;
create trigger trg_custom_reminders_updated_at
  before update on public.custom_reminders
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- ROW LEVEL SECURITY (RLS)
-- The Node.js backend uses SUPABASE_SERVICE_ROLE_KEY which bypasses RLS.
-- Enabling RLS keeps tables locked down from public anon API access by default.
-- ----------------------------------------------------------------------------
alter table public.loans enable row level security;
alter table public.bills enable row level security;
alter table public.income_sources enable row level security;
alter table public.custom_reminders enable row level security;
