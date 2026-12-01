import { localInput, type Activity, type FollowUp, type Meeting, type Opportunity, type Prospect } from "./model";

export function weekStart(date:Date) {
  const day = new Date(localInput(date).slice(0,10)+"T00:00:00Z");
  day.setUTCDate(day.getUTCDate()-(day.getUTCDay()+6)%7);
  return day.toISOString().slice(0,10);
}

export function growthMetrics(prospects:Prospect[], records:{
  activities:Activity[];followUps:FollowUp[];meetings:Meeting[];opportunities:Opportunity[];
}, now = new Date()) {
  const ids = new Set(prospects.map(p=>p.id));
  const activities = records.activities.filter(a=>ids.has(a.prospect_id));
  const outreach = activities.filter(a=>a.event==="outreach");
  const contacted = new Set(outreach.map(a=>a.prospect_id));
  const replies = new Set(activities.filter(a=>a.event==="reply").map(a=>a.prospect_id));
  const meetings = records.meetings.filter(m=>ids.has(m.prospect_id));
  const opportunities = records.opportunities.filter(o=>ids.has(o.prospect_id));
  const proposals = opportunities.filter(o=>o.proposal_ref || o.stage==="proposal");
  const open = opportunities.filter(o=>o.kind==="active");
  const won = opportunities.filter(o=>o.kind==="won");
  const lost = opportunities.filter(o=>o.kind==="lost");
  const followUps = records.followUps.filter(f=>ids.has(f.prospect_id));
  const completed = followUps.filter(f=>f.status==="completed").length;
  const overdue = followUps.filter(f=>f.status==="pending" && +f.due_at<+now).length;
  const eligible = followUps.filter(f=>f.status!=="pending" || +f.due_at<+now).length;
  const total = (items:Opportunity[], field:"estimated_value"|"actual_value") =>
    items.reduce((sum,o)=>sum+Number(o[field]??0),0);
  const meetingProspects = new Set(meetings.map(m=>m.prospect_id));
  const qualified = new Set(opportunities.map(o=>o.prospect_id));
  const contactedReplies = [...replies].filter(id=>contacted.has(id)).length;
  return {
    active:prospects.filter(p=>p.kind==="active").length,
    addedThisWeek:prospects.filter(p=>weekStart(p.created_at)===weekStart(now)).length,
    firstContacts:contacted.size,
    outreach:outreach.length, completed, overdue, eligible, replies:replies.size,
    contactedReplies, meetings:meetings.length, meetingProspects:meetingProspects.size,
    qualified:opportunities.length, qualifiedProspects:qualified.size, proposals:proposals.length,
    proposalProspects:new Set(proposals.map(o=>o.prospect_id)).size,
    proposalValue:total(proposals.filter(o=>o.kind==="active"),"estimated_value"),
    pipelineValue:total(open,"estimated_value"), won:won.length, lost:lost.length,
    wonValue:total(won,"actual_value"),
  };
}

export function rate(numerator:number,denominator:number) {
  return denominator ? `${(100*numerator/denominator).toFixed(0)}%` : "—";
}
