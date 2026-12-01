export type MilestoneStatus = "Completed" | "In Progress" | "Pending";

export interface JourneyMilestone {
  step_number: number;
  name: string;
  status: MilestoneStatus;
  event_date: string | null;
  is_estimated: boolean;
  location: string | null;
  vessel_name: string | null;
}

export interface ContainerItem {
  container_number: string;
  size_type: string | null;
  current_status: MilestoneStatus;
  last_location: string | null;
  last_event_date: string | null;
}

export interface MapPoint {
  label: string;
  point_type: "origin" | "current" | "destination" | "waypoint";
  latitude: number;
  longitude: number;
  timestamp: string | null;
}

export interface ShipmentMapData {
  provider: string;
  map_url: string | null;
  points: MapPoint[];
}

export interface ShipmentTrackRequest {
  tracking_number: string;
  sealine?: string | null;
}

export interface ShipmentTrackResponse {
  tracking_number: string;
  tracking_type: "bl_mbl" | "container";
  sealine: string | NoneOrString;
  origin: string | null;
  destination: string | null;
  vessel_name: string | null;
  voyage_number: string | null;
  etd: string | null;
  eta: string | null;
  container_count: number;
  cached: boolean;
  milestones: JourneyMilestone[];
  containers: ContainerItem[];
  map_data: ShipmentMapData;
}

type NoneOrString = string | null;

export interface HistoryItem {
  id: string;
  tenant_id: string;
  reference_number: string;
  reference_type: "container" | "bl" | "mbl" | string;
  sealine_code: string | null;
  external_job_id: string | null;
  last_status_summary: string | null;
  search_count: number;
  first_searched_at: string;
  last_searched_at: string;
}

export interface HistoryListResponse {
  items: HistoryItem[];
  total?: number;
}

export interface HistoryRecordRequest {
  tenant_id?: string;
  reference_number: string;
  reference_type: "bl" | "mbl" | "container";
  sealine_code?: string | null;
  external_job_id?: string | null;
  last_status_summary?: string | null;
}

export interface AlertItem {
  id: string;
  tenant_id: string;
  reference_number: string;
  reference_type: "container" | "bl" | "mbl" | string;
  alert_type: string;
  severity: "INFO" | "WARNING" | "CRITICAL" | string;
  title: string;
  message: string;
  old_value: string | null;
  new_value: string | null;
  is_read: boolean;
  event_time: string;
  created_at: string;
}

export interface AlertListResponse {
  items: AlertItem[];
  total?: number;
  unread_count?: number;
}

export interface SystemHealthResponse {
  audit_health_service: {
    service: string;
    status: string;
    environment: string;
    dependencies: Record<string, string>;
  };
  microservices: Record<string, string>;
}

export interface AuditLogItem {
  id: number;
  service_name: string;
  action: string;
  reference_value: string | null;
  status_code: number;
  latency_ms: number | null;
  details: string | null;
  created_at: string;
}
