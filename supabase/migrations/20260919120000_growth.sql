-- Growth data is served through server-side Postgres connections only.
alter table auth_sessions drop constraint auth_sessions_role_check;
alter table auth_sessions add constraint auth_sessions_role_check
  check (role in ('admin', 'crm', 'growth', 'mentor'));

create schema growth;
revoke all on schema growth from public;

create table growth.settings (
  organization_id uuid primary key references organizations(id),
  activity_types text[] not null default array['Email','Call','WhatsApp','Meeting','Research','Note','Proposal','Other'],
  priorities text[] not null default array['Normal','High','Low'],
  sources text[] not null default array['Research','Referral','Inbound','Event','Other'],
  follow_up_rules jsonb not null default '{}',
  default_owner text,
  updated_by text not null,
  updated_at timestamptz not null default now()
);

create table growth.stages (
  organization_id uuid not null references organizations(id),
  code text not null,
  name text not null,
  position integer not null check (position > 0),
  kind text not null default 'active' check (kind in ('active','won','lost','nurture')),
  updated_by text not null,
  primary key (organization_id, code),
  unique (organization_id, name)
);

create function growth.seed_stages() returns trigger language plpgsql as $$
begin
  insert into growth.stages (organization_id, code, name, position, kind, updated_by)
  select new.id, lower(stage.name), stage.name, stage.position,
    case when stage.name in ('Won','Lost','Nurture') then lower(stage.name) else 'active' end,
    'migration'
  from unnest(array['Sourced','Researched','Ready','Contacted','Replied','Meeting',
    'Qualified','Proposal','Won','Lost','Nurture']) with ordinality as stage(name, position);
  return new;
end
$$;

create trigger growth_seed_stages after insert on organizations
for each row execute function growth.seed_stages();
insert into growth.stages (organization_id, code, name, position, kind, updated_by)
select o.id, lower(stage.name), stage.name, stage.position,
  case when stage.name in ('Won','Lost','Nurture') then lower(stage.name) else 'active' end, 'migration'
from organizations o cross join unnest(array['Sourced','Researched','Ready','Contacted',
  'Replied','Meeting','Qualified','Proposal','Won','Lost','Nurture'])
  with ordinality as stage(name, position);

create table growth.icps (
  organization_id uuid not null references organizations(id),
  id uuid not null default gen_random_uuid(),
  name text not null,
  description text,
  qualification_notes text,
  active boolean not null default true,
  created_by text not null,
  updated_by text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (organization_id,id)
);
create unique index growth_icp_name on growth.icps (organization_id,lower(name));

create table growth.companies (
  organization_id uuid not null references organizations(id),
  id uuid not null default gen_random_uuid(),
  icp_id uuid not null,
  name text not null,
  website text,
  domain text,
  industry text,
  city text,
  state text,
  country text,
  company_size text,
  source text not null,
  source_url text,
  research_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (organization_id,id),
  foreign key (organization_id,icp_id) references growth.icps
);
create unique index growth_company_domain on growth.companies (organization_id,domain)
  where domain is not null;

create table growth.contacts (
  organization_id uuid not null references organizations(id),
  id uuid not null default gen_random_uuid(),
  company_id uuid not null,
  name text not null,
  designation text,
  department text,
  email text,
  phone text,
  linkedin_url text,
  preferred_channel text,
  verification text not null default 'Unverified',
  do_not_contact boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (organization_id,id),
  unique (organization_id,company_id,id),
  foreign key (organization_id,company_id) references growth.companies
);
create unique index growth_contact_email on growth.contacts (organization_id,email)
  where email is not null;
create unique index growth_contact_phone on growth.contacts (organization_id,phone)
  where phone is not null;

create table growth.prospects (
  organization_id uuid not null references organizations(id),
  id uuid not null default gen_random_uuid(),
  company_id uuid not null,
  contact_id uuid not null,
  icp_id uuid not null,
  owner text not null check (length(trim(owner)) > 0),
  stage text not null,
  priority text not null,
  source text not null,
  last_interaction timestamptz,
  requirement text,
  potential_value numeric(14,2) check (potential_value >= 0),
  expected_close date,
  lost_reason text,
  nurture_reason text,
  nurture_date date,
  archived_at timestamptz,
  stage_since timestamptz not null default now(),
  assigned_at timestamptz not null default now(),
  created_by text not null,
  updated_by text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (organization_id,id),
  foreign key (organization_id,company_id,contact_id) references growth.contacts (organization_id,company_id,id),
  foreign key (organization_id,icp_id) references growth.icps,
  foreign key (organization_id,stage) references growth.stages
);
create index growth_prospect_owner on growth.prospects (organization_id,owner,stage) where archived_at is null;
create index growth_prospect_icp on growth.prospects (organization_id,icp_id);

create table growth.activities (
  organization_id uuid not null references organizations(id),
  id uuid not null default gen_random_uuid(),
  prospect_id uuid not null,
  type text not null,
  occurred_at timestamptz not null,
  owner text not null,
  summary text not null,
  outcome text,
  external_ref text,
  event text check (event in ('outreach','reply','stage','assignment','audit')),
  created_at timestamptz not null default now(),
  primary key (organization_id,id),
  foreign key (organization_id,prospect_id) references growth.prospects
);
create index growth_timeline on growth.activities (organization_id,prospect_id,occurred_at desc);

create table growth.follow_ups (
  organization_id uuid not null references organizations(id),
  id uuid not null default gen_random_uuid(),
  prospect_id uuid not null,
  owner text not null,
  action text not null,
  due_at timestamptz not null,
  status text not null default 'pending' check (status in ('pending','completed','skipped')),
  completion_note text,
  completed_at timestamptz,
  created_by text not null,
  created_at timestamptz not null default now(),
  primary key (organization_id,id),
  foreign key (organization_id,prospect_id) references growth.prospects
);
create index growth_follow_up_due on growth.follow_ups (organization_id,owner,due_at) where status = 'pending';
create index growth_follow_up_prospect on growth.follow_ups (organization_id,prospect_id,due_at);

create table growth.meetings (
  organization_id uuid not null references organizations(id),
  id uuid not null default gen_random_uuid(),
  prospect_id uuid not null,
  scheduled_at timestamptz not null,
  attendees text,
  type text not null,
  notes text,
  requirement text,
  budget text,
  timeline text,
  referrals text,
  next_step text,
  next_step_date timestamptz,
  completed_at timestamptz,
  created_by text not null,
  created_at timestamptz not null default now(),
  primary key (organization_id,id),
  foreign key (organization_id,prospect_id) references growth.prospects
);
create index growth_meeting_schedule on growth.meetings (organization_id,scheduled_at);
create index growth_meeting_prospect on growth.meetings (organization_id,prospect_id);

create table growth.opportunities (
  organization_id uuid not null references organizations(id),
  id uuid not null default gen_random_uuid(),
  prospect_id uuid not null,
  title text not null,
  requirement text,
  estimated_value numeric(14,2) check (estimated_value >= 0),
  actual_value numeric(14,2) check (actual_value >= 0),
  stage text not null,
  expected_close date,
  proposal_ref text,
  result_reason text,
  created_by text not null,
  updated_by text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (organization_id,id),
  foreign key (organization_id,prospect_id) references growth.prospects,
  foreign key (organization_id,stage) references growth.stages
);
create index growth_opportunity_prospect on growth.opportunities (organization_id,prospect_id);

create table growth.suppression (
  organization_id uuid not null references organizations(id),
  contact_id uuid not null,
  email text,
  reason text not null check (reason in ('Opted out','Bounced','Invalid','Do not contact','Other')),
  created_by text not null,
  created_at timestamptz not null default now(),
  primary key (organization_id,contact_id),
  foreign key (organization_id,contact_id) references growth.contacts
);

-- No browser-facing policy. Aarla's database owner connection uses the
-- application layer for verified staff identity and per-prospect authorization.
do $$
declare table_name text;
begin
  for table_name in select tablename from pg_tables where schemaname = 'growth'
  loop
    execute format('alter table growth.%I enable row level security', table_name);
  end loop;
end
$$;
