import "server-only";
import { duplicateKeys, csvFields } from "./csv";
import { assertEditor, canEditProspect, GrowthError, parseDateTime, type Actor, type Settings, type Stage } from "./model";
import { growthConfig, growthTransaction, type GrowthDb } from "./repository";

type Fields = Record<string, string>;
type Context = { actor: Actor; owners: string[] };
type LockedProspect = { id: string; owner: string; stage: string; kind: Stage["kind"]; archived_at: Date | null; contact_id: string; company_id: string; priority: string };
const companyFields = ["industry", "city", "state", "country", "company_size", "source_url", "research_notes"];
const contactFields = ["designation", "department", "linkedin_url", "preferred_channel"];
const suppressionReasons = ["Opted out", "Bounced", "Invalid", "Do not contact", "Other"];

function required(value: string | undefined, label: string) {
  if (!value?.trim()) throw new GrowthError(`${label} is required.`);
  return value.trim();
}

function choice(value: string | undefined, options: string[], label: string) {
  if (!value || !options.includes(value)) throw new GrowthError(`Choose a valid ${label}.`);
  return value;
}

function money(value?: string) {
  if (!value) return null;
  if (!/^\d{1,12}(\.\d{1,2})?$/.test(value)) throw new GrowthError("Enter a valid non-negative amount.");
  return value;
}

function date(value?: string) {
  if (!value) return null;
  parseDateTime(`${value}T12:00`);
  return value;
}

export function fieldsFromForm(form: FormData): Fields {
  const fields: Fields = Object.create(null);
  for (const [key, value] of form) {
    if (typeof value !== "string" || key.startsWith("$ACTION")) continue;
    if (value.length > 10_000) throw new GrowthError("Each field is limited to 10,000 characters.");
    fields[key] = value.trim();
  }
  return fields;
}

async function audit(db: GrowthDb, id: string, actor: Actor, summary: string, event = "audit") {
  await db.read(`insert into growth.activities (organization_id,prospect_id,type,occurred_at,owner,summary,event)
    values ($1,$2,'Audit',now(),$3,$4,$5)`, id, actor.username, summary, event);
}

async function editable(db: GrowthDb, id: string, actor: Actor) {
  const [prospect] = await db.read<LockedProspect>(`select p.*,s.kind from growth.prospects p
    join growth.stages s on (s.organization_id,s.code)=(p.organization_id,p.stage)
    where p.organization_id=$1 and p.id::text=$2`, id);
  if (!prospect || !canEditProspect(actor, prospect)) throw new GrowthError("This prospect is unavailable for editing.");
  return prospect;
}

async function addFollowUp(db: GrowthDb, prospect: Pick<LockedProspect, "id"|"owner">, actor: Actor, action: string, due: Date) {
  await db.read(`insert into growth.follow_ups (organization_id,prospect_id,owner,action,due_at,created_by)
    values ($1,$2,$3,$4,$5,$6)`, prospect.id, prospect.owner, action, due, actor.username);
}

async function nextFollowUp(db: GrowthDb, prospect: LockedProspect, actor: Actor, fields: Fields) {
  if (fields.next_action || fields.next_due) {
    if (prospect.kind !== "active") throw new GrowthError("Reopen this prospect before scheduling a follow-up.");
    await addFollowUp(db, prospect, actor, required(fields.next_action, "Next action"),
      parseDateTime(required(fields.next_due, "Next-action date")));
  }
}

async function requirePending(db: GrowthDb, id: string) {
  const [row] = await db.read(`select 1 from growth.follow_ups
    where organization_id=$1 and prospect_id=$2 and status='pending' limit 1`, id);
  if (!row) throw new GrowthError("Add a next action and due date to keep this prospect active.");
}

async function checkDuplicate(db: GrowthDb, keys: ReturnType<typeof duplicateKeys>, company?: string, contact?: string) {
  const [match] = await db.read(`select 1 from growth.companies
      where organization_id=$1 and domain=$2 and id::text is distinct from $5
    union all select 1 from growth.contacts
      where organization_id=$1 and (email=$3 or phone=$4) and id::text is distinct from $6
    limit 1`, keys.domain, keys.email, keys.phone, company ?? null, contact ?? null);
  if (match) throw new GrowthError("Likely duplicate · domain, email or phone already exists.");
}

function validateNew(fields: Fields) {
  required(fields.company, "Company name");
  required(fields.contact, "Contact name");
  return duplicateKeys({ website: fields.website ?? "", email: fields.email ?? "", phone: fields.phone ?? "" });
}

async function createProspect(db: GrowthDb, context: Context, fields: Fields, config: Awaited<ReturnType<typeof growthConfig>>) {
  const { actor, owners } = context;
  const keys = validateNew(fields);
  await checkDuplicate(db, keys);
  const icp = choice(fields.icp_id, config.icps.filter(item => item.active).map(item => item.id), "active ICP");
  const owner = actor.role === "admin"
    ? choice(fields.owner || config.settings.default_owner || actor.username, owners, "owner") : actor.username;
  const source = choice(fields.source, config.settings.sources, "lead source");
  const priority = choice(fields.priority, config.settings.priorities, "priority");
  const due = parseDateTime(required(fields.next_due, "Next-action date"));
  const action = required(fields.next_action, "Next action");
  const [company] = await db.read<{id:string}>(`insert into growth.companies
    (organization_id,icp_id,name,website,domain,source,industry,city,state,country,company_size,source_url,research_notes)
    values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) returning id`,
    icp, fields.company, fields.website || null, keys.domain, source, ...companyFields.map(key => fields[key] || null));
  const [contact] = await db.read<{id:string}>(`insert into growth.contacts
    (organization_id,company_id,name,email,phone,designation,department,linkedin_url,preferred_channel)
    values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id`,
    company.id, fields.contact, keys.email, keys.phone, ...contactFields.map(key => fields[key] || null));
  const [prospect] = await db.read<{id:string}>(`insert into growth.prospects
    (organization_id,company_id,contact_id,icp_id,owner,stage,priority,source,created_by,updated_by)
    values ($1,$2,$3,$4,$5,'sourced',$6,$7,$8,$8) returning id`,
    company.id, contact.id, icp, owner, priority, source, actor.username);
  await addFollowUp(db, { ...prospect, owner }, actor, action, due);
  await audit(db, prospect.id, actor, `Created and assigned to ${owner}`, "assignment");
  return prospect.id;
}

async function stageChange(db: GrowthDb, actor: Actor, prospect: LockedProspect, stage: Stage, fields: Fields) {
  await nextFollowUp(db, { ...prospect, kind: stage.kind }, actor, fields);
  if (stage.kind === "active") await requirePending(db, prospect.id);
  const lost = stage.kind === "lost" ? required(fields.reason, "Lost reason") : null;
  const nurture = stage.kind === "nurture" ? required(fields.reason, "Nurture reason") : null;
  const nurtureDate = nurture ? date(required(fields.nurture_date, "Nurture date")) : null;
  await db.read(`update growth.prospects set stage=$3, stage_since=case when stage=$3 then stage_since else now() end,
    lost_reason=$4,nurture_reason=$5,nurture_date=$6,updated_by=$7,updated_at=now()
    where organization_id=$1 and id=$2`, prospect.id, stage.code, lost, nurture, nurtureDate, actor.username);
  if (stage.kind !== "active") {
    await db.read(`update growth.follow_ups set status='skipped',completed_at=now(),completion_note=$3
      where organization_id=$1 and prospect_id=$2 and status='pending'`, prospect.id, `Moved to ${stage.name}`);
  }
  await audit(db, prospect.id, actor, `Stage: ${prospect.stage} → ${stage.name}${lost || nurture ? ` · ${lost || nurture}` : ""}`, "stage");
}

function optionList(value: string | undefined, label: string) {
  const entries = [...new Set(required(value, label).split("\n").map(line => line.trim()).filter(Boolean))];
  if (entries.length > 40 || entries.some(entry => entry.length > 80)) throw new GrowthError(`Too many or too long ${label}.`);
  return entries;
}

async function updateSettings(db: GrowthDb, actor: Actor, fields: Fields, owners: string[]) {
  const types = optionList(fields.activity_types, "Activity types");
  const rules: Settings["follow_up_rules"] = Object.create(null);
  for (const line of fields.rules?.split("\n").filter(line => line.trim()) ?? []) {
    const [type, hours, ...rest] = line.split("=").map(part => part.trim());
    if (rest.length || !types.includes(type) || !/^\d+$/.test(hours ?? "") || +hours < 1 || +hours > 8760) {
      throw new GrowthError("Enter follow-up rules as Activity type=hours, with 1–8760 hours.");
    }
    rules[type] = +hours;
  }
  const owner = fields.owner ? choice(fields.owner, owners, "default owner") : null;
  await db.read(`insert into growth.settings
    (organization_id,activity_types,priorities,sources,follow_up_rules,default_owner,updated_by)
    values ($1,$2,$3,$4,$5,$6,$7) on conflict (organization_id) do update set
    activity_types=$2,priorities=$3,sources=$4,follow_up_rules=$5,default_owner=$6,updated_by=$7,updated_at=now()`,
    types, optionList(fields.priorities,"Priorities"), optionList(fields.sources,"Sources"), JSON.stringify(rules), owner, actor.username);
}

export async function mutateGrowth(context: Context, command: string, id: string, fields: Fields, ids: string[] = []) {
  const { actor, owners } = context;
  assertEditor(actor, ["icp","settings","configureStage","assign","bulkStage","archive"].includes(command));
  return growthTransaction(async db => {
    const config = await growthConfig(db);
    const stage = (code: string) => {
      const found = config.stages.find(item => item.code === code);
      if (!found) throw new GrowthError("Choose a valid stage.");
      return found;
    };
    if (command === "create") {
      const prospectId = await createProspect(db, context, fields, config);
      return { message: "Prospect created.", prospectId };
    }
    if (command === "icp") {
      const name = required(fields.name, "ICP name");
      if (id && !config.icps.some(item => item.id === id)) throw new GrowthError("ICP not found.");
      if (id) {
        await db.read(`update growth.icps set name=$3,description=$4,qualification_notes=$5,active=$6,
          updated_by=$7,updated_at=now() where organization_id=$1 and id=$2`, id, name,
          fields.description || null, fields.qualification_notes || null, fields.active === "on", actor.username);
      } else {
        await db.read(`insert into growth.icps
          (organization_id,name,description,qualification_notes,active,created_by,updated_by)
          values ($1,$2,$3,$4,$5,$6,$6)`, name, fields.description || null,
          fields.qualification_notes || null, fields.active === "on", actor.username);
      }
      return { message: "ICP saved." };
    }
    if (command === "settings") {
      await updateSettings(db, actor, fields, owners);
      return { message: "Growth settings saved." };
    }
    if (command === "configureStage") {
      const name = required(fields.name,"Stage name");
      const position = Number(fields.position);
      if (!Number.isInteger(position) || position < 1 || position > 1000) throw new GrowthError("Use a position from 1–1000.");
      if (id) {
        stage(id);
        await db.read("update growth.stages set name=$3,position=$4,updated_by=$5 where organization_id=$1 and code=$2",
          id, name, position, actor.username);
      } else {
        await db.read("insert into growth.stages (organization_id,code,name,position,updated_by) values ($1,$2,$3,$4,$5)",
          crypto.randomUUID(), name, position, actor.username);
      }
      return { message: "Stage saved." };
    }
    if (command === "assign" || command === "bulkStage") {
      const selection = [...new Set(id ? [id] : ids)];
      if (selection.length < 1 || selection.length > 100) throw new GrowthError("Select 1–100 prospects.");
      for (const selected of selection) {
        const prospect = await editable(db, selected, actor);
        if (command === "bulkStage") {
          const target = stage(fields.stage);
          if (target.kind !== "active" || prospect.kind !== "active") throw new GrowthError("Use prospect details to close or reopen a prospect.");
          await stageChange(db, actor, prospect, target, {});
        } else {
          const owner = choice(fields.owner, owners, "owner");
          if (owner === prospect.owner) continue;
          await db.read(`update growth.prospects set owner=$3,assigned_at=now(),updated_by=$4,updated_at=now()
            where organization_id=$1 and id=$2`, selected, owner, actor.username);
          await db.read(`update growth.follow_ups set owner=$3
            where organization_id=$1 and prospect_id=$2 and status='pending'`, selected, owner);
          await audit(db, selected, actor, `Assignment: ${prospect.owner} → ${owner}`, "assignment");
        }
      }
      return { message: `${selection.length} prospect(s) updated.` };
    }
    const prospect = await editable(db, id, actor);
    switch (command) {
      case "stage":
        await stageChange(db, actor, prospect, stage(fields.stage), fields);
        break;
      case "schedule":
        await nextFollowUp(db, prospect, actor, {
          next_action: required(fields.next_action,"Next action"), next_due: required(fields.next_due,"Due date"),
        });
        await audit(db, id, actor, `Scheduled follow-up: ${fields.next_action}`);
        break;
      case "archive":
        await db.read("update growth.prospects set archived_at=now(),updated_by=$3,updated_at=now() where organization_id=$1 and id=$2", id, actor.username);
        await db.read(`update growth.follow_ups set status='skipped',completed_at=now(),completion_note='Prospect archived'
          where organization_id=$1 and prospect_id=$2 and status='pending'`, id);
        await audit(db, id, actor, "Prospect archived.");
        break;
      case "activity": {
        const type = choice(fields.type, config.settings.activity_types, "activity type");
        const event = fields.event ? choice(fields.event, ["outreach","reply"], "activity outcome category") : null;
        if (event === "outreach") {
          const [blocked] = await db.read(`select 1 from growth.contacts c left join growth.suppression s
            on (c.organization_id,c.id)=(s.organization_id,s.contact_id)
            where c.organization_id=$1 and c.id=$2 and (c.do_not_contact or s.contact_id is not null)`, prospect.contact_id);
          if (blocked) throw new GrowthError("This contact is suppressed from outreach.");
        }
        const time = fields.occurred_at ? parseDateTime(fields.occurred_at) : new Date();
        await db.read(`insert into growth.activities
          (organization_id,prospect_id,type,occurred_at,owner,summary,outcome,external_ref,event)
          values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`, id,type,time,actor.username,
          required(fields.summary,"Activity summary"),fields.outcome||null,fields.external_ref||null,event);
        if (event || ["Email","Call","WhatsApp","Meeting"].includes(type)) {
          await db.read(`update growth.prospects set last_interaction=greatest(last_interaction,$3),updated_at=now(),updated_by=$4
            where organization_id=$1 and id=$2`, id,time,actor.username);
        }
        if (fields.use_rule === "on" && !fields.next_due && !fields.next_action) {
          const hours = config.settings.follow_up_rules[type];
          if (typeof hours !== "number" || prospect.kind !== "active") throw new GrowthError("Choose an activity with a follow-up rule on an active prospect.");
          await addFollowUp(db,prospect,actor,`Follow up after ${type}`,new Date(+time + hours * 3_600_000));
        } else await nextFollowUp(db, prospect, actor, fields);
        break;
      }
      case "followUp": {
        const operation = choice(fields.operation, ["completed","skipped","rescheduled"], "follow-up action");
        const note = required(fields.note, "Follow-up note");
        const [row] = operation === "rescheduled"
          ? await db.read(`update growth.follow_ups set due_at=$4 where organization_id=$1 and prospect_id=$2 and id::text=$3
              and status='pending' returning id`, id,fields.record_id,parseDateTime(required(fields.reschedule,"New due date")))
          : await db.read(`update growth.follow_ups set status=$4,completion_note=$5,completed_at=now()
              where organization_id=$1 and prospect_id=$2 and id::text=$3 and status='pending' returning id`,
              id,fields.record_id,operation,note);
        if (!row) throw new GrowthError("This follow-up is no longer pending.");
        await nextFollowUp(db, prospect, actor, fields);
        if (prospect.kind === "active") await requirePending(db,id);
        await audit(db,id,actor,`Follow-up ${operation}: ${note}`);
        break;
      }
      case "details":
        await db.read(`update growth.prospects set requirement=$3,potential_value=$4,expected_close=$5,priority=$6,updated_by=$7,updated_at=now()
          where organization_id=$1 and id=$2`, id,fields.requirement||null,money(fields.potential_value),
          date(fields.expected_close), choice(fields.priority,[...config.settings.priorities,prospect.priority],"priority"),actor.username);
        await audit(db,id,actor,"Updated prospect details.");
        break;
      case "research": {
        const keys = validateNew(fields);
        await checkDuplicate(db,keys,prospect.company_id,prospect.contact_id);
        await db.read(`update growth.companies set name=$3,website=$4,domain=$5,industry=$6,city=$7,state=$8,
          country=$9,company_size=$10,source_url=$11,research_notes=$12,updated_at=now()
          where organization_id=$1 and id=$2`, prospect.company_id,fields.company,fields.website||null,keys.domain,
          ...companyFields.map(key=>fields[key]||null));
        await db.read(`update growth.contacts set name=$3,email=$4,phone=$5,designation=$6,department=$7,linkedin_url=$8,
          preferred_channel=$9,verification=$10,updated_at=now() where organization_id=$1 and id=$2`,
          prospect.contact_id,fields.contact,keys.email,keys.phone,...contactFields.map(key=>fields[key]||null),
          choice(fields.verification,["Unverified","Verified","Invalid"],"verification status"));
        await audit(db,id,actor,"Updated company and contact research.");
        break;
      }
      case "contact": {
        const keys = duplicateKeys({website:"",email:fields.email||"",phone:fields.phone||""});
        await checkDuplicate(db,keys);
        await db.read(`insert into growth.contacts (organization_id,company_id,name,email,phone,designation,department,linkedin_url,preferred_channel)
          values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`, prospect.company_id,required(fields.contact,"Contact name"),
          keys.email,keys.phone,...contactFields.map(key=>fields[key]||null));
        await audit(db,id,actor,`Added related contact: ${fields.contact}`);
        break;
      }
      case "suppress": {
        const reason = choice(fields.reason,suppressionReasons,"suppression reason");
        const [contact] = await db.read<{id:string;email:string|null}>(`update growth.contacts set do_not_contact=true,updated_at=now()
          where organization_id=$1 and company_id=$2 and id::text=$3 returning id,email`,prospect.company_id,fields.record_id);
        if (!contact) throw new GrowthError("Contact unavailable.");
        await db.read(`insert into growth.suppression (organization_id,contact_id,email,reason,created_by)
          values ($1,$2,$3,$4,$5) on conflict (organization_id,contact_id) do nothing`,contact.id,contact.email,reason,actor.username);
        await audit(db,id,actor,`Suppressed contact: ${reason}`);
        break;
      }
      case "meeting": {
        const scheduled = parseDateTime(required(fields.scheduled_at,"Meeting date"));
        const completed = fields.completed === "on";
        const values = [scheduled,required(fields.type,"Meeting type"),fields.attendees||null,
          completed ? required(fields.notes,"Meeting notes") : fields.notes||null,fields.requirement||null,
          fields.budget||null,fields.timeline||null,fields.referrals||null,fields.next_action||null,
          fields.next_due ? parseDateTime(fields.next_due) : null,completed];
        if (fields.record_id) {
          const [row] = await db.read(`update growth.meetings set scheduled_at=$3,type=$4,attendees=$5,
            notes=$6,requirement=$7,budget=$8,timeline=$9,referrals=$10,next_step=$11,next_step_date=$12,
            completed_at=case when $13::boolean then now() end where organization_id=$1 and prospect_id=$2
            and id::text=$14 and completed_at is null returning id`, id,...values,fields.record_id);
          if (!row) throw new GrowthError("Meeting is unavailable for editing.");
        } else {
          await db.read(`insert into growth.meetings (organization_id,prospect_id,scheduled_at,type,attendees,notes,
            requirement,budget,timeline,referrals,next_step,next_step_date,completed_at,created_by)
            values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,case when $13::boolean then now() end,$14)`,id,...values,actor.username);
        }
        await nextFollowUp(db,prospect,actor,fields);
        if (completed) await db.read(`update growth.prospects set last_interaction=greatest(last_interaction,$3),updated_by=$4,
          updated_at=now() where organization_id=$1 and id=$2`,id,scheduled,actor.username);
        await audit(db,id,actor,completed ? "Meeting completed." : "Meeting scheduled.");
        break;
      }
      case "opportunity": {
        const target = stage(fields.stage);
        const values = [required(fields.title,"Opportunity title"),fields.requirement||null,money(fields.estimated_value),
          target.code,date(fields.expected_close),fields.proposal_ref||null,
          target.kind === "won" || target.kind === "lost" ? required(fields.reason,"Win/loss reason") : null,
          target.kind === "won" ? money(required(fields.actual_value,"Actual value")) : null,actor.username];
        if (fields.record_id) {
          const [row] = await db.read(`update growth.opportunities set title=$3,requirement=$4,estimated_value=$5,stage=$6,
            expected_close=$7,proposal_ref=$8,result_reason=$9,actual_value=$10,updated_by=$11,updated_at=now()
            where organization_id=$1 and prospect_id=$2 and id::text=$12 returning id`,id,...values,fields.record_id);
          if (!row) throw new GrowthError("Opportunity unavailable.");
        } else {
          await db.read(`insert into growth.opportunities (organization_id,prospect_id,title,requirement,estimated_value,stage,
            expected_close,proposal_ref,result_reason,actual_value,created_by,updated_by)
            values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$11)`, id,...values);
        }
        await audit(db,id,actor,`Opportunity “${fields.title}” saved at ${target.name}.`);
        break;
      }
      default: throw new GrowthError("Unknown Growth action.");
    }
    return { message: "Saved." };
  });
}

export async function processImport(context: Context, rows: Fields[], shared: Fields, confirm: boolean) {
  assertEditor(context.actor);
  if (!Array.isArray(rows) || rows.length < 1 || rows.length > 500) throw new GrowthError("Import 1–500 records.");
  return growthTransaction(async db => {
    const config = await growthConfig(db);
    choice(shared.icp_id,config.icps.filter(item=>item.active).map(item=>item.id),"active ICP");
    if (context.actor.role === "admin") choice(shared.owner,context.owners,"owner");
    choice(shared.source,config.settings.sources,"lead source");
    choice(shared.priority,config.settings.priorities,"priority");
    parseDateTime(required(shared.next_due,"Next-action date"));
    required(shared.next_action,"Next action");
    const seen = new Set<string>();
    const results = [];
    for (const [index,row] of rows.entries()) {
      const fields = {...shared};
      for (const key of csvFields) {
        const value = row?.[key];
        fields[key] = typeof value === "string" ? value.trim() : "";
      }
      try {
        if (csvFields.some(key=>fields[key].length>10_000)) throw new GrowthError("A field exceeds 10,000 characters.");
        const keys = validateNew(fields);
        const unique = Object.entries(keys).filter(([,value])=>value).map(([key,value])=>`${key}:${value}`);
        if (unique.some(key=>seen.has(key))) throw new GrowthError("Likely duplicate in this CSV.");
        await checkDuplicate(db,keys);
        if (confirm) await createProspect(db,context,fields,config);
        unique.forEach(key=>seen.add(key));
        results.push({row:index+2,company:fields.company,contact:fields.contact,error:null});
      } catch (error) {
        if (!(error instanceof GrowthError)) throw error;
        results.push({row:index+2,company:fields.company,contact:fields.contact,error:error.message});
      }
    }
    return results;
  });
}
