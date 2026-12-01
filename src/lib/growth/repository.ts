import "server-only";
import type { PoolClient, QueryResultRow } from "pg";
import { ORG_ID } from "@/lib/infra/db/ids";
import { query, withTransaction } from "@/lib/infra/db/pool";
import { ensureOrganization } from "@/lib/infra/db/ensure-tenant";
import { defaults, type Actor, type Activity, type Company, type Contact, type FollowUp,
  type Icp, type Meeting, type Opportunity, type Prospect, type Settings, type Stage } from "./model";

export type GrowthDb = {
  read: <T extends QueryResultRow>(sql: string, ...params: unknown[]) => Promise<T[]>;
};

function database(client?: PoolClient): GrowthDb {
  return {
    async read<T extends QueryResultRow>(sql: string, ...params: unknown[]) {
      const values = [ORG_ID, ...params];
      return client ? (await client.query<T>(sql, values)).rows : query<T>(sql, values);
    },
  };
}
export const growthDb = database();

export function growthTransaction<T>(fn: (db: GrowthDb) => Promise<T>) {
  return withTransaction(async client => {
    await ensureOrganization(client);
    // Serialize Growth mutations per tenant, including import duplicate checks.
    await client.query("select id from organizations where id = $1 for no key update", [ORG_ID]);
    return fn(database(client));
  });
}

export async function growthConfig(db = growthDb) {
  const stages = await db.read<Stage>("select * from growth.stages where organization_id=$1 order by position,name");
  const icps = await db.read<Icp>("select * from growth.icps where organization_id=$1 order by name");
  const [settings] = await db.read<Settings>("select * from growth.settings where organization_id=$1");
  return { stages, icps, settings: settings ?? defaults };
}

const prospectSelect = `
  select p.*, p.expected_close::text, p.nurture_date::text, c.name company, c.website, c.city, t.name contact, t.email, t.phone,
    i.name icp, s.name stage_name, s.kind, n.action next_action, n.due_at next_due
  from growth.prospects p
  join growth.companies c on (c.organization_id,c.id) = (p.organization_id,p.company_id)
  join growth.contacts t on (t.organization_id,t.id) = (p.organization_id,p.contact_id)
  join growth.icps i on (i.organization_id,i.id) = (p.organization_id,p.icp_id)
  join growth.stages s on (s.organization_id,s.code) = (p.organization_id,p.stage)
  left join lateral (
    select action,due_at from growth.follow_ups f
    where (f.organization_id,f.prospect_id) = (p.organization_id,p.id) and f.status='pending'
    order by due_at,id limit 1
  ) n on true
  where p.organization_id=$1 and ($2::text is null or p.owner=$2)`;

export function listProspects(actor: Actor, archived = false) {
  return growthDb.read<Prospect>(`${prospectSelect}
    and (p.archived_at is not null) = $3 order by p.created_at desc,p.id`,
    actor.role === "growth" ? actor.username : null, archived);
}

export async function getProspect(actor: Actor, id: string) {
  const [prospect] = await growthDb.read<Prospect>(`${prospectSelect} and p.id::text=$3`,
    actor.role === "growth" ? actor.username : null, id);
  if (!prospect) return null;
  const [[company], contacts, records] = await Promise.all([
    growthDb.read<Company>("select * from growth.companies where organization_id=$1 and id=$2", prospect.company_id),
    growthDb.read<Contact>(`select c.*,s.reason suppression_reason from growth.contacts c
      left join growth.suppression s on (s.organization_id,s.contact_id)=(c.organization_id,c.id)
      where c.organization_id=$1 and c.company_id=$2 order by c.name`, prospect.company_id),
    growthRecords(actor, id),
  ]);
  return { prospect, company, contacts, loadedAt: new Date(), ...records };
}

export async function growthRecords(actor: Actor, id?: string) {
  const filter = ` where r.organization_id=$1 and ($2::text is null or p.owner=$2)
    and ($3::text is null or p.id::text=$3) and ($3::text is not null or p.archived_at is null)`;
  const join = "join growth.prospects p on (p.organization_id,p.id)=(r.organization_id,r.prospect_id)";
  const owner = actor.role === "growth" ? actor.username : null;
  const [activities, followUps, meetings, opportunities] = await Promise.all([
    growthDb.read<Activity>(`select r.* from growth.activities r ${join} ${filter} order by r.occurred_at desc,r.created_at desc`, owner, id ?? null),
    growthDb.read<FollowUp>(`select r.* from growth.follow_ups r ${join} ${filter} order by r.due_at`, owner, id ?? null),
    growthDb.read<Meeting>(`select r.* from growth.meetings r ${join} ${filter} order by r.scheduled_at`, owner, id ?? null),
    growthDb.read<Opportunity>(`select r.*,s.kind,r.expected_close::text from growth.opportunities r ${join}
      join growth.stages s on (s.organization_id,s.code)=(r.organization_id,r.stage)
      ${filter} order by r.created_at desc`, owner, id ?? null),
  ]);
  return { activities, followUps, meetings, opportunities };
}
