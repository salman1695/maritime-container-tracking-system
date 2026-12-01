"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { fetchAlerts, markAlertRead } from "@/services/gatewayApi";
import { AlertItem } from "@/types/tracking";
import { SeverityBadge } from "@/components/StatusBadge";
import {
  AlertTriangleIcon,
  ArrowRightIcon,
  BellIcon,
  CheckCircleIcon,
  RefreshIcon,
  SearchIcon,
} from "@/components/Icons";

export default function AlertsPage() {
  const [items, setItems] = useState<AlertItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [severityFilter, setSeverityFilter] = useState("ALL");
  const [query, setQuery] = useState("");

  const loadAlerts = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchAlerts(false, 100);
      setItems(data.items || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load alerts");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAlerts();
  }, []);

  const handleMarkRead = async (id: string) => {
    try {
      await markAlertRead(id);
      setItems((prev) =>
        prev.map((a) => (a.id === id ? { ...a, is_read: true } : a))
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not mark alert as read"
      );
    }
  };

  const unreadCount = useMemo(
    () => items.filter((a) => !a.is_read).length,
    [items]
  );

  const criticalOrWarningCount = useMemo(
    () =>
      items.filter((a) =>
        ["CRITICAL", "WARNING"].includes(a.severity.toUpperCase())
      ).length,
    [items]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toUpperCase();
    return items.filter((a) => {
      if (unreadOnly && a.is_read) return false;
      if (
        severityFilter !== "ALL" &&
        a.severity.toUpperCase() !== severityFilter
      ) {
        return false;
      }
      if (
        q &&
        !a.reference_number.toUpperCase().includes(q) &&
        !a.title.toUpperCase().includes(q) &&
        !a.message.toUpperCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [items, unreadOnly, severityFilter, query]);

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500 uppercase tracking-wider">
            <span>Operations</span>
            <span>/</span>
            <span className="text-blue-600">Alerts &amp; Webhooks</span>
          </div>
          <h1 className="text-2xl font-bold text-slate-900 mt-1">
            Milestone &amp; ETA Alerts
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Clean feed of shipment milestone updates and ETA changes
          </p>
        </div>

        <button
          onClick={loadAlerts}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-slate-800 disabled:opacity-50"
        >
          <RefreshIcon className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Total Alerts
          </p>
          <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {items.length}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Unread Alerts
          </p>
          <p className="text-2xl font-bold text-amber-600 mt-1 tabular-nums">
            {unreadCount}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Warnings &amp; Critical
          </p>
          <p className="text-2xl font-bold text-rose-600 mt-1 tabular-nums">
            {criticalOrWarningCount}
          </p>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="relative flex-1 min-w-[220px]">
          <SearchIcon className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by reference, title, or message..."
            className="w-full rounded-lg border border-slate-300 bg-slate-50/50 pl-9 pr-3 py-2 text-sm focus:border-blue-500 focus:bg-white focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={unreadOnly}
              onChange={(e) => setUnreadOnly(e.target.checked)}
              className="rounded border-slate-300 text-blue-600"
            />
            Unread Only
          </label>

          {["ALL", "CRITICAL", "WARNING", "INFO"].map((sev) => (
            <button
              key={sev}
              type="button"
              onClick={() => setSeverityFilter(sev)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                severityFilter === sev
                  ? "bg-slate-900 text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {sev}
            </button>
          ))}
        </div>
      </div>

      {/* Error Banner */}
      {error && (
        <div className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          <AlertTriangleIcon className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Unable to Load Alerts</p>
            <p className="text-rose-700 mt-0.5">{error}</p>
          </div>
        </div>
      )}

      {/* Clean Alerts Table */}
      {!error && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          {loading ? (
            <div className="p-10 text-center text-sm text-slate-500">
              Loading alerts...
            </div>
          ) : filtered.length === 0 ? (
            <div className="p-10 text-center">
              <BellIcon className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="mt-3 text-sm font-medium text-slate-700">
                No alerts match your current filters.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-sm">
                <thead className="bg-slate-50 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-5 py-3.5 w-36">Reference</th>
                    <th className="px-5 py-3.5 w-28">Severity</th>
                    <th className="px-5 py-3.5">Update</th>
                    <th className="px-5 py-3.5 w-44">Event Time</th>
                    <th className="px-5 py-3.5 w-32 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map((alert) => (
                    <tr
                      key={alert.id}
                      className={`transition ${
                        alert.is_read
                          ? "bg-white hover:bg-slate-50/70"
                          : "bg-amber-50/35 hover:bg-amber-50/60"
                      }`}
                    >
                      <td className="px-5 py-3.5 align-top whitespace-nowrap">
                        <Link
                          href={`/shipments?ref=${encodeURIComponent(
                            alert.reference_number
                          )}`}
                          className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-indigo-600 hover:text-indigo-800 hover:underline"
                        >
                          {!alert.is_read && (
                            <span className="h-2 w-2 rounded-full bg-amber-500 shrink-0" />
                          )}
                          {alert.reference_number}
                        </Link>
                      </td>

                      <td className="px-5 py-3.5 align-top whitespace-nowrap">
                        <SeverityBadge severity={alert.severity} />
                      </td>

                      <td className="px-5 py-3.5 align-top">
                        <p className="font-semibold text-slate-900 leading-snug">
                          {alert.title}
                        </p>
                        <p className="text-xs text-slate-600 mt-0.5">
                          {alert.message}
                        </p>
                        {(alert.old_value || alert.new_value) && (
                          <div className="mt-1.5 inline-flex items-center gap-1.5 rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px]">
                            <span className="font-mono text-slate-500 line-through">
                              {alert.old_value || "—"}
                            </span>
                            <ArrowRightIcon className="w-3 h-3 text-slate-400" />
                            <span className="font-mono font-semibold text-slate-900">
                              {alert.new_value || "—"}
                            </span>
                          </div>
                        )}
                      </td>

                      <td className="px-5 py-3.5 align-top text-xs text-slate-500 tabular-nums whitespace-nowrap">
                        {new Date(alert.event_time).toLocaleString()}
                      </td>

                      <td className="px-5 py-3.5 align-top text-right whitespace-nowrap">
                        {!alert.is_read ? (
                          <button
                            onClick={() => handleMarkRead(alert.id)}
                            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition"
                          >
                            Mark Read
                          </button>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                            <CheckCircleIcon className="w-3.5 h-3.5" />
                            Read
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
