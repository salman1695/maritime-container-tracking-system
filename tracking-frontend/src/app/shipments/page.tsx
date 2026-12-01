"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  fetchHistory,
  recordSearchHistory,
  trackShipment,
} from "@/services/gatewayApi";
import { HistoryItem, ShipmentTrackResponse } from "@/types/tracking";
import { MilestoneBadge } from "@/components/StatusBadge";
import RouteMapModal from "@/components/RouteMapModal";
import {
  AlertTriangleIcon,
  ContainerIcon,
  MapPinIcon,
  RefreshIcon,
  SearchIcon,
  ShipIcon,
} from "@/components/Icons";

function formatCompactDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return value;
  const yyyy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, "0");
  const dd = String(dt.getDate()).padStart(2, "0");
  const hh = String(dt.getHours()).padStart(2, "0");
  const min = String(dt.getMinutes()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd} ${hh}:${min}`;
}

function formatCompactDate(value: string | null | undefined): string {
  if (!value) return "—";
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return value;
  const yyyy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, "0");
  const dd = String(dt.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function computeDaysLeftLabel(eta: string | null | undefined): string | null {
  if (!eta) return null;
  const etaDate = new Date(eta);
  if (Number.isNaN(etaDate.getTime())) return null;
  const diffMs = etaDate.getTime() - Date.now();
  const diffDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
  if (diffDays > 1) return `${diffDays} Days left`;
  if (diffDays === 1) return "1 Day left";
  if (diffDays === 0) return "Arriving Today";
  return `Arrived ${Math.abs(diffDays)}d ago`;
}

function deriveStatusSummary(data: ShipmentTrackResponse): string {
  const active =
    data.milestones.find((m) => m.status === "In Progress") ??
    [...data.milestones].reverse().find((m) => m.status === "Completed");
  if (!active) return "Pending";
  return active.location ? `${active.name} • ${active.location}` : active.name;
}

function ShipmentsWorkspace() {
  const searchParams = useSearchParams();
  const [reference, setReference] = useState("");
  const [sealine, setSealine] = useState("");
  const [forceRefresh, setForceRefresh] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shipment, setShipment] = useState<ShipmentTrackResponse | null>(null);
  const [recentHistory, setRecentHistory] = useState<HistoryItem[]>([]);
  const [showMapPanel, setShowMapPanel] = useState(false);
  const lastRecordedRef = useRef<string | null>(null);

  const loadRecent = useCallback(async () => {
    try {
      const res = await fetchHistory(5);
      setRecentHistory(res.items || []);
    } catch {
      // Ignore if history service is temporarily unavailable
    }
  }, []);

  const executeTrack = useCallback(
    async (refInput: string, sealineInput: string, bypassCache: boolean) => {
      const cleanedRef = refInput.trim().toUpperCase();
      const cleanedSealine = sealineInput.trim().toUpperCase();
      if (!cleanedRef) return;

      setLoading(true);
      setError(null);
      setShowMapPanel(false);
      try {
        const result = await trackShipment(
          {
            tracking_number: cleanedRef,
            sealine: cleanedSealine || null,
          },
          bypassCache
        );
        setShipment(result);
        // Reset sealine dropdown back to Auto-detect so the next search never carries over an old carrier
        setSealine("");

        if (lastRecordedRef.current !== result.tracking_number) {
          lastRecordedRef.current = result.tracking_number;
          try {
            await recordSearchHistory({
              reference_number: result.tracking_number,
              reference_type:
                result.tracking_type === "container" ? "container" : "bl",
              sealine_code: result.sealine,
              last_status_summary: deriveStatusSummary(result),
            });
            loadRecent();
          } catch {
            // Do not block UI if history recording fails
          }
        }
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Unable to track shipment"
        );
      } finally {
        setLoading(false);
      }
    },
    [loadRecent]
  );

  useEffect(() => {
    loadRecent();
  }, [loadRecent]);

  useEffect(() => {
    const refParam = searchParams.get("ref");
    const sealineParam = searchParams.get("sealine") || "";
    if (refParam) {
      setReference(refParam);
      setSealine(sealineParam);
      executeTrack(refParam, sealineParam, false);
    }
  }, [searchParams, executeTrack]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    executeTrack(reference, sealine, forceRefresh);
  };

  const progressPercent = useMemo(() => {
    if (!shipment || shipment.milestones.length === 0) return 0;
    const completed = shipment.milestones.filter(
      (m) => m.status === "Completed"
    ).length;
    const inProgress = shipment.milestones.some(
      (m) => m.status === "In Progress"
    )
      ? 0.5
      : 0;
    return Math.min(
      100,
      Math.round(((completed + inProgress) / shipment.milestones.length) * 100)
    );
  }, [shipment]);

  // Display milestones newest/upcoming first like the reference Event Timeline
  const timelineRows = useMemo(() => {
    if (!shipment) return [];
    return [...shipment.milestones].reverse();
  }, [shipment]);

  const daysLeftLabel = useMemo(
    () => computeDaysLeftLabel(shipment?.eta),
    [shipment?.eta]
  );

  const prefixLabel = shipment
    ? shipment.tracking_type === "container"
      ? "CT"
      : "BL"
    : "CT";

  return (
    <div className="max-w-6xl mx-auto space-y-5">
      {/* Compact Top Search Bar */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
        <form
          onSubmit={handleSubmit}
          className="flex flex-wrap items-center gap-2.5"
        >
          <div className="relative flex-1 min-w-[240px]">
            <SearchIcon className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={reference}
              onChange={(e) => {
                const nextVal = e.target.value;
                setReference(nextVal);
                if (
                  shipment &&
                  nextVal.trim().toUpperCase() !== shipment.tracking_number &&
                  sealine !== ""
                ) {
                  setSealine("");
                }
              }}
              placeholder="Search BL / MBL or Container Number (e.g. CAIU7981311)"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3 py-2 text-sm font-mono uppercase text-slate-900 placeholder:normal-case placeholder:font-sans focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>

          <select
            value={sealine}
            onChange={(e) => setSealine(e.target.value)}
            aria-label="Sealine (Optional)"
            className="w-48 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-800 focus:border-indigo-500 focus:bg-white focus:outline-none"
          >
            <option value="">Auto-detect Sealine</option>
            <option value="COSU">COSCO (COSU)</option>
            <option value="CULU">China United (CULU)</option>
            <option value="EGLV">Evergreen (EGLV)</option>
            <option value="MAEU">Maersk (MAEU)</option>
            <option value="MSCU">MSC (MSCU)</option>
            <option value="CMDU">CMA CGM (CMDU)</option>
            <option value="HLCU">Hapag-Lloyd (HLCU)</option>
            <option value="ONEY">ONE (ONEY)</option>
            <option value="ZIMU">ZIM (ZIMU)</option>
          </select>

          <label className="inline-flex items-center gap-1.5 text-xs text-slate-500 px-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={forceRefresh}
              onChange={(e) => setForceRefresh(e.target.checked)}
              className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            Live refresh
          </label>

          <button
            type="submit"
            disabled={loading || !reference.trim()}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50 transition"
          >
            {loading ? (
              <>
                <RefreshIcon className="w-4 h-4 animate-spin" />
                Tracking...
              </>
            ) : (
              <>
                <ShipIcon className="w-4 h-4" />
                Track
              </>
            )}
          </button>
        </form>

        {recentHistory.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-100">
            <span className="text-[11px] font-medium text-slate-400 mr-1">
              Recent:
            </span>
            {recentHistory.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setReference(item.reference_number);
                  setSealine(item.sealine_code || "");
                  executeTrack(
                    item.reference_number,
                    item.sealine_code || "",
                    false
                  );
                }}
                className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 font-mono text-[11px] font-medium text-slate-700 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 transition"
              >
                {item.reference_number}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Error Banner */}
      {error && (
        <div className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          <AlertTriangleIcon className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Tracking Request Failed</p>
            <p className="text-rose-700 mt-0.5">{error}</p>
          </div>
        </div>
      )}

      {/* Empty State */}
      {!shipment && !loading && !error && (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-12 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-indigo-50 text-indigo-600">
            <ShipIcon className="w-6 h-6" />
          </div>
          <h2 className="mt-4 text-base font-semibold text-slate-900">
            Track a Shipment or Container
          </h2>
          <p className="mt-1 text-sm text-slate-500 max-w-md mx-auto">
            Enter a BL/MBL or container number above to view route progress, ETD/ETA, vessel details, and the full event timeline.
          </p>
        </div>
      )}

      {/* Reference-Style Shipment View */}
      {shipment && (
        <div className="space-y-5">
          {/* Header Row: < CT : CAIU7981311 [Carrier Pill] */}
          <div className="flex flex-wrap items-center justify-between gap-3 px-1">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => setShipment(null)}
                className="text-slate-500 hover:text-slate-900 text-lg font-medium px-1"
                title="Clear active shipment"
              >
                &lsaquo;
              </button>
              <h1 className="text-xl font-bold tracking-tight text-slate-900">
                <span className="text-slate-800">{prefixLabel} : </span>
                <span className="text-indigo-600 font-mono">
                  {shipment.tracking_number}
                </span>
              </h1>
              {shipment.sealine && (
                <span className="rounded-full border border-slate-200 bg-white px-3.5 py-1 text-xs font-medium text-slate-700 shadow-xs">
                  {shipment.sealine}
                </span>
              )}
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium border ${
                  shipment.cached
                    ? "border-amber-200 bg-amber-50 text-amber-700"
                    : "border-emerald-200 bg-emerald-50 text-emerald-700"
                }`}
              >
                {shipment.cached ? "Cached" : "Live"}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  executeTrack(
                    shipment.tracking_number,
                    shipment.sealine || "",
                    true
                  )
                }
                disabled={loading}
                className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-slate-50 hover:text-slate-800"
                title="Force refresh from SafeCube"
              >
                <RefreshIcon
                  className={`w-4 h-4 ${loading ? "animate-spin" : ""}`}
                />
              </button>
            </div>
          </div>

          {/* Card 1: Origin -> Destination Progress + 4 KPI Boxes */}
          <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-sm space-y-6">
            {/* Origin - Days Left - Destination */}
            <div className="grid grid-cols-3 items-start gap-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  {shipment.origin || "Origin Pending"}
                </h2>
                <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500 mt-0.5">
                  ORIGIN &middot;{" "}
                  {shipment.etd
                    ? `DEPARTED ${formatCompactDate(shipment.etd)}`
                    : "ETD PENDING"}
                </p>
              </div>

              <div className="flex flex-col items-center justify-center text-center">
                {daysLeftLabel && (
                  <span className="text-xs font-medium text-slate-600">
                    {daysLeftLabel}
                  </span>
                )}
                <span className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-amber-50 border border-amber-200/70 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700">
                  <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                  {deriveStatusSummary(shipment).split(" • ")[0]}
                </span>
              </div>

              <div className="text-right">
                <h2 className="text-base font-bold text-slate-900">
                  {shipment.destination || "Destination Pending"}
                </h2>
                <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500 mt-0.5">
                  DESTINATION &middot;{" "}
                  {shipment.eta
                    ? `ETA ${formatCompactDate(shipment.eta)}`
                    : "ETA PENDING"}
                </p>
              </div>
            </div>

            {/* Horizontal Progress Line */}
            <div className="relative flex items-center py-1">
              <div className="h-[2px] w-full bg-slate-200 rounded-full" />
              <div
                className="absolute left-0 h-[3px] bg-indigo-600 rounded-full transition-all duration-500"
                style={{ width: `${progressPercent}%` }}
              />
              {/* Origin dot */}
              <span className="absolute left-0 h-2.5 w-2.5 rounded-full bg-indigo-600 ring-2 ring-white" />
              {/* Current progress dot */}
              <span
                className="absolute h-3 w-3 -translate-x-1/2 rounded-full bg-indigo-600 ring-2 ring-white shadow-sm transition-all duration-500"
                style={{ left: `${Math.max(4, progressPercent)}%` }}
              />
              {/* Destination hollow circle */}
              <span className="absolute right-0 h-2.5 w-2.5 rounded-full border-2 border-slate-300 bg-white" />
            </div>

            {/* 4 Sub-cards: ETD | ETA | VESSEL | CONTAINERS */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
                <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                  ETD
                </p>
                <p className="text-sm font-bold text-slate-900 mt-1 tabular-nums">
                  {formatCompactDateTime(shipment.etd)}
                </p>
                <p className="text-xs text-slate-500 mt-0.5 truncate">
                  {shipment.origin || "Origin port"}
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
                <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                  ETA
                </p>
                <p className="text-sm font-bold text-slate-900 mt-1 tabular-nums">
                  {formatCompactDateTime(shipment.eta)}
                </p>
                <p className="text-xs text-slate-500 mt-0.5 truncate">
                  {shipment.destination || "Destination port"}
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
                <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                  VESSEL
                </p>
                <p className="text-sm font-bold text-slate-900 mt-1 truncate uppercase">
                  {shipment.vessel_name || "—"}
                </p>
                <p className="text-xs text-slate-500 mt-0.5 truncate">
                  {shipment.voyage_number
                    ? `Voyage ${shipment.voyage_number}`
                    : "Voyage —"}
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
                <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                  CONTAINERS
                </p>
                <p className="text-sm font-bold text-slate-900 mt-1 tabular-nums">
                  {shipment.container_count > 0
                    ? shipment.container_count
                    : "-"}
                </p>
                <p className="text-xs text-slate-500 mt-0.5 truncate font-mono">
                  {shipment.containers.length > 0
                    ? shipment.containers
                        .slice(0, 2)
                        .map((c) => c.container_number)
                        .join(", ")
                    : "—"}
                </p>
              </div>
            </div>
          </div>

          {/* Interactive Route Map Modal */}
          <RouteMapModal
            isOpen={showMapPanel}
            onClose={() => setShowMapPanel(false)}
            trackingNumber={shipment.tracking_number}
            origin={shipment.origin}
            destination={shipment.destination}
            vesselName={shipment.vessel_name}
            etd={shipment.etd}
            eta={shipment.eta}
            progressPercent={progressPercent}
            points={shipment.map_data.points}
            mapUrl={shipment.map_data.map_url}
          />

          {/* Card 2: Event Timeline Table */}
          <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="text-base font-bold text-slate-900">
                  Event Timeline
                </h2>
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 font-semibold text-emerald-700">
                    {shipment.milestones.filter((m) => m.status === "Completed").length} Completed
                  </span>
                  {shipment.milestones.some((m) => m.status === "In Progress") && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 border border-sky-200 px-2.5 py-0.5 font-semibold text-sky-700">
                      {shipment.milestones.filter((m) => m.status === "In Progress").length} In Progress
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 border border-slate-200 px-2.5 py-0.5 font-semibold text-slate-600">
                    {shipment.milestones.filter((m) => m.status === "Pending").length} Pending
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowMapPanel(true)}
                className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700 transition"
              >
                <MapPinIcon className="w-4 h-4" />
                View map
              </button>
            </div>

            <div className="overflow-x-auto rounded-lg border border-slate-200/80">
              <table className="min-w-full divide-y divide-slate-200 text-sm">
                <thead className="bg-slate-100/80 text-xs font-medium text-slate-600">
                  <tr>
                    <th className="px-5 py-3 text-left w-48">Date</th>
                    <th className="px-5 py-3 text-left">Stage / Description</th>
                    <th className="px-5 py-3 text-left">Status</th>
                    <th className="px-5 py-3 text-left">Location</th>
                    <th className="px-5 py-3 text-left">Vessel</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {timelineRows.map((step) => {
                    const isHighlighted =
                      step.status === "Pending" ||
                      step.status === "In Progress" ||
                      step.is_estimated;

                    return (
                      <tr
                        key={step.step_number}
                        className={`transition ${
                          isHighlighted
                            ? "bg-indigo-50/55 border-l-[3px] border-l-indigo-600"
                            : "bg-white hover:bg-slate-50/70"
                        }`}
                      >
                        <td className="px-5 py-3.5 text-xs font-medium text-slate-700 tabular-nums whitespace-nowrap">
                          {formatCompactDateTime(step.event_date)}
                          {step.is_estimated && step.event_date && (
                            <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700">
                              Est.
                            </span>
                          )}
                        </td>
                        <td className="px-5 py-3.5 text-sm font-medium text-slate-800">
                          <span className="mr-2 font-mono text-[11px] font-semibold text-slate-400">
                            {String(step.step_number).padStart(2, "0")}.
                          </span>
                          {step.name}
                        </td>
                        <td className="px-5 py-3.5 whitespace-nowrap">
                          <MilestoneBadge status={step.status} />
                        </td>
                        <td className="px-5 py-3.5 text-sm text-slate-700">
                          {step.location || "—"}
                        </td>
                        <td className="px-5 py-3.5 text-xs font-semibold uppercase">
                          {step.vessel_name ? (
                            <span className="text-indigo-600">
                              {step.vessel_name}
                            </span>
                          ) : (
                            <span className="text-indigo-400">-</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Card 3: Containers List (Always visible below Event Timeline) */}
          <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <ContainerIcon className="w-5 h-5 text-indigo-600" />
                <h2 className="text-base font-bold text-slate-900">
                  Containers List
                </h2>
                <span className="rounded-full bg-indigo-50 border border-indigo-200 px-2.5 py-0.5 text-xs font-semibold text-indigo-700 tabular-nums">
                  {shipment.containers.length}
                </span>
              </div>
              <span className="text-xs text-slate-500">
                Click a container number to inspect its individual timeline
              </span>
            </div>

            <div className="overflow-x-auto rounded-lg border border-slate-200/80">
              <table className="min-w-full divide-y divide-slate-200 text-sm">
                <thead className="bg-slate-100/80 text-left text-xs font-medium text-slate-600">
                  <tr>
                    <th className="px-5 py-3">Container #</th>
                    <th className="px-5 py-3">Size / Type</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3">Last Location</th>
                    <th className="px-5 py-3">Last Event Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {shipment.containers.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="px-5 py-8 text-center text-slate-500"
                      >
                        No containers attached to this shipment reference.
                      </td>
                    </tr>
                  ) : (
                    shipment.containers.map((c) => (
                      <tr
                        key={c.container_number}
                        className="hover:bg-slate-50/70 transition"
                      >
                        <td className="px-5 py-3.5 font-mono font-semibold">
                          <button
                            type="button"
                            onClick={() => {
                              setReference(c.container_number);
                              setSealine("");
                              executeTrack(c.container_number, "", false);
                            }}
                            className="inline-flex items-center gap-2 text-indigo-600 hover:text-indigo-800 hover:underline"
                          >
                            <ContainerIcon className="w-4 h-4 text-indigo-400" />
                            {c.container_number}
                          </button>
                        </td>
                        <td className="px-5 py-3.5 text-slate-600 font-mono text-xs">
                          {c.size_type || "—"}
                        </td>
                        <td className="px-5 py-3.5">
                          <MilestoneBadge status={c.current_status} />
                        </td>
                        <td className="px-5 py-3.5 text-slate-700">
                          {c.last_location || "—"}
                        </td>
                        <td className="px-5 py-3.5 text-slate-500 text-xs tabular-nums">
                          {formatCompactDateTime(c.last_event_date)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function ShipmentsPage() {
  return (
    <Suspense
      fallback={
        <div className="max-w-6xl mx-auto p-6 text-sm text-slate-500">
          Loading shipment workspace...
        </div>
      }
    >
      <ShipmentsWorkspace />
    </Suspense>
  );
}
