"use client";

import { useEffect, useState } from "react";
import { fetchAuditLogs, fetchSystemHealth } from "@/services/gatewayApi";
import { AuditLogItem, SystemHealthResponse } from "@/types/tracking";
import {
  ActivityIcon,
  AlertTriangleIcon,
  CheckCircleIcon,
  RefreshIcon,
} from "@/components/Icons";

function ServiceStatusPill({ state }: { state: string }) {
  const isUp = state === "up" || state === "healthy";
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
        isUp
          ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
          : "bg-rose-50 text-rose-700 border border-rose-200"
      }`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${
          isUp ? "bg-emerald-500" : "bg-rose-500"
        }`}
      />
      {state.toUpperCase()}
    </span>
  );
}

export default function SystemHealthPage() {
  const [health, setHealth] = useState<SystemHealthResponse | null>(null);
  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [healthRes, logsRes] = await Promise.all([
        fetchSystemHealth(),
        fetchAuditLogs(25),
      ]);
      setHealth(healthRes);
      setLogs(logsRes);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load system health"
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500 uppercase tracking-wider">
            <span>Operations</span>
            <span>/</span>
            <span className="text-blue-600">System Health</span>
          </div>
          <h1 className="text-2xl font-bold text-slate-900 mt-1">
            Microservices & Infrastructure Health
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Live connectivity status for PostgreSQL, Redis, API Gateway, and backend services
          </p>
        </div>

        <button
          onClick={loadData}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-slate-800 disabled:opacity-50"
        >
          <RefreshIcon className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          Run Health Check
        </button>
      </div>

      {error && (
        <div className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          <AlertTriangleIcon className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">System Health Check Unreachable</p>
            <p className="text-rose-700 mt-0.5">{error}</p>
          </div>
        </div>
      )}

      {health && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Core Infrastructure */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <ActivityIcon className="w-4 h-4 text-blue-600" />
                <h2 className="text-sm font-bold uppercase tracking-wider text-slate-900">
                  Core Infrastructure
                </h2>
              </div>
              <ServiceStatusPill state={health.audit_health_service.status} />
            </div>

            <div className="space-y-2.5">
              {Object.entries(health.audit_health_service.dependencies).map(
                ([name, state]) => (
                  <div
                    key={name}
                    className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-4 py-3"
                  >
                    <span className="font-mono text-sm font-semibold text-slate-800 uppercase">
                      {name}
                    </span>
                    <ServiceStatusPill state={state} />
                  </div>
                )
              )}
            </div>
          </div>

          {/* Microservices Matrix */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <CheckCircleIcon className="w-4 h-4 text-emerald-600" />
                <h2 className="text-sm font-bold uppercase tracking-wider text-slate-900">
                  Microservices Matrix
                </h2>
              </div>
              <span className="text-xs font-mono text-slate-500">
                env: {health.audit_health_service.environment}
              </span>
            </div>

            <div className="space-y-2.5">
              {Object.entries(health.microservices).map(([name, state]) => (
                <div
                  key={name}
                  className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-4 py-3"
                >
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm font-semibold text-slate-800">
                      {name}
                    </span>
                    {name === "vessel_service" && (
                      <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-600">
                        Deferred
                      </span>
                    )}
                  </div>
                  <ServiceStatusPill state={state} />
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Audit Logs Table */}
      {!error && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-200 px-5 py-4 flex items-center justify-between">
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-900">
              Recent Audit Logs ({logs.length})
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3">Service</th>
                  <th className="px-5 py-3">Action</th>
                  <th className="px-5 py-3">Reference</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3">Latency</th>
                  <th className="px-5 py-3">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-8 text-center text-slate-500">
                      Loading audit logs...
                    </td>
                  </tr>
                ) : logs.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-8 text-center text-slate-500">
                      No audit logs recorded yet.
                    </td>
                  </tr>
                ) : (
                  logs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3 font-mono text-xs font-semibold text-slate-800">
                        {log.service_name}
                      </td>
                      <td className="px-5 py-3 text-slate-700">{log.action}</td>
                      <td className="px-5 py-3 font-mono text-xs text-slate-600">
                        {log.reference_value || "—"}
                      </td>
                      <td className="px-5 py-3">
                        <span
                          className={`rounded px-2 py-0.5 font-mono text-xs font-semibold ${
                            log.status_code < 400
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-rose-50 text-rose-700"
                          }`}
                        >
                          {log.status_code}
                        </span>
                      </td>
                      <td className="px-5 py-3 font-mono text-xs text-slate-500 tabular-nums">
                        {log.latency_ms !== null ? `${log.latency_ms} ms` : "—"}
                      </td>
                      <td className="px-5 py-3 text-xs text-slate-500 tabular-nums">
                        {new Date(log.created_at).toLocaleString()}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
