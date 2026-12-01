"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { useAuth } from "@/components/auth/AuthProvider";
import { Sidebar } from "./Sidebar";
import { CommerceSyncProvider } from "@/components/customer-calls/CommerceSyncProvider";
import { CommerceSyncGlobalBanner } from "@/components/customer-calls/CommerceSyncGlobalBanner";
import { LiveOrdersWatch } from "@/components/commerce/LiveOrdersWatch";

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { role } = useAuth();
  const bare =
    pathname === "/setup" ||
    pathname === "/login" ||
    pathname.startsWith("/api/");

  if (bare) {
    return <>{children}</>;
  }

  const showCommerce = role === "admin" || role === "crm";
  const shell = (
    <div className="app-bg min-h-screen flex">
      <Sidebar />
      <div className="flex-1 min-w-0 flex flex-col">
        {showCommerce && <>
          <LiveOrdersWatch />
          <CommerceSyncGlobalBanner />
        </>}
        {children}
      </div>
    </div>
  );
  return showCommerce ? <CommerceSyncProvider>{shell}</CommerceSyncProvider> : shell;
}
