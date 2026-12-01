import { expect, it, describe, beforeAll, afterAll } from "vitest";
import { canAccessPath, homePathForRole } from "@/lib/auth/roles";
import { createAuthSession, resolveAuthSession, revokeAuthSession } from "@/lib/auth/sessions";
import { getPool } from "@/lib/infra/db/pool";
import { runMigrations } from "@/lib/infra/db/migrate";
import { ORG_ID } from "@/lib/infra/db/ids";
import { csvText, duplicateKeys, parseCsv } from "../csv";
import { getProspect, growthConfig, listProspects } from "../repository";
import { mutateGrowth, processImport } from "../service";
import { localInput, type Actor } from "../model";

const admin:Actor={role:"admin",username:"growth-test-admin"};
const associate:Actor={role:"growth",username:"growth-test-associate"};
const other:Actor={role:"growth",username:"growth-test-other"};
const mentor:Actor={role:"mentor",username:"growth-test-mentor"};
const owners=[admin.username,associate.username,other.username];
const context=(actor:Actor)=>({actor,owners});
const save=(actor:Actor,command:string,id:string, fields:Record<string,string>)=>mutateGrowth(context(actor),command,id,fields);
const stamp=crypto.randomUUID().slice(0,8);

it("keeps CRM, associate and mentor navigation scoped",()=>{
  expect(canAccessPath("crm","/growth")).toBe(false);
  expect(canAccessPath("growth","/growth/today")).toBe(true);
  expect(canAccessPath("growth","/customer-calls")).toBe(false);
  expect(canAccessPath("mentor","/diagnostics")).toBe(false);
  expect(homePathForRole("growth")).toBe("/growth/today");
});

it("normalizes domain, email and phone duplicates and supports quoted CSV",()=>{
  expect(duplicateKeys({website:"https://www.Example.com/shop",email:"Buyer@Example.com",phone:"+91 98765 43210"}))
    .toEqual(duplicateKeys({website:"example.com",email:"buyer@example.com",phone:"9876543210"}));
  expect(parseCsv('company,contact\r\n"Acme, Ltd","A ""Quoted"" Name"').rows)
    .toEqual([["Acme, Ltd",'A "Quoted" Name']]);
  expect(csvText([["=1+1"]])).toBe('"\'=1+1"\r\n');
});

describe.skipIf(!process.env.DATABASE_URL)("Postgres Growth workflow",()=>{
  let icpId:string;
  let prospectId:string;
  let shared:Record<string,string>;

  beforeAll(async()=>{
    const client=await getPool().connect();
    try { await runMigrations(client); } finally { client.release(); }
    await save(admin,"icp","",{name:`Growth test ${stamp}`,active:"on"});
    icpId=(await growthConfig()).icps.find(i=>i.name===`Growth test ${stamp}`)!.id;
    shared={icp_id:icpId,owner:associate.username,source:"Research",priority:"Normal",next_action:"Call buyer",
      next_due:localInput(new Date(Date.now()+86_400_000))};
  });

  afterAll(async()=>{
    if (!icpId) return;
    const client=await getPool().connect();
    try {
      const ids=await client.query<{id:string}>(`select id from growth.prospects where organization_id=$1 and icp_id=$2`,[ORG_ID,icpId]);
      for (const table of ["activities","follow_ups","meetings","opportunities"]) {
        await client.query(`delete from growth.${table} where organization_id=$1 and prospect_id=any($2::uuid[])`,[ORG_ID,ids.rows.map(row=>row.id)]);
      }
      await client.query("delete from growth.prospects where organization_id=$1 and icp_id=$2",[ORG_ID,icpId]);
      await client.query(`delete from growth.contacts where organization_id=$1 and company_id in
        (select id from growth.companies where organization_id=$1 and icp_id=$2)`,[ORG_ID,icpId]);
      await client.query("delete from growth.companies where organization_id=$1 and icp_id=$2",[ORG_ID,icpId]);
      await client.query("delete from growth.icps where organization_id=$1 and id=$2",[ORG_ID,icpId]);
    } finally { client.release(); }
  });

  it("creates valid sessions for existing roles and named Growth roles",async()=>{
    for (const role of ["admin","crm","growth","mentor"] as const) {
      const {session,token}=await createAuthSession({role,username:`growth-test-${stamp}-${role}`});
      try { expect((await resolveAuthSession(token))?.role).toBe(role); }
      finally { await revokeAuthSession(session.id); }
    }
  });

  it("enforces ownership, next actions, meetings and stage history",async()=>{
    await expect(save(associate,"icp","",{name:"Forbidden"})).rejects.toThrow("permission");
    await expect(save(admin,"create","",{...shared,company:"Invalid",contact:"Invalid",next_due:""})).rejects.toThrow("required");
    const created=await save(admin,"create","",{...shared,company:"Growth Test",contact:"Buyer",website:`${stamp}.example.com`});
    prospectId=created.prospectId!;
    expect((await getProspect(associate,prospectId))?.prospect.next_action).toBe("Call buyer");
    expect(await getProspect(other,prospectId)).toBeNull();
    expect((await listProspects(other)).some(p=>p.id===prospectId)).toBe(false);
    expect(await getProspect(mentor,prospectId)).not.toBeNull();
    await expect(save(mentor,"stage",prospectId,{stage:"ready"})).rejects.toThrow("permission");
    await expect(save(other,"stage",prospectId,{stage:"ready"})).rejects.toThrow("unavailable");

    await save(associate,"activity",prospectId,{type:"Email",event:"outreach",summary:"First contact"});
    await save(associate,"stage",prospectId,{stage:"contacted"});
    const first=(await getProspect(associate,prospectId))!.followUps[0];
    const complete={record_id:first.id,operation:"completed",note:"Buyer replied"};
    await expect(save(associate,"followUp",prospectId,complete)).rejects.toThrow("next action");
    expect((await getProspect(associate,prospectId))!.followUps[0].status).toBe("pending");
    await save(associate,"followUp",prospectId,{...complete,next_action:"Book meeting",next_due:shared.next_due});
    await save(associate,"meeting",prospectId,{type:"Discovery",scheduled_at:shared.next_due,completed:"on",
      notes:"Confirmed scope",next_action:"Send proposal",next_due:shared.next_due});
    await save(associate,"opportunity",prospectId,{title:"Discovery order",stage:"qualified",estimated_value:"5000"});
    const opportunity=(await getProspect(associate,prospectId))!.opportunities[0];
    await save(associate,"opportunity",prospectId,{record_id:opportunity.id,title:opportunity.title,stage:"proposal",proposal_ref:"P-123"});
    await save(associate,"opportunity",prospectId,{record_id:opportunity.id,title:opportunity.title,stage:"won",actual_value:"6000",reason:"Budget confirmed"});
    await expect(save(associate,"stage",prospectId,{stage:"lost"})).rejects.toThrow("Lost reason");
    await save(associate,"stage",prospectId,{stage:"won"});
    const detail=(await getProspect(associate,prospectId))!;
    expect(detail.prospect).toMatchObject({stage:"won",next_action:null});
    expect(detail.opportunities[0]).toMatchObject({kind:"won",actual_value:"6000.00"});
    expect(detail.meetings[0].completed_at).toBeInstanceOf(Date);
    expect(detail.followUps.map(f=>f.status).sort()).toEqual(["completed","skipped","skipped"]);
    expect(detail.activities.filter(a=>a.event==="stage")).toHaveLength(2);
    await save(admin,"assign",prospectId,{owner:other.username});
    expect(await getProspect(associate,prospectId)).toBeNull();
    expect((await getProspect(other,prospectId))?.prospect.owner).toBe(other.username);
    await save(admin,"archive",prospectId,{});
    expect((await getProspect(mentor,prospectId))!.activities.length).toBeGreaterThan(2);
  });

  it("previews invalid and duplicate rows, skips them on confirmation, and detects reimport",async()=>{
    const rows:Record<string,string>[]=[
      {company:"CSV Growth",contact:"Importer",website:`csv-${stamp}.example.com`,email:`csv-${stamp}@example.com`},
      {company:"Duplicate",contact:"Importer",website:`https://www.csv-${stamp}.example.com/path`},
      {company:"Invalid",contact:""},
    ];
    const preview=await processImport(context(admin),rows,shared,false);
    expect(preview.map(row=>Boolean(row.error))).toEqual([false,true,true]);
    expect((await listProspects(associate)).some(p=>p.company==="CSV Growth"&&p.icp_id===icpId)).toBe(false);
    const result=await processImport(context(admin),rows,shared,true);
    expect(result.filter(row=>!row.error)).toHaveLength(1);
    const retry=await processImport(context(admin),rows,shared,true);
    expect(retry.every(row=>row.error)).toBe(true);
  });
});
