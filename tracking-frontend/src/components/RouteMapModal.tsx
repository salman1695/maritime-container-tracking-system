"use client";

import { useEffect, useRef, useState } from "react";
import { MapPoint } from "@/types/tracking";
import { ExternalLinkIcon, MapPinIcon } from "@/components/Icons";

interface RouteMapModalProps {
  isOpen: boolean;
  onClose: () => void;
  trackingNumber: string;
  origin: string | null;
  destination: string | null;
  vesselName: string | null;
  etd: string | null;
  eta: string | null;
  progressPercent: number;
  points: MapPoint[];
  mapUrl?: string | null;
}

declare global {
  interface Window {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    L?: any;
  }
}

function resolveShipPosition(
  validPoints: MapPoint[],
  etd: string | null,
  eta: string | null,
  progressPercent: number
): { index: number; point: MapPoint; isEstimated: boolean } | null {
  if (validPoints.length === 0) return null;

  const explicitIdx = validPoints.findIndex((p) => p.point_type === "current");
  if (explicitIdx !== -1) {
    return {
      index: explicitIdx,
      point: validPoints[explicitIdx],
      isEstimated: false,
    };
  }

  let ratio = progressPercent / 100;
  if (etd && eta) {
    const start = new Date(etd).getTime();
    const end = new Date(eta).getTime();
    const now = Date.now();
    if (!Number.isNaN(start) && !Number.isNaN(end) && end > start) {
      if (now <= start) ratio = 0.03;
      else if (now >= end) ratio = 1;
      else ratio = (now - start) / (end - start);
    }
  }

  const clampedRatio = Math.max(0.02, Math.min(0.98, ratio));
  const idx = Math.min(
    validPoints.length - 1,
    Math.max(0, Math.round(clampedRatio * (validPoints.length - 1)))
  );
  return {
    index: idx,
    point: validPoints[idx],
    isEstimated: true,
  };
}

export default function RouteMapModal({
  isOpen,
  onClose,
  trackingNumber,
  origin,
  destination,
  vesselName,
  etd,
  eta,
  progressPercent,
  points,
  mapUrl,
}: RouteMapModalProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const mapInstanceRef = useRef<any>(null);
  const [mapError, setMapError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;

    let cancelled = false;

    const ensureLeafletLoaded = (): Promise<void> => {
      return new Promise((resolve, reject) => {
        if (window.L) {
          resolve();
          return;
        }
        if (!document.getElementById("leaflet-css")) {
          const link = document.createElement("link");
          link.id = "leaflet-css";
          link.rel = "stylesheet";
          link.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
          document.head.appendChild(link);
        }
        const existingScript = document.getElementById(
          "leaflet-js"
        ) as HTMLScriptElement | null;
        if (existingScript) {
          existingScript.addEventListener("load", () => resolve());
          existingScript.addEventListener("error", () =>
            reject(new Error("Failed to load map library"))
          );
          return;
        }
        const script = document.createElement("script");
        script.id = "leaflet-js";
        script.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
        script.async = true;
        script.onload = () => resolve();
        script.onerror = () => reject(new Error("Failed to load map library"));
        document.body.appendChild(script);
      });
    };

    const initMap = async () => {
      setMapError(null);
      try {
        await ensureLeafletLoaded();
        if (cancelled || !mapContainerRef.current || !window.L) return;

        if (mapInstanceRef.current) {
          mapInstanceRef.current.remove();
          mapInstanceRef.current = null;
        }

        const L = window.L;
        const validPoints = points.filter(
          (p) => Number.isFinite(p.latitude) && Number.isFinite(p.longitude)
        );

        const defaultCenter: [number, number] =
          validPoints.length > 0
            ? [validPoints[0].latitude, validPoints[0].longitude]
            : [20, 65];

        const map = L.map(mapContainerRef.current).setView(defaultCenter, 4);
        mapInstanceRef.current = map;

        L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
          attribution: "&copy; OpenStreetMap contributors",
          maxZoom: 18,
        }).addTo(map);

        if (validPoints.length > 0) {
          const allLatLngs: [number, number][] = validPoints.map((p) => [
            p.latitude,
            p.longitude,
          ]);

          const shipPos = resolveShipPosition(
            validPoints,
            etd,
            eta,
            progressPercent
          );

          if (shipPos && shipPos.index > 0) {
            // Traveled segment (solid indigo)
            L.polyline(allLatLngs.slice(0, shipPos.index + 1), {
              color: "#4338ca",
              weight: 3.5,
              opacity: 0.95,
            }).addTo(map);

            // Remaining segment (dashed)
            if (shipPos.index < allLatLngs.length - 1) {
              L.polyline(allLatLngs.slice(shipPos.index), {
                color: "#6366f1",
                weight: 2.5,
                opacity: 0.65,
                dashArray: "6 6",
              }).addTo(map);
            }
          } else {
            L.polyline(allLatLngs, {
              color: "#4338ca",
              weight: 3,
              opacity: 0.85,
              dashArray: "6 4",
            }).addTo(map);
          }

          // Origin & Destination markers
          validPoints.forEach((pt) => {
            if (pt.point_type === "origin" || pt.point_type === "destination") {
              const color =
                pt.point_type === "origin" ? "#059669" : "#4f46e5";
              L.circleMarker([pt.latitude, pt.longitude], {
                radius: 7,
                fillColor: color,
                color: "#ffffff",
                weight: 2,
                opacity: 1,
                fillOpacity: 1,
              })
                .bindPopup(
                  `<strong>${pt.label}</strong><br/><span style="text-transform:uppercase;font-size:11px">${pt.point_type}</span><br/>${pt.latitude.toFixed(4)}, ${pt.longitude.toFixed(4)}`
                )
                .addTo(map);
            }
          });

          // Ship Marker
          if (shipPos) {
            const shipIcon = L.divIcon({
              className: "",
              iconSize: [34, 34],
              iconAnchor: [17, 17],
              html: `
                <div style="position:relative;width:34px;height:34px;display:flex;align-items:center;justify-content:center;">
                  <span style="position:absolute;width:34px;height:34px;border-radius:9999px;background:rgba(79,70,229,0.22);border:2px solid rgba(79,70,229,0.5);"></span>
                  <div style="position:relative;width:24px;height:24px;border-radius:9999px;background:#4338ca;color:#ffffff;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 8px rgba(0,0,0,0.3);border:2px solid #ffffff;">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                      <path d="M2 21c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1 .6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1"/>
                      <path d="M19.38 20A11.6 11.6 0 0 0 21 14l-9-4-9 4c0 2.9.94 5.34 2.81 7.76"/>
                      <path d="M19 13V7a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2v6"/>
                    </svg>
                  </div>
                </div>
              `,
            });

            const shipLabel = vesselName ? vesselName : "Vessel";
            const modeLabel = shipPos.isEstimated
              ? "Estimated Position on Route"
              : "Live AIS Position";

            L.marker([shipPos.point.latitude, shipPos.point.longitude], {
              icon: shipIcon,
              zIndexOffset: 1000,
            })
              .bindPopup(
                `<strong>${shipLabel}</strong><br/><span style="color:#4338ca;font-size:11px;font-weight:600">${modeLabel}</span><br/>${shipPos.point.latitude.toFixed(4)}, ${shipPos.point.longitude.toFixed(4)}`
              )
              .addTo(map)
              .openPopup();
          }

          const bounds = L.polyline(allLatLngs).getBounds();
          map.fitBounds(bounds, { padding: [36, 36] });
        }
      } catch (err) {
        if (!cancelled) {
          setMapError(
            err instanceof Error ? err.message : "Unable to render map"
          );
        }
      }
    };

    initMap();

    return () => {
      cancelled = true;
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
    };
  }, [isOpen, points, etd, eta, progressPercent, vesselName]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
              <MapPinIcon className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Route Map &mdash;{" "}
                <span className="font-mono text-indigo-600">
                  {trackingNumber}
                </span>
              </h3>
              <p className="text-xs text-slate-500">
                {origin || "Origin"} &rarr; {destination || "Destination"} (
                {points.length} route points)
                {vesselName ? ` • Vessel: ${vesselName}` : ""}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {mapUrl && (
              <a
                href={mapUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                Open External Map
                <ExternalLinkIcon className="w-3.5 h-3.5" />
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              Close
            </button>
          </div>
        </div>

        {/* Map Canvas */}
        <div className="relative h-[460px] w-full bg-slate-100">
          {points.length === 0 ? (
            <div className="flex h-full items-center justify-center text-sm text-slate-500">
              No geographic route coordinates available for this shipment.
            </div>
          ) : mapError ? (
            <div className="flex h-full items-center justify-center text-sm text-rose-600">
              {mapError}
            </div>
          ) : (
            <div ref={mapContainerRef} className="h-full w-full" />
          )}
        </div>

        {/* Legend Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-6 py-3 text-xs text-slate-600">
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" />
              Origin
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-full bg-indigo-700 ring-2 ring-indigo-300" />
              Ship Position
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-indigo-500" />
              Destination
            </span>
          </div>
          <span className="text-[11px] text-slate-400">
            Solid line: Traveled &bull; Dashed line: Remaining
          </span>
        </div>
      </div>
    </div>
  );
}
