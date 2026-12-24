"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Avatar } from "@/features/lawyers/components/Avatar";
import { DisclaimerNote, PageHeader } from "@/features/lawyers/components/DisclaimerNote";
import { Icon } from "@/features/lawyers/components/Icons";
import { Pill } from "@/features/lawyers/components/Pill";
import { Stars } from "@/features/lawyers/components/Stars";
import { listLawyers } from "@/features/lawyers/lib/api";
import { inr } from "@/features/lawyers/lib/format";
import { useAsync, useTaxonomy } from "@/features/lawyers/lib/hooks";

export default function LawyersDirectoryPage() {
  const { taxonomy } = useTaxonomy();
  const [searchInput, setSearchInput] = useState("");
  const [q, setQ] = useState("");
  const [city, setCity] = useState("");
  const [language, setLanguage] = useState("");
  const [specialty, setSpecialty] = useState("");
  const [proBono, setProBono] = useState(false);

  const { data, loading, error, reload } = useAsync(
    () =>
      listLawyers({
        q: q || undefined,
        city: city || undefined,
        language: language || undefined,
        specialty: specialty || undefined,
        pro_bono: proBono ? true : undefined,
        limit: 100,
      }),
    [q, city, language, specialty, proBono],
  );

  const hasFilters = Boolean(q || city || language || specialty || proBono);
  const items = useMemo(() => data?.items || [], [data]);

  function clearFilters() {
    setSearchInput("");
    setQ("");
    setCity("");
    setLanguage("");
    setSpecialty("");
    setProBono(false);
  }

  return (
    <div className="container page-pad">
      <PageHeader
        eyebrow="Directory · Feature 26 read side"
        title="Advocate directory"
        lead="Browse every fictional verified advocate in the demo network. Pick filters to narrow the list, or let SheLaw classify your situation and rank the top 3 for you."
        actions={
          <Link href="/match" className="btn btn-primary">
            <Icon name="sparkles" size={16} /> Match me instead
          </Link>
        }
      />

      <div className="panel filter-panel">
        <form
          className="filter-search"
          onSubmit={(event) => {
            event.preventDefault();
            setQ(searchInput.trim());
          }}
        >
          <span className="search-box">
            <Icon name="search" size={17} />
            <input
              className="search-input"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Search by name, firm, city, specialty or language…"
              aria-label="Search advocates"
            />
          </span>
          <button type="submit" className="btn btn-outline btn-sm">
            Search
          </button>
        </form>
        <div className="filter-grid">
          <label className="field field-compact">
            <span className="field-label">City</span>
            <select className="select" value={city} onChange={(event) => setCity(event.target.value)}>
              <option value="">All cities</option>
              {(taxonomy?.cities || []).map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name}, {c.state}
                </option>
              ))}
            </select>
          </label>
          <label className="field field-compact">
            <span className="field-label">Language</span>
            <select className="select" value={language} onChange={(event) => setLanguage(event.target.value)}>
              <option value="">Any language</option>
              {(taxonomy?.languages || []).map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field field-compact">
            <span className="field-label">Specialty</span>
            <select className="select" value={specialty} onChange={(event) => setSpecialty(event.target.value)}>
              <option value="">All specialties</option>
              {(taxonomy?.specialties || []).map((spec) => (
                <option key={spec.id} value={spec.id}>
                  {spec.short}
                  {spec.lawyer_count ? ` (${spec.lawyer_count})` : ""}
                </option>
              ))}
            </select>
          </label>
          <label className="check-chip">
            <input
              type="checkbox"
              checked={proBono}
              onChange={(event) => setProBono(event.target.checked)}
            />
            <span>
              <Icon name="heart" size={15} /> Accepts pro bono
            </span>
          </label>
        </div>
        {hasFilters && (
          <div className="filter-foot">
            <span className="muted small">
              Filters are applied strictly here — no auto-widening. Matching does that for you.
            </span>
            <button type="button" className="text-btn" onClick={clearFilters}>
              <Icon name="x" size={14} /> Clear all filters
            </button>
          </div>
        )}
      </div>

      <div className="list-meta">
        <span>
          {loading && !data ? (
            "Loading advocates…"
          ) : (
            <>
              Showing <strong>{items.length}</strong> of <strong>{data?.total ?? 0}</strong> verified
              advocates · sorted by client rating
            </>
          )}
        </span>
        {taxonomy?.stats && (
          <span className="muted small">
            {taxonomy.stats.pro_bono} accept pro bono · {taxonomy.stats.free_legal_aid} are free legal aid
          </span>
        )}
      </div>

      {error && (
        <div className="alert alert-error" role="alert">
          <Icon name="alert" size={18} />
          <div>
            <strong>Could not load the directory.</strong>
            <p>{error}</p>
            <button type="button" className="btn btn-outline btn-sm" onClick={reload}>
              <Icon name="refresh" size={15} /> Retry
            </button>
          </div>
        </div>
      )}

      {loading && !data && (
        <div className="lawyer-grid">
          {[0, 1, 2, 3, 4, 5].map((index) => (
            <div className="lawyer-card skeleton-card" key={index}>
              <div className="skeleton skeleton-avatar" />
              <div className="skeleton-lines">
                <div className="skeleton skeleton-line w-60" />
                <div className="skeleton skeleton-line w-40" />
                <div className="skeleton skeleton-line w-80" />
              </div>
            </div>
          ))}
        </div>
      )}

      {!error && data && items.length === 0 && (
        <div className="empty-state">
          <span className="empty-icon">
            <Icon name="search" size={26} />
          </span>
          <h3>No advocates match these filters</h3>
          <p>
            Try removing a filter, or run the matcher — it automatically widens filters step by step
            and tells you exactly what it relaxed.
          </p>
          <div className="empty-actions">
            <button type="button" className="btn btn-outline" onClick={clearFilters}>
              Clear filters
            </button>
            <Link href="/match" className="btn btn-primary">
              Match me instead
            </Link>
          </div>
        </div>
      )}

      {items.length > 0 && (
        <div className="lawyer-grid">
          {items.map((lawyer) => (
            <article className="lawyer-card" key={lawyer.id}>
              <div className="lawyer-card-head">
                <Avatar name={lawyer.name} seed={lawyer.id} size="md" />
                <div className="lawyer-card-title">
                  <Link href={`/lawyers/${lawyer.id}`} className="lawyer-name">
                    {lawyer.name}
                  </Link>
                  <span className="lawyer-firm">{lawyer.firm}</span>
                  <span className="lawyer-loc">
                    <Icon name="pin" size={13} /> {lawyer.city}, {lawyer.state}
                    <span className="dot-sep">·</span>
                    <Icon name="verified" size={13} className="icon-green" /> Verified (mock)
                  </span>
                </div>
              </div>

              <div className="lawyer-card-rating">
                <Stars rating={lawyer.rating_avg} count={lawyer.rating_count} size={14} showValue />
                <span className="dot-sep">·</span>
                <span>{lawyer.years_experience} yrs</span>
              </div>

              <div className="chip-cloud chip-cloud-tight">
                {lawyer.specialty_labels.slice(0, 3).map((label) => (
                  <Pill key={label} tone="outline">
                    {label}
                  </Pill>
                ))}
                {lawyer.specialty_labels.length > 3 && (
                  <Pill tone="neutral">+{lawyer.specialty_labels.length - 3}</Pill>
                )}
              </div>

              <p className="lawyer-langs">
                <Icon name="chat" size={14} /> {lawyer.language_names.join(", ")}
              </p>

              <div className="lawyer-card-foot">
                <div className="lawyer-fee">
                  {lawyer.consultation_fee === 0 ? (
                    <strong className="fee-free">Free legal aid</strong>
                  ) : (
                    <>
                      <strong>{inr(lawyer.consultation_fee)}</strong>
                      <span> / consultation</span>
                    </>
                  )}
                  {lawyer.accepts_pro_bono && lawyer.consultation_fee > 0 && (
                    <span className="fee-pb">
                      <Icon name="heart" size={12} /> Pro bono accepted
                    </span>
                  )}
                </div>
                <div className="lawyer-card-actions">
                  <Link href={`/lawyers/${lawyer.id}`} className="btn btn-outline btn-sm">
                    View profile
                  </Link>
                  <Link href={`/booking?lawyer=${encodeURIComponent(lawyer.id)}`} className="btn btn-primary btn-sm">
                    Book
                  </Link>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      <div className="data-note">
        <Icon name="info" size={18} />
        <p>
          <strong>Demo data:</strong> every advocate, firm, review, phone number and Bar Council
          registration here is fictional. Probing a profile shows how reviews feed the 15% rating
          component of the match score.
        </p>
      </div>
      <DisclaimerNote subtle />
    </div>
  );
}
