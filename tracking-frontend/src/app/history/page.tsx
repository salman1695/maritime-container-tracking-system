"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { fetchHistory } from "@/services/gatewayApi";
import { HistoryItem } from "@/types/tracking";
import {
  AlertTriangleIcon,
  ArrowRightIcon,
  RefreshIcon,
  SearchIcon,
} from "@/components/Icons";

export default function HistoryPage() {
  const [items, setItems] = useState<HistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<string>("all");

  const loadHistory = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchHistory(100);
      setItems(data.items || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load history");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadHistory();
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toUpperCase();
    return items.filter((item) => {
      const matchesType =
        typeFilter === "all" || item.reference_type.toLowerCase() === typeFilter;
      const matchesQuery =
        !q ||
        item.reference_number.toUpperCase().includes(q) ||
        (item.sealine_code || "").toUpperCase().includes(q) ||
        (item.last_status_summary || "").toUpperCase().includes(q);
      return matchesType && matchesQuery;
    });
  }, [items, query, typeFilter]);

  const totalLookups = useMemo(
    () => items.reduce((acc, item) => acc + (item.search_count || 0), 0),
    [items]
  );

  const containerCount = useMemo(
    () =>
      items.filter((i) => i.reference_type.toLowerCase() === "container")
        .length,
    [items]
  );

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500 uppercase tracking-wider">
            <span>Operations</span>
            <span>/</span>
            <span className="text-blue-600">Search History</span>
          </div>
          <h1 className="text-2xl font-bold text-slate-900 mt-1">
            Deduplicated Search Ledger
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Audit-ready history of BL/MBL and container tracking lookups
          </p>
        </div>

        <button
          onClick={loadHistory}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-slate-800 disabled:opacity-50"
        >
          <RefreshIcon className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh Ledger
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Unique References
          </p>
          <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {items.length}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Total Search Hits
          </p>
          <p className="text-2xl font-bold text-blue-600 mt-1 tabular-nums">
            {totalLookups}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Containers / BLs
          </p>
          <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {containerCount} / {Math.max(0, items.length - containerCount)}
          </p>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="relative flex-1 min-w-[240px]">
          <SearchIcon className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by reference, sealine, or status..."
            className="w-full rounded-lg border border-slate-300 bg-slate-50/50 pl-9 pr-3 py-2 text-sm focus:border-blue-500 focus:bg-white focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-1.5">
          {["all", "container", "bl", "mbl"].map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTypeFilter(t)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold uppercase transition ${
                typeFilter === t
                  ? "bg-slate-900 text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      {/* Error State */}
      {error && (
        <div className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          <AlertTriangleIcon className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Unable to Load Search History</p>
            <p className="text-rose-700 mt-0.5">{error}</p>
          </div>
        </div>
      )}

      {/* Data Table */}
      {!error && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3.5">Reference</th>
                  <th className="px-5 py-3.5">Type</th>
                  <th className="px-5 py-3.5">Sealine</th>
                  <th className="px-5 py-3.5">Status Summary</th>
                  <th className="px-5 py-3.5">Hits</th>
                  <th className="px-5 py-3.5">Last Searched</th>
                  <th className="px-5 py-3.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={7} className="px-5 py-10 text-center text-slate-500">
                      Loading deduplicated ledger...
                    </td>
                  </tr>
                ) : filtered.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-5 py-10 text-center text-slate-500">
                      No matching search records found.
                    </td>
                  </tr>
                ) : (
                  filtered.map((item) => {
                    const trackHref = item.sealine_code
                      ? `/shipments?ref=${encodeURIComponent(
                          item.reference_number
                        )}&sealine=${encodeURIComponent(item.sealine_code)}`
                      : `/shipments?ref=${encodeURIComponent(item.reference_number)}`;

                    return (
                      <tr key={item.id} className="hover:bg-slate-50/70 transition">
                        <td className="px-5 py-3.5 font-mono font-semibold text-slate-900">
                          {item.reference_number}
                        </td>
                        <td className="px-5 py-3.5">
                          <span className="rounded border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-semibold uppercase text-slate-700">
                            {item.reference_type}
                          </span>
                        </td>
                        <td className="px-5 py-3.5 font-mono text-xs text-slate-600">
                          {item.sealine_code || "AUTO"}
                        </td>
                        <td className="px-5 py-3.5 text-slate-700 max-w-xs truncate">
                          {item.last_status_summary || "—"}
                        </td>
                        <td className="px-5 py-3.5">
                          <span className="inline-flex items-center rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-700 tabular-nums">
                            {item.search_count}x
                          </span>
                        </td>
                        <td className="px-5 py-3.5 text-xs text-slate-500 tabular-nums">
                          {new Date(item.last_searched_at).toLocaleString()}
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          <Link
                            href={trackHref}
                            className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 transition"
                          >
                            Track
                            <ArrowRightIcon className="w-3.5 h-3.5" />
                          </Link>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
