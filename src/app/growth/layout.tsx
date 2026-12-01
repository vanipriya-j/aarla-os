import Link from "next/link";
import { GrowthNotice } from "@/components/growth/forms";
import { Header } from "@/components/layout/Header";
import { redirect } from "next/navigation";
import { growthActor } from "@/lib/growth/auth";
import { GrowthError } from "@/lib/growth/model";

const navigation = [
  ["", "Overview"], ["/today","Today"], ["/icps","ICPs"], ["/prospects","Prospects"],
  ["/pipeline","Pipeline"], ["/meetings","Meetings"], ["/reports","Reports"], ["/settings","Settings"],
];

export default async function GrowthLayout({children}:{children:React.ReactNode}) {
  const actor = await growthActor().catch(error=>{
    if (error instanceof GrowthError) redirect("/login?next=/growth");
    throw error;
  });
  return <>
    <div className="lg:hidden"><Header title="Growth" titleAs="p" /></div>
    <div className="mx-auto grid w-full max-w-[1500px] gap-5 px-4 py-5 md:px-7 md:py-7">
    <nav aria-label="Growth navigation" className="flex flex-wrap gap-1 rounded-xl border border-border bg-white p-2">
      {navigation.filter(([path]) => (path !== "/settings" || actor.role === "admin") &&
        (path !== "/today" || actor.role !== "mentor")).map(([path,label])=>
        <Link prefetch={false} key={label} href={`/growth${path}`} className="rounded-lg px-3 py-2 text-sm font-medium text-deep-navy hover:bg-pale-cream">{label}</Link>)}
    </nav>
    <GrowthNotice />
    {children}
    </div>
  </>;
}
