// Typed client for the SheLaw Lawyer Matching API.
// It is part of the platform server, which run.py dev-platform starts on port 8000.

import type {
  AdminOverview,
  Booking,
  BookingCreate,
  BookingCreateResponse,
  CancelBookingResponse,
  ClassifyResponse,
  CompleteBookingResponse,
  Health,
  IntakeRequest,
  IntakeResponse,
  Lawyer,
  LawyerListResponse,
  LawyerProfileResponse,
  LawyerUpdate,
  Lead,
  LeadStatus,
  MatchRequest,
  MatchResponse,
  PayResponse,
  PortalOverview,
  RatingResponse,
  Rating,
  Taxonomy,
} from "./types";

export const API_BASE = (process.env.NEXT_PUBLIC_LAWYERS_API_URL ?? "http://localhost:8000/lawyer-matching").replace(/\/$/, "");

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

type ValidationItem = { loc?: (string | number)[]; msg?: string; type?: string };

function extractMessage(payload: unknown, fallback: string): string {
  if (payload && typeof payload === "object" && "detail" in payload) {
    const detail = (payload as { detail: unknown }).detail;
    if (typeof detail === "string") return detail;
    if (Array.isArray(detail)) {
      const messages = (detail as ValidationItem[])
        .map((item) => {
          const raw = item?.msg || "";
          const clean = raw.replace(/^Value error,\s*/i, "");
          const field = (item?.loc || []).filter((p) => p !== "body" && p !== "query" && p !== "path").join(".");
          if (!clean) return "";
          return field && !/^(Field required|Input should)/i.test(clean) ? `${field}: ${clean}` : clean;
        })
        .filter(Boolean);
      if (messages.length) return messages.join(" · ");
    }
  }
  return fallback;
}

export async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const url = `${API_BASE}${path}`;
  let response: Response;
  try {
    response = await fetch(url, {
      ...options,
      cache: "no-store",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      headers: {
        Accept: "application/json",
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...(options.headers || {}),
      },
    });
  } catch {
    throw new ApiError(
      "Could not reach the lawyer matching service. Check your connection and try again. For the demo, start it with run.py dev-platform.",
      0,
    );
  }

  const text = await response.text();
  let payload: unknown = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    throw new ApiError(
      extractMessage(payload, `Request failed (${response.status}). Please try again.`),
      response.status,
    );
  }
  return payload as T;
}

function qs(params: Record<string, string | number | boolean | null | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue;
    search.set(key, String(value));
  }
  const out = search.toString();
  return out ? `?${out}` : "";
}

// ---- Meta -----------------------------------------------------------------

export const getHealth = () => apiFetch<Health>("/health");
export const getTaxonomy = () => apiFetch<Taxonomy>("/taxonomy");

// ---- Matching (Features 20-23) ---------------------------------------------

export const classifyNeed = (payload: { query?: string; issue_tags?: string[]; purpose?: string | null }) =>
  apiFetch<ClassifyResponse>("/lawyers/classify", { method: "POST", body: JSON.stringify(payload) });

export const matchLawyers = (payload: MatchRequest) =>
  apiFetch<MatchResponse>("/lawyers/match", { method: "POST", body: JSON.stringify(payload) });

// ---- Lawyers / profile (Feature 26) ----------------------------------------

export const listLawyers = (params: {
  city?: string;
  language?: string;
  specialty?: string;
  pro_bono?: boolean;
  q?: string;
  include_unverified?: boolean;
  limit?: number;
  offset?: number;
} = {}) => apiFetch<LawyerListResponse>(`/lawyers${qs(params)}`);

export const getLawyer = (id: string) => apiFetch<LawyerProfileResponse>(`/lawyers/${encodeURIComponent(id)}`);

export const updateLawyer = (id: string, payload: LawyerUpdate) =>
  apiFetch<{ lawyer: Lawyer; message: string }>(`/lawyers/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });

export const getLawyerRatings = (id: string, limit = 20) =>
  apiFetch<{ lawyer_id: string; lawyer_name: string; rating_summary: LawyerProfileResponse["rating_summary"]; ratings: Rating[] }>(
    `/lawyers/${encodeURIComponent(id)}/ratings${qs({ limit })}`,
  );

// ---- Intake (Feature 24) ---------------------------------------------------

export const createIntake = (lawyerId: string, payload: IntakeRequest) =>
  apiFetch<IntakeResponse>(`/lawyers/${encodeURIComponent(lawyerId)}/intake`, {
    method: "POST",
    body: JSON.stringify(payload),
  });

export const getIntake = (leadId: string) => apiFetch<{ lead: Lead; disclaimer: string }>(`/intakes/${encodeURIComponent(leadId)}`);

export const updateLead = (leadId: string, status: LeadStatus) =>
  apiFetch<{ lead: Lead; message: string }>(`/leads/${encodeURIComponent(leadId)}`, {
    method: "PATCH",
    body: JSON.stringify({ status }),
  });

// ---- Bookings + mock UPI escrow (Feature 27) --------------------------------

export const createBooking = (payload: BookingCreate) =>
  apiFetch<BookingCreateResponse>("/bookings", { method: "POST", body: JSON.stringify(payload) });

export const listBookings = (params: { lawyer_id?: string; status?: string; limit?: number } = {}) =>
  apiFetch<{ total: number; items: Booking[] }>(`/bookings${qs(params)}`);

export const getBooking = (id: string) =>
  apiFetch<{ booking: Booking; lawyer: Lawyer; payments: unknown[]; lead: Lead | null; disclaimer: string }>(
    `/bookings/${encodeURIComponent(id)}`,
  );

export const payBooking = (id: string, payload: { upi_id: string; simulate_failure?: boolean }) =>
  apiFetch<PayResponse>(`/bookings/${encodeURIComponent(id)}/pay`, {
    method: "POST",
    body: JSON.stringify(payload),
  });

export const completeBooking = (id: string) =>
  apiFetch<CompleteBookingResponse>(`/bookings/${encodeURIComponent(id)}/complete`, { method: "POST" });

export const cancelBooking = (id: string) =>
  apiFetch<CancelBookingResponse>(`/bookings/${encodeURIComponent(id)}/cancel`, { method: "POST" });

// ---- Ratings loop (Feature 25) ----------------------------------------------

export const createRating = (payload: {
  lawyer_id: string;
  booking_id?: string | null;
  rating: number;
  review?: string;
  tags?: string[];
  reviewer_name?: string;
}) => apiFetch<RatingResponse>("/ratings", { method: "POST", body: JSON.stringify(payload) });

export const getRecentRatings = (limit = 12) =>
  apiFetch<{ total: number; items: Rating[] }>(`/ratings/recent${qs({ limit })}`);

// ---- Lawyer portal (Feature 26) ---------------------------------------------

export const getPortalOverview = (lawyerId: string) =>
  apiFetch<PortalOverview>(`/portal/${encodeURIComponent(lawyerId)}/overview`);

export const getPortalLeads = (lawyerId: string, status?: string) =>
  apiFetch<{ total: number; items: Lead[] }>(`/portal/${encodeURIComponent(lawyerId)}/leads${qs({ status })}`);

export const getPortalBookings = (lawyerId: string) =>
  apiFetch<{ total: number; items: Booking[] }>(`/portal/${encodeURIComponent(lawyerId)}/bookings`);

// ---- NGO / admin dashboard ---------------------------------------------------

export const getAdminOverview = () => apiFetch<AdminOverview>("/admin/overview");

export const verifyLawyer = (lawyerId: string, verified: boolean) =>
  apiFetch<{ lawyer: Lawyer; message: string }>(`/admin/lawyers/${encodeURIComponent(lawyerId)}/verify`, {
    method: "POST",
    body: JSON.stringify({ verified }),
  });

export const resetDemo = () => apiFetch<{ status: string; message: string; lawyers: number }>("/admin/demo-reset", { method: "POST" });
