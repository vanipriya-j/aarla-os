"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";
import { useState } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { LogoutButton } from "@/components/auth/LogoutButton";
import { navForRole } from "@/lib/auth/nav";
import { homePathForRole } from "@/lib/auth/roles";
import type { NavItem } from "@/lib/navigation";

interface HeaderProps {
  title: string;
  titleAs?: "h1" | "p";
  subtitle?: string;
  actions?: React.ReactNode;
}

function MobileSection({
  title,
  items,
  pathname,
  onNavigate,
}: {
  title: string;
  titleAs?: "h1" | "p";
  items: NavItem[];
  pathname: string;
  onNavigate: () => void;
}) {
  if (items.length === 0) return null;
  return (
    <>
      <p className="px-3 pt-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-charcoal/45">
        {title}
      </p>
      {items.map((item) => (
        <Link
          key={`${title}-${item.href}`}
          href={item.href}
          onClick={onNavigate}
          className={`block rounded-xl px-3 py-2.5 text-sm ${
            pathname === item.href || pathname.startsWith(`${item.href}/`)
              ? "bg-aarla-red text-white"
              : "text-deep-navy hover:bg-pale-cream"
          }`}
        >
          {item.label}
        </Link>
      ))}
    </>
  );
}

export function Header({ title, subtitle, actions, titleAs: Title = "h1" }: HeaderProps) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const { role, authEnabled } = useAuth();
  const nav = navForRole(role);
  const homeHref = homePathForRole(role);

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-border bg-warm-cream/90 backdrop-blur-md">
        <div className="flex items-center justify-between gap-4 px-4 md:px-8 py-4">
          <div className="flex items-start gap-3 min-w-0">
            <button
              type="button"
              className="lg:hidden mt-1 h-9 w-9 rounded-xl border border-border bg-white flex items-center justify-center text-deep-navy"
              onClick={() => setOpen(true)}
              aria-label="Open navigation"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <p className="text-xs font-medium uppercase tracking-wider text-aarla-red mb-1 lg:hidden">
                Aarla OS
              </p>
              <Title className="font-display text-2xl md:text-3xl text-deep-navy truncate">{title}</Title>
              {subtitle ? (
                <p className="mt-1 text-sm text-charcoal/65 max-w-2xl">{subtitle}</p>
              ) : null}
            </div>
          </div>
          {actions ? <div className="hidden sm:flex items-center gap-2 shrink-0">{actions}</div> : null}
        </div>
      </header>

      {open ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            type="button"
            className="absolute inset-0 bg-deep-navy/40"
            aria-label="Close menu"
            onClick={() => setOpen(false)}
          />
          <div className="absolute left-0 top-0 bottom-0 w-[280px] bg-white border-r border-border p-4 overflow-y-auto animate-fade-up">
            <div className="flex items-center justify-between mb-6">
              <p className="font-display text-xl text-aarla-red">Aarla OS</p>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close navigation"
                className="h-8 w-8 rounded-lg hover:bg-pale-cream flex items-center justify-center"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <nav className="space-y-1">
              {nav.showHome ? (
                <Link
                  href={homeHref}
                  onClick={() => setOpen(false)}
                  className={`block rounded-xl px-3 py-2.5 text-sm ${
                    pathname === "/"
                      ? "bg-aarla-red text-white"
                      : "text-deep-navy hover:bg-pale-cream"
                  }`}
                >
                  Home
                </Link>
              ) : null}
              <MobileSection
                title="Operate"
                items={nav.operate}
                pathname={pathname}
                onNavigate={() => setOpen(false)}
              />
              <MobileSection
                title="Create"
                items={nav.create}
                pathname={pathname}
                onNavigate={() => setOpen(false)}
              />
              <MobileSection
                title="Admin"
                items={nav.admin}
                pathname={pathname}
                onNavigate={() => setOpen(false)}
              />
              {authEnabled ? (
                <div className="mt-4 px-3 pt-3 border-t border-border">
                  <LogoutButton />
                </div>
              ) : null}
            </nav>
          </div>
        </div>
      ) : null}
    </>
  );
}
