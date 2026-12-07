export type Scope = 'ALL' | 'DOM1' | 'DOM2' | 'INTERNATIONAL';
export interface Filters {
  periods: string[];
  datasetIds: number[];
  dateFrom: string | null;
  dateTo: string | null;
  scope: Scope;
  statusRoute: string[];
  origin: string[];
  destination: string[];
  route: string[];
  sector: string[];
  routeType: string[];
  agent: string[];
  flightNo: string[];
  commodity: string[];
  product: string[];
  acType: string[];
  agentType: string[];
  airport: string[];
}
export interface Metrics {
  key?: string;
  records: number;
  flownWeight: number;
  shipmentWeight: number;
  awb: number;
  flights: number;
  revenue: number;
  revenueUsd: number | null;
  revPerKg: number | null;
  revPerAwb: number | null;
  cwPerFlight: number | null;
  agents?: number;
  routes?: number;
  sectors?: number;
}
export type Row = Metrics & { key: string };
export interface KpiBlock {
  current: Metrics;
  periods: string[];
  comparison: null | { currentPeriod: string; previousPeriod: string; previous: Metrics; mom: Record<string, number | null> };
}
export interface MonthlyRow extends Row { mom: Record<string, number | null> | null }
export interface KeyedMonthly { key: string; byPeriod: Record<string, Row | null>; mom: Record<string, number | null> | null }
export interface Insight {
  id: string; category: string; severity: 'info' | 'warning' | 'positive'; title: string; finding: string;
  metrics: { label: string; value: string }[]; period: string; source: string; recommendation: string; confidence: string; limitations: string;
}
export interface Dataset {
  id: number; name: string; business_category: string; scope_class: string; period_year: number; period_month: number; data_source: string;
  source_file: string; upload_date: string; validation_status: string; status: string; structure_family: string; row_count: number; imported_rows: number;
  usd_rate: number | null; notes: string | null; summary?: any; column_mapping?: Record<string, string | null>;
}
export interface Meta {
  datasets: Dataset[]; periods: string[]; dateRange: [string, string];
  options: Record<string, string[]>; airports: Record<string, { name: string; city: string; country: string; lat: number; lon: number } | null>;
  ai: { llmEnabled: boolean; model: string | null; mode: string; provider?: string | null; providerLabel?: string | null; chain?: string[]; free?: boolean }; version: number; records: number;
}
export interface GlobeSegment {
  id: string; from: string; to: string; type: 'DIRECT' | 'TRANSSHIPMENT'; carrier: string; qg: boolean;
  flownWeight: number; shipmentWeight: number; awb: number; flights: number | null; revenue: number | null; topRoutes: string[];
}
export interface GlobeAirport {
  code: string; name: string; city: string; country: string; countryName: string; lat: number; lon: number; qgStation: boolean;
  outWeight: number; inWeight: number; outFlights: number; inFlights: number; totalWeight: number; flights: number;
}
export interface GlobeData { segments: GlobeSegment[]; airports: GlobeAirport[]; missingCoordinates: Record<string, number> }
export type DrillKind = 'route' | 'sector' | 'agent' | 'commodity' | 'product' | 'flight' | 'airport' | 'acType' | 'routeType' | 'statusRoute';
