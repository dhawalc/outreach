const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8600";
const BASE = API_BASE;

async function fetcher<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${url}`, {
    ...options,
    headers: { "Content-Type": "application/json", ...options?.headers },
  });
  if (!res.ok) throw new Error(`API error: ${res.status}`);
  return res.json();
}

export interface Lead {
  id: number;
  first_name: string;
  last_name: string;
  title: string | null;
  email: string;
  phone: string;
  mobile: string;
  city_name: string;
  company_name: string;
  website: string;
  description: string | null;
  disqualified: boolean;
  creation_date: string | null;
  update_date: string | null;
  company_id: number | null;
  district: string;
  region: string;
  linkedin_data: LinkedInData | null;
  stage: string | null;
  deal_id: number | null;
}

export interface LinkedInData {
  url?: string;
  full_name?: string;
  headline?: string;
  summary?: string;
  location_name?: string;
  public_identifier?: string;
  positions?: LinkedInPosition[];
  educations?: LinkedInEducation[];
  industry?: { name?: string };
}

export interface LinkedInPosition {
  title: string;
  company_name: string;
  location?: string;
  date_range?: { start?: { year: number; month?: number }; end?: { year?: number; month?: number } | null };
  description?: string;
}

export interface LinkedInEducation {
  school_name: string;
  degree_name?: string;
  field_of_study?: string;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface Company {
  id: number;
  full_name: string;
  website: string;
  phone: string;
  city_name: string;
  email: string;
  active: boolean;
  description: string | null;
  lead_count: number;
}

export interface Deal {
  id: number;
  name: string;
  next_step: string;
  stage_name: string | null;
  stage_id: number | null;
  lead_id: number | null;
  lead_name: string | null;
  lead_title?: string | null;
  lead_company?: string | null;
  company_id: number | null;
  creation_date: string | null;
  active: boolean;
}

export interface Stats {
  total_leads: number;
  with_email: number;
  disqualified: number;
  active: number;
  total_companies: number;
  total_deals: number;
  stages: Record<string, number>;
  top_companies: { name: string; count: number }[];
  top_locations: { name: string; count: number }[];
  leads_over_time: { month: string; count: number }[];
}

export interface Facets {
  companies: string[];
  cities: string[];
  stages: string[];
}

export interface AIScore {
  score: number;
  reasoning: string;
  signals: string[];
}

export interface AIMessage {
  message: string;
  lead_id: number;
  tone: string;
  purpose: string;
}

export interface AISearchResult {
  query: string;
  results: Lead[];
  count: number;
}

export interface Activity {
  id: number;
  lead_id: number;
  type: "note" | "call" | "email" | "meeting";
  content: string;
  created_at: string;
}

export interface CreateLeadRequest {
  first_name: string;
  last_name: string;
  email?: string;
  title?: string;
  company_name?: string;
  city_name?: string;
  phone?: string;
  website?: string;
  description?: string;
}

export interface CreateDealRequest {
  name: string;
  lead_id: number;
  stage_name?: string;
  amount?: number;
  next_step?: string;
}

export interface CreateActivityRequest {
  lead_id: number;
  type: "note" | "call" | "email" | "meeting";
  content: string;
}

export interface CompanyDetail extends Company {
  leads: Lead[];
  lead_count: number;
}

export interface HealthStatus {
  status: string;
  ollama: boolean;
}

// API functions
export const api = {
  getStats: () => fetcher<Stats>("/api/stats"),

  getLeads: (params: Record<string, string | number | boolean>) => {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== "" && v !== undefined && v !== null) qs.set(k, String(v));
    }
    return fetcher<PaginatedResponse<Lead>>(`/api/leads?${qs}`);
  },

  getLead: (id: number) => fetcher<Lead>(`/api/leads/${id}`),

  updateLead: (id: number, data: Partial<Lead>) =>
    fetcher(`/api/leads/${id}`, { method: "PATCH", body: JSON.stringify(data) }),

  approveLead: (id: number) =>
    fetcher(`/api/leads/${id}/approve`, { method: "POST" }),

  rejectLead: (id: number) =>
    fetcher(`/api/leads/${id}/reject`, { method: "POST" }),

  bulkAction: (lead_ids: number[], action: string) =>
    fetcher("/api/leads/bulk", { method: "POST", body: JSON.stringify({ lead_ids, action }) }),

  getSwipeLeads: (count = 10) => fetcher<Lead[]>(`/api/leads/swipe/next?count=${count}`),

  getCompanies: (params: Record<string, string | number>) => {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== "" && v !== undefined) qs.set(k, String(v));
    }
    return fetcher<PaginatedResponse<Company>>(`/api/companies?${qs}`);
  },

  getDeals: (params: Record<string, string | number>) => {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== "" && v !== undefined) qs.set(k, String(v));
    }
    return fetcher<PaginatedResponse<Deal>>(`/api/deals?${qs}`);
  },

  getPipeline: () => fetcher<Record<string, Deal[]>>("/api/pipeline"),

  updateDealStage: (dealId: number, stageName: string) =>
    fetcher(`/api/deals/${dealId}/stage?stage_name=${encodeURIComponent(stageName)}`, { method: "PATCH" }),

  getFacets: () => fetcher<Facets>("/api/facets"),

  scoreLead: (lead_id: number) =>
    fetcher<AIScore>("/api/ai/score-lead", { method: "POST", body: JSON.stringify({ lead_id }) }),

  draftMessage: (lead_id: number, tone = "professional", purpose = "introduction") =>
    fetcher<AIMessage>("/api/ai/draft-message", {
      method: "POST",
      body: JSON.stringify({ lead_id, tone, purpose }),
    }),

  searchAI: (query: string) =>
    fetcher<AISearchResult>("/api/ai/search", { method: "POST", body: JSON.stringify({ query }) }),

  similarLeads: (lead_id: number) =>
    fetcher("/api/ai/similar-leads", { method: "POST", body: JSON.stringify({ lead_id }) }),

  createLead: (data: CreateLeadRequest) =>
    fetcher<Lead>("/api/leads", { method: "POST", body: JSON.stringify(data) }),

  importLeads: (file: File) => {
    const formData = new FormData();
    formData.append("file", file);
    return fetch(`${BASE}/api/leads/import`, { method: "POST", body: formData }).then(r => r.json());
  },

  createDeal: (data: CreateDealRequest) =>
    fetcher<Deal>("/api/deals", { method: "POST", body: JSON.stringify(data) }),

  getCompany: (id: number) => fetcher<CompanyDetail>(`/api/companies/${id}`),

  getActivities: (leadId: number) => fetcher<Activity[]>(`/api/activities?lead_id=${leadId}`),

  createActivity: (data: CreateActivityRequest) =>
    fetcher<Activity>("/api/activities", { method: "POST", body: JSON.stringify(data) }),

  healthCheck: () => fetcher<HealthStatus>("/api/health"),
};
