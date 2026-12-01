"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { fetchAlerts, GATEWAY_URL } from "@/services/gatewayApi";
import {
  ActivityIcon,
  BellIcon,
  HistoryIcon,
  ShipIcon,
} from "@/components/Icons";

const navItems = [
  {
    href: "/shipments",
    label: "Shipment Tracking",
    sublabel: "BL / MBL & Containers",
    icon: ShipIcon,
  },
  {
    href: "/history",
    label: "Search History",
    sublabel: "Deduplicated Ledger",
    icon: HistoryIcon,
  },
  {
    href: "/alerts",
    label: "Alerts & Webhooks",
    sublabel: "Milestones & ETA",
    icon: BellIcon,
    showBadge: true,
  },
  {
    href: "/health",
    label: "System Health",
    sublabel: "Services & Audit",
    icon: ActivityIcon,
  },
];

export default function Sidebar() {
  const pathname = usePathname();
  const [unreadCount, setUnreadCount] = useState<number>(0);

  useEffect(() => {
    let active = true;
    fetchAlerts(true, 100)
      .then((res) => {
        if (active) {
          setUnreadCount(res.unread_count ?? res.items.length);
        }
      })
      .catch(() => {
        // Keep badge silent if gateway is unreachable
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <aside className="w-64 shrink-0 bg-[#0B1628] text-slate-100 min-h-screen flex flex-col justify-between border-r border-slate-800/80">
      <div>
        {/* Brand Header */}
        <div className="px-5 py-5 border-b border-slate-800/80">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br from-cyan-500 to-blue-600 text-white shadow-sm">
              <ShipIcon className="w-5 h-5" />
            </div>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-widest text-cyan-400">
                Admire Global
              </p>
              <h1 className="text-sm font-bold text-white leading-tight">
                Maritime ERP
              </h1>
            </div>
          </div>
        </div>

        {/* Navigation Section */}
        <div className="px-3 py-4">
          <p className="px-3 mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Operations
          </p>
          <nav className="space-y-1">
            {navItems.map((item) => {
              const active =
                pathname === item.href || pathname.startsWith(`${item.href}/`);
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`group flex items-center justify-between rounded-lg px-3 py-2.5 transition-all ${
                    active
                      ? "bg-blue-600/20 text-white border border-blue-500/30 shadow-sm"
                      : "text-slate-300 hover:bg-slate-800/60 hover:text-white border border-transparent"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        active
                          ? "text-cyan-400"
                          : "text-slate-400 group-hover:text-slate-200"
                      }`}
                    />
                    <div>
                      <div className="text-sm font-medium leading-none">
                        {item.label}
                      </div>
                      <div className="text-[11px] text-slate-400 mt-1 leading-none">
                        {item.sublabel}
                      </div>
                    </div>
                  </div>

                  {item.showBadge && unreadCount > 0 && (
                    <span className="ml-2 inline-flex min-w-[20px] items-center justify-center rounded-full bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold text-slate-950 tabular-nums">
                      {unreadCount > 99 ? "99+" : unreadCount}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>
        </div>
      </div>

      {/* Footer Gateway Info */}
      <div className="px-4 py-4 border-t border-slate-800/80 bg-slate-950/40">
        <div className="flex items-center justify-between text-xs">
          <span className="text-slate-400 font-medium">API Gateway</span>
          <span className="inline-flex items-center gap-1.5 text-emerald-400 text-[11px] font-medium">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            Configured
          </span>
        </div>
        <p className="mt-1 font-mono text-[11px] text-slate-500 truncate">
          {GATEWAY_URL}
        </p>
      </div>
    </aside>
  );
}
