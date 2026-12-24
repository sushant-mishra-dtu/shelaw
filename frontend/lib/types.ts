// Shared API types for the SheLaw Lawyer Matching slice (Member 4, Features 20-27).

export type PurposeId = "advisory" | "mediation" | "filing" | "defense";
export type ModeId = "video" | "phone" | "in_person";
export type LeadStatus = "new" | "contacted" | "accepted" | "declined" | "consulted" | "closed";
export type Urgency = "low" | "medium" | "high";
export type PreferredMode = "phone" | "whatsapp" | "video" | "in_person";
export type FeeTier = "legal_aid" | "low" | "medium" | "high";
export type BookingStatus = "pending_payment" | "confirmed" | "completed" | "cancelled";
export type PaymentStatus = "unpaid" | "failed" | "escrow_held" | "released" | "refunded" | "not_required";

export const DISCLAIMER = "This is legal information, not legal advice.";

export interface Health {
  status: string;
  service: string;
  version: string;
  database: string;
  db_path: string;
  lawyers: number;
  ratings: number;
  disclaimer: string;
}

export interface PurposeInfo {
  id: PurposeId;
  label: string;
  short: string;
  description: string;
  icon: string;
}

export interface SpecialtyInfo {
  id: string;
  label: string;
  short: string;
  description: string;
  lawyer_count?: number;
}

export interface IssueInfo {
  id: string;
  label: string;
  short: string;
  description: string;
  default_purpose: PurposeId;
  specialties: { id: string; label: string; weight: number }[];
}

export interface LanguageInfo {
  code: string;
  name: string;
  lawyer_count?: number;
}

export interface CityInfo {
  name: string;
  state: string;
  lawyer_count?: number;
}

export interface FeeTierInfo {
  id: FeeTier;
  label: string;
  description: string;
  max_fee: number | null;
}

export interface Taxonomy {
  purposes: PurposeInfo[];
  specialties: SpecialtyInfo[];
  issues: IssueInfo[];
  languages: LanguageInfo[];
  cities: CityInfo[];
  fee_tiers: FeeTierInfo[];
  consultation_modes: { id: ModeId; label: string }[];
  matching_weights: Record<string, number>;
  disclaimer: string;
  stats?: {
    lawyers: number;
    verified: number;
    pro_bono: number;
    free_legal_aid: number;
    cities: number;
    languages: number;
    avg_rating: number;
  };
}

export interface Lawyer {
  id: string;
  name: string;
  firm: string;
  bio: string;
  city: string;
  state: string;
  courts: string[];
  languages: string[];
  specialties: string[];
  services: PurposeId[];
  consultation_modes: ModeId[];
  working_days: string[];
  slots: string[];
  fee_tier: FeeTier;
  consultation_fee: number;
  accepts_pro_bono: boolean;
  years_experience: number;
  cases_handled: number;
  response_time_hours: number;
  rating_avg: number;
  rating_count: number;
  whatsapp: string;
  phone: string;
  email: string;
  bar_council_state: string;
  bar_reg_no: string;
  verified: boolean;
  created_at: string;
  // Derived fields added by the API
  language_names: string[];
  specialty_labels: string[];
  fee_tier_label: string;
  whatsapp_url: string;
  call_url: string;
  phone_display: string;
}

export interface LawyerMini {
  id: string;
  name: string;
  firm: string;
  city: string;
  state: string;
  photo: null;
  languages: string[];
  language_names: string[];
  specialties: string[];
  specialty_labels: string[];
  consultation_fee: number;
  fee_tier: FeeTier;
  fee_tier_label: string;
  accepts_pro_bono: boolean;
  rating_avg: number;
  rating_count: number;
  verified: boolean;
  whatsapp: string;
  phone: string;
  whatsapp_url: string;
  call_url: string;
  phone_display: string;
}

export interface BreakdownItem {
  key: "specialty" | "purpose" | "language" | "location" | "fee" | "rating";
  label: string;
  weight: number;
  active: boolean;
  fraction: number;
  max_points: number;
  points: number;
  detail: string;
}

export interface MatchInfo {
  score: number;
  score_display: string;
  breakdown: BreakdownItem[];
  reasons: string[];
  matched_specialties: string[];
  badges: string[];
  relaxed_filters: string[];
  rank: number;
}

export interface MatchedLawyer extends Lawyer {
  match: MatchInfo;
}

export interface ClassifyResponse {
  classification: {
    purpose: PurposeId;
    label: string;
    short: string;
    confidence: number;
    confidence_label: "high" | "medium" | "low";
    source: "explicit" | "keywords" | "issue_default" | "default";
    scores: Record<PurposeId, number>;
    signals: { purpose: PurposeId; phrase: string; weight: number }[];
    runner_up: PurposeId | null;
    explicit?: PurposeId | null;
  };
  legal_aid: { legal_aid: boolean; signals: string[] };
  issue_detection: { tags: string[]; provided: string[]; detected: DetectedIssue[]; unknown_tags: string[] };
  specialty_map: {
    basis: "issues" | "purpose_default";
    weights: Record<string, number>;
    normalized: Record<string, number>;
    per_issue: SpecialtyMapIssue[];
  };
  suggested_filters: { max_fee: number | null; max_fee_implied_by_legal_aid: boolean };
  notes: string[];
  disclaimer: string;
}

export interface DetectedIssue {
  tag: string;
  label: string;
  short: string;
  score: number;
  matched_keywords: string[];
}

export interface SpecialtyMapIssue {
  tag: string;
  label: string;
  specialties: { id: string; label: string; short: string; weight: number }[];
}

export interface MatchResponse {
  classification: ClassifyResponse["classification"];
  legal_aid: { legal_aid: boolean; signals: string[] };
  issue_detection: { tags: string[]; provided: string[]; detected: DetectedIssue[]; unknown_tags: string[] };
  specialty_map: ClassifyResponse["specialty_map"];
  filters_applied: {
    language: string | null;
    language_name: string | null;
    city: string | null;
    state: string | null;
    max_fee: number | null;
    pro_bono_only: boolean;
    max_fee_implied_by_legal_aid: boolean;
  };
  weights: { base: Record<string, number>; active_total: number };
  total_lawyers_considered: number;
  strict_pool_size: number;
  pool_size: number;
  relaxations: { code: string; label: string; detail: string }[];
  results: MatchedLawyer[];
  notes: string[];
  disclaimer: string;
  generated_at: string;
}

export interface MatchRequest {
  query?: string;
  issue_tags?: string[];
  purpose?: PurposeId | null;
  language?: string | null;
  city?: string | null;
  max_fee?: number | null;
  pro_bono_only?: boolean;
  limit?: number;
  auto_relax?: boolean;
}

export interface Rating {
  id: number;
  lawyer_id: string;
  booking_id: string | null;
  reviewer_name: string;
  rating: number;
  review: string;
  tags: string[];
  created_at: string;
  lawyer_name?: string;
  lawyer_city?: string;
  lawyer_specialties?: string[];
}

export interface RatingSummary {
  avg: number;
  count: number;
  distribution: Record<string, number>;
}

export interface LawyerProfileResponse {
  lawyer: Lawyer;
  rating_summary: RatingSummary;
  reviews: Rating[];
  rating_loop_note: string;
  disclaimer: string;
}

export interface LawyerListResponse {
  total: number;
  count: number;
  items: Lawyer[];
}

export interface Lead {
  id: string;
  lawyer_id: string;
  client_name: string;
  contact: string;
  query: string;
  purpose: PurposeId;
  issue_tags: string[];
  issue_labels: string[];
  language: string | null;
  language_name: string | null;
  city: string | null;
  urgency: Urgency;
  preferred_mode: PreferredMode;
  preferred_mode_label: string;
  preferred_time: string;
  message: string;
  summary_text: string;
  whatsapp_url: string;
  call_url: string;
  status: LeadStatus;
  source: string;
  created_at: string;
  updated_at: string;
  lawyer_name?: string;
  lawyer_firm?: string;
  lawyer_city?: string;
  purpose_label?: string;
}

export interface IntakeRequest {
  client_name?: string;
  contact?: string;
  query?: string;
  issue_tags?: string[];
  purpose?: PurposeId | null;
  language?: string | null;
  city?: string | null;
  urgency?: Urgency | null;
  preferred_mode?: PreferredMode;
  preferred_time?: string;
  message?: string;
  consent: boolean;
}

export interface IntakeResponse {
  lead: Lead;
  lawyer: LawyerMini;
  classification: ClassifyResponse["classification"];
  urgency: Urgency;
  urgency_cues: string[];
  contact_links: { whatsapp: string; call: string; summary_preview: string };
  message: string;
  disclaimer: string;
}

export interface Payment {
  id: string;
  booking_id: string;
  upi_id: string;
  amount: number;
  method: string;
  status: "pending" | "success" | "released" | "failed" | "refunded";
  txn_ref: string;
  created_at: string;
}

export interface Booking {
  id: string;
  lead_id: string | null;
  lawyer_id: string;
  slot_date: string;
  slot_time: string;
  mode: ModeId;
  mode_label: string;
  purpose: PurposeId;
  purpose_label: string;
  fee: number;
  commission_rate: number;
  commission_amount: number;
  commission_percent: number;
  lawyer_payout: number;
  status: BookingStatus;
  payment_status: PaymentStatus;
  notes: string;
  created_at: string;
  updated_at: string;
  payment?: Payment | null;
}

export interface BookingCreate {
  lawyer_id: string;
  lead_id?: string | null;
  slot_date: string;
  slot_time: string;
  mode: ModeId;
  purpose: PurposeId;
  notes?: string;
}

export interface BookingExtras {
  booking: Booking;
  lawyer: LawyerMini;
  payments: Payment[];
  lead: Lead | null;
  disclaimer: string;
}

export interface BookingCreateResponse extends BookingExtras {
  next_step: string;
  payment_required: boolean;
  escrow_policy: { commission_note: string; escrow_note: string };
}

export interface PayResponse {
  status: "success" | "failed";
  payment: Payment;
  booking: Booking;
  lawyer: LawyerMini;
  receipt?: {
    booking_id: string;
    txn_ref: string;
    upi_id: string;
    amount_paid: number;
    held_in_escrow: number;
    platform_commission_on_release: number;
    advocate_payout_on_release: number;
    payment_mode: string;
  };
  message: string;
}

export interface CompleteBookingResponse extends BookingExtras {
  escrow_release: {
    gross_fee: number;
    platform_commission: number;
    commission_percent: number;
    advocate_payout: number;
  } | null;
  message: string;
}

export interface CancelBookingResponse extends BookingExtras {
  message: string;
  refunded?: boolean;
}

export interface RatingResponse {
  rating: Rating;
  lawyer: { id: string; name: string; city: string; rating_avg: number; rating_count: number };
  aggregate_change: {
    before_avg: number;
    before_count: number;
    after_avg: number;
    after_count: number;
    delta: number;
  };
  matching_impact: string;
  message: string;
  disclaimer: string;
}

export interface PortalOverview {
  lawyer: Lawyer;
  stats: {
    total_leads: number;
    new_leads: number;
    accepted_leads: number;
    high_urgency_leads: number;
    total_bookings: number;
    pending_payment_bookings: number;
    upcoming_consultations: number;
    completed_consultations: number;
    cancelled_bookings: number;
    escrow_held_gross: number;
    escrow_held_payout: number;
    released_earnings: number;
    platform_commission_paid: number;
    rating_avg: number;
    rating_count: number;
  };
  leads: Lead[];
  bookings: Booking[];
  reviews: Rating[];
  rating_summary: RatingSummary;
  commission_policy: { label: string; rate_percent: number }[];
  disclaimer: string;
}

export interface AdminLawyerRow {
  id: string;
  name: string;
  firm: string;
  city: string;
  state: string;
  specialties: string[];
  specialty_labels: string[];
  fee_tier: FeeTier;
  fee_tier_label: string;
  consultation_fee: number;
  accepts_pro_bono: boolean;
  rating_avg: number;
  rating_count: number;
  verified: boolean;
  years_experience: number;
  response_time_hours: number;
  leads_count: number;
  bookings_count: number;
}

export interface AdminOverview {
  kpis: {
    lawyers_total: number;
    lawyers_verified: number;
    lawyers_unverified: number;
    pro_bono_lawyers: number;
    free_legal_aid_lawyers: number;
    cities_covered: number;
    languages_covered: number;
    avg_rating: number;
    ratings_total: number;
    leads_total: number;
    leads_new: number;
    leads_high_urgency: number;
    bookings_total: number;
    bookings_confirmed: number;
    bookings_completed: number;
    gmv_confirmed: number;
    escrow_held_gross: number;
    released_to_lawyers: number;
    platform_commission_earned: number;
    platform_commission_in_escrow: number;
    refunded_total: number;
  };
  leads_by_status: Record<LeadStatus, number>;
  leads_by_purpose: Record<PurposeId, number>;
  leads_by_urgency: Record<Urgency, number>;
  bookings_by_status: Record<BookingStatus, number>;
  lawyers_by_specialty: { id: string; label: string; full_label: string; count: number }[];
  lawyers_by_city: { city: string; count: number }[];
  top_lawyers: { id: string; name: string; city: string; specialty_labels: string[]; rating_avg: number; rating_count: number }[];
  recent_leads: Lead[];
  recent_bookings: Booking[];
  recent_ratings: Rating[];
  recent_payments: Payment[];
  lawyers: AdminLawyerRow[];
  disclaimer: string;
}

export interface LawyerUpdate {
  bio?: string;
  city?: string;
  consultation_fee?: number;
  accepts_pro_bono?: boolean;
  services?: PurposeId[];
  languages?: string[];
  specialties?: string[];
  consultation_modes?: ModeId[];
  working_days?: string[];
  slots?: string[];
  response_time_hours?: number;
}
