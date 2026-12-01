"use server";

import { revalidatePath } from "next/cache";
import { growthActor, growthOwners } from "@/lib/growth/auth";
import { GrowthError } from "@/lib/growth/model";
import { fieldsFromForm, mutateGrowth, processImport } from "@/lib/growth/service";

function message(error: unknown) {
  if (error instanceof GrowthError) return error.message;
  if (typeof error === "object" && error && "code" in error && error.code === "23505") {
    return "A record with these details already exists.";
  }
  console.error("[growth] operation failed", error);
  return "Could not save Growth data. Check the database connection and migrations.";
}

export async function saveGrowth(command: string, id: string, form: FormData) {
  try {
    const actor = await growthActor();
    const fields = fieldsFromForm(form);
    const ids = form.getAll("selected").filter((value): value is string=>typeof value==="string");
    const result = await mutateGrowth({actor,owners:growthOwners(actor)},command || fields.command,id,fields,ids);
    revalidatePath("/growth","layout");
    return {ok:true as const,...result};
  } catch (error) {
    return {ok:false as const,message:message(error)};
  }
}

export async function importGrowth(rows: Record<string,string>[], form: FormData, confirm: boolean) {
  try {
    const actor = await growthActor();
    const results = await processImport({actor,owners:growthOwners(actor)},rows,fieldsFromForm(form),confirm);
    if (confirm) revalidatePath("/growth","layout");
    return {ok:true as const,results};
  } catch (error) {
    return {ok:false as const,message:message(error)};
  }
}
