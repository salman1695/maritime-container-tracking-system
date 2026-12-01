import {
  AlertListResponse,
  AuditLogItem,
  HistoryItem,
  HistoryListResponse,
  HistoryRecordRequest,
  ShipmentTrackRequest,
  ShipmentTrackResponse,
  SystemHealthResponse,
} from "@/types/tracking";

export const GATEWAY_URL = (
  process.env.NEXT_PUBLIC_GATEWAY_URL || "http://127.0.0.1:8000"
).replace(/\/+$/, "");

async function parseErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const data = await res.json();
    if (typeof data?.detail === "string") return data.detail;
    if (Array.isArray(data?.detail) && data.detail[0]?.msg) {
      return data.detail[0].msg;
    }
  } catch {
    // Ignore JSON parse errors on non-JSON responses
  }
  return `${fallback} (${res.status})`;
}

export async function trackShipment(
  payload: ShipmentTrackRequest,
  forceRefresh = false
): Promise<ShipmentTrackResponse> {
  const params = new URLSearchParams({
    tracking_number: payload.tracking_number.trim().toUpperCase(),
  });
  const cleanedSealine = payload.sealine?.trim().toUpperCase();
  if (cleanedSealine) {
    params.set("sealine", cleanedSealine);
  }
  if (forceRefresh) {
    params.set("force_refresh", "true");
  }

  const res = await fetch(
    `${GATEWAY_URL}/api/v1/shipments/track?${params.toString()}`,
    {
      method: "POST",
      cache: "no-store",
    }
  );
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, "Failed to track shipment"));
  }
  return res.json();
}

export async function recordSearchHistory(
  payload: HistoryRecordRequest
): Promise<HistoryItem> {
  const res = await fetch(`${GATEWAY_URL}/api/v1/history/record`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, "Failed to record history"));
  }
  return res.json();
}

export async function fetchHistory(limit = 100): Promise<HistoryListResponse> {
  const res = await fetch(`${GATEWAY_URL}/api/v1/history?limit=${limit}`, {
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, "Failed to load history"));
  }
  return res.json();
}

export async function fetchAlerts(
  unreadOnly = false,
  limit = 100
): Promise<AlertListResponse> {
  const params = new URLSearchParams({ limit: String(limit) });
  if (unreadOnly) params.set("unread_only", "true");
  const res = await fetch(`${GATEWAY_URL}/api/v1/alerts?${params.toString()}`, {
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, "Failed to load alerts"));
  }
  return res.json();
}

export async function markAlertRead(alertId: string): Promise<void> {
  const res = await fetch(`${GATEWAY_URL}/api/v1/alerts/${alertId}/read`, {
    method: "PATCH",
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, "Failed to mark alert read"));
  }
}

export async function fetchSystemHealth(): Promise<SystemHealthResponse> {
  const res = await fetch(`${GATEWAY_URL}/api/v1/system/health`, {
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, "Failed to load system health"));
  }
  return res.json();
}

export async function fetchAuditLogs(limit = 25): Promise<AuditLogItem[]> {
  const res = await fetch(`${GATEWAY_URL}/api/v1/audit-logs?limit=${limit}`, {
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, "Failed to load audit logs"));
  }
  return res.json();
}
