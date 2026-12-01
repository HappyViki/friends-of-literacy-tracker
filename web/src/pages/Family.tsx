// One family: adults, children, cards, books received, giveaways and survey answers.
import { useState, type FormEvent, type ReactNode } from "react";
import { api } from "../auth";
import { languageName, useApp } from "../context";
import { LibraryCard } from "../LibraryCard";
import type { Child, Family, Guardian, Survey } from "../types";
import { AGE_RANGES } from "./Intake";
import {
  CARD_STATUS_LABEL,
  ConfirmAction,
  ErrorBox,
  Loading,
  Notice,
  PagerBar,
  familyName,
  fmtDate,
  fmtDateTime,
  fmtPhone,
  fullName,
  plural,
  toApiError,
  useAsync,
  usePager,
} from "../ui";

const MAX_ADULTS = 4;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function FamilyPage({ householdId }: { householdId: string }) {
  const { languages } = useApp();
  const fam = useAsync(() => api<Family>(`/api/households/${householdId}`), [householdId]);
  const surveys = useAsync(() => api<Survey[]>("/api/surveys"), []);
  const [showCard, setShowCard] = useState(false);
  const visits = usePager(fam.data?.giveaways ?? [], { resetKey: householdId });
  const answers = usePager(fam.data?.surveyResponses ?? [], { resetKey: householdId });

  if (fam.loading && !fam.data) return <Loading label="Loading family…" />;
  if (fam.error && !fam.data) return <ErrorBox error={fam.error} onRetry={fam.reload} />;
  const f = fam.data!;
  const taken = new Set(f.surveyResponses.map((r) => r.survey));

  return (
    <div className="stack">
      <section className="card family-head">
        <div>
          <p className="eyebrow">Family</p>
          <h1>{f.guardians.map(fullName).join(" & ")}</h1>
          <p className="muted">
            Signed up {fmtDate(f.signedUpAt)} at {f.signedUpAtLocation} · ZIP {f.zipCode}
            {f.languages.length > 0 && <> · Speaks {f.languages.map((c) => languageName(languages, c)).join(", ")}</>}
          </p>
        </div>
        <div className="head-card">
          <p className="muted small">Library card</p>
          <button className="card-number big" onClick={() => setShowCard((s) => !s)} title="Show printable card">
            {f.cardNumber ?? "No active card"}
          </button>
          <p className="muted small">{plural(f.booksReceived, "book")} received</p>
        </div>
      </section>
      {showCard && f.cardNumber && (
        <section className="card">
          <LibraryCard number={f.cardNumber} name={familyName(f)} />
        </section>
      )}

      {f.surveyDue && (
        <Notice kind="warn">
          <b>{f.surveyDue.survey === "intake" ? "First-visit survey not done yet." : "Returning-visitors survey is due."}</b>{" "}
          {f.surveyDue.survey === "returning" && <>{f.surveyDue.reason}. </>}
          <a href={`#/family/${f.householdId}/survey/${f.surveyDue.survey}`}>Ask it now</a> — it only takes a minute.
        </Notice>
      )}

      <div className="actions sticky-actions">
        <a className="button primary" href={`#/family/${f.householdId}/give`}>
          🎁 Give books
        </a>
        {f.surveyDue && (
          <a className="button primary" href={`#/family/${f.householdId}/survey/${f.surveyDue.survey}`}>
            📝 {f.surveyDue.name}
          </a>
        )}
        {(surveys.data ?? [])
          .filter((s) => s.key !== f.surveyDue?.survey)
          .map((s) => (
            <a key={s.key} className="button secondary" href={`#/family/${f.householdId}/survey/${s.key}`}>
              📝 {s.name}
              {taken.has(s.key) ? " (again)" : ""}
            </a>
          ))}
      </div>

      <div className="two-col">
        <section className="card">
          <h2>💜 Adults</h2>
          <ul className="plain">
            {f.guardians.map((g) => (
              <AdultRow key={g.id} g={g} householdId={f.householdId} onlyAdult={f.guardians.length === 1} onDone={fam.set} />
            ))}
          </ul>
          {f.guardians.length < MAX_ADULTS ? (
            <AddPerson label="+ Add an adult">{(close) => <AdultForm householdId={f.householdId} onDone={(x) => (fam.set(x), close())} onCancel={close} />}</AddPerson>
          ) : (
            <p className="muted small">This family has the most adults allowed ({MAX_ADULTS}).</p>
          )}
        </section>

        <section className="card">
          <h2>🧸 Children</h2>
          {f.children.length === 0 && <p className="muted">No children listed yet.</p>}
          <ul className="plain">
            {f.children.map((c) => {
              const books = f.giveaways.flatMap((g) => g.books).filter((b) => b.forChildId === c.id).reduce((s, b) => s + b.quantity, 0);
              return <ChildRow key={c.id} c={c} books={books} householdId={f.householdId} onDone={fam.set} />;
            })}
          </ul>
          <AddPerson label="+ Add a child">{(close) => <ChildForm householdId={f.householdId} onDone={(x) => (fam.set(x), close())} onCancel={close} />}</AddPerson>
        </section>
      </div>

      <section className="card">
        <h2>🎁 Books received</h2>
        {f.giveaways.length === 0 ? (
          <p className="muted">No books yet. Give the first ones!</p>
        ) : (
          <ol className="timeline">
            {visits.rows.map((g) => (
              <li key={g.distributionId}>
                <p className="tl-head">
                  <b>{fmtDateTime(g.distributedAt)}</b> <span className="muted">at {g.location}</span>
                </p>
                <ul className="book-list">
                  {g.books.map((b, i) => (
                    <li key={i}>
                      <a href={`#/books/scan/${b.isbn}`}>{b.title}</a>
                      <span className="muted small">
                        {" "}
                        · {[b.readingLevel, b.language, b.category].filter(Boolean).join(" · ")} · {b.condition}
                        {b.quantity > 1 && ` ×${b.quantity}`}
                        {b.forChild && ` · for ${b.forChild}`}
                      </span>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        )}
        <PagerBar pager={visits} noun="visits" />
      </section>

      <section className="card">
        <h2>📝 Surveys</h2>
        {f.surveyResponses.length === 0 ? (
          <p className="muted">No surveys yet.</p>
        ) : (
          <div className="survey-answers">
            {answers.rows.map((r) => {
              const s = surveys.data?.find((x) => x.key === r.survey);
              return (
                <div key={r.responseId} className="sub">
                  <p className="tl-head">
                    <b>{r.surveyName}</b> <span className="muted">· {fmtDate(r.submittedAt)}</span>
                  </p>
                  <dl>
                    {Object.entries(r.answers).map(([k, v]) => {
                      const q = s?.questions.find((x) => x.key === k);
                      return (
                        <div key={k}>
                          <dt>{q?.prompt.en ?? k.replaceAll("_", " ")}</dt>
                          <dd>{formatAnswer(v, q?.choices ?? null)}</dd>
                        </div>
                      );
                    })}
                  </dl>
                </div>
              );
            })}
          </div>
        )}
        <PagerBar pager={answers} noun="surveys" />
      </section>

      <section className="card">
        <h2>🪪 Library cards</h2>
        <div className="table-scroll">
        <table className="table">
          <thead>
            <tr>
              <th>Number</th>
              <th>Status</th>
              <th>Issued</th>
            </tr>
          </thead>
          <tbody>
            {f.cards.map((c) => (
              <tr key={c.number}>
                <td className="mono">{c.number}</td>
                <td>
                  <span className={`status ${c.status}`}>{CARD_STATUS_LABEL[c.status] ?? c.status}</span>
                </td>
                <td>
                  {fmtDate(c.issuedAt)} at {c.issuedAtLocation}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
        <ReplaceCard householdId={f.householdId} onDone={fam.set} />
      </section>
    </div>
  );
}

function formatAnswer(v: unknown, choices: { value: string; label: Record<string, string> }[] | null) {
  if (typeof v === "boolean") return v ? "Yes" : "No";
  const label = (x: unknown) => choices?.find((c) => c.value === x)?.label.en ?? String(x);
  if (Array.isArray(v)) return v.map(label).join(", ");
  return label(v);
}

function ReplaceCard({ householdId, onDone }: { householdId: string; onDone: (f: Family) => void }) {
  const { location } = useApp();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<"lost" | "replaced">("lost");
  const [error, setError] = useState<Error | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const f = await api<Family>(`/api/households/${householdId}/cards`, { json: { locationId: location.id, reason } });
      onDone(f);
      setDone(f.cardNumber);
      setOpen(false);
    } catch (err) {
      setError(toApiError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="replace">
      {done && <Notice kind="ok">New card issued: <b className="mono">{done}</b>. The old number still finds this family, with a warning.</Notice>}
      {!open ? (
        <button className="secondary" onClick={() => setOpen(true)}>
          Replace a lost card
        </button>
      ) : (
        <div className="sub">
          <p>The current card stops working for giveaways and a new number is issued at {location.name}.</p>
          <div className="segmented" role="radiogroup" aria-label="Why">
            <button type="button" role="radio" aria-checked={reason === "lost"} className={reason === "lost" ? "on" : ""} onClick={() => setReason("lost")}>
              Lost
            </button>
            <button type="button" role="radio" aria-checked={reason === "replaced"} className={reason === "replaced" ? "on" : ""} onClick={() => setReason("replaced")}>
              Damaged / replaced
            </button>
          </div>
          <ErrorBox error={error} />
          <div className="actions">
            <button className="primary" onClick={submit} disabled={busy}>
              {busy ? "Issuing…" : "Issue new card"}
            </button>
            <button className="ghost" onClick={() => setOpen(false)}>
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- adults and children

/** "+ Add …" button that opens a form in place. */
function AddPerson({ label, children }: { label: string; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  if (!open)
    return (
      <button className="add" onClick={() => setOpen(true)}>
        {label}
      </button>
    );
  return <>{children(() => setOpen(false))}</>;
}

function AdultRow({ g, householdId, onlyAdult, onDone }: { g: Guardian; householdId: string; onlyAdult: boolean; onDone: (f: Family) => void }) {
  const { languages } = useApp();
  const [editing, setEditing] = useState(false);
  if (editing)
    return (
      <li className="person">
        <AdultForm householdId={householdId} adult={g} onDone={(f) => (onDone(f), setEditing(false))} onCancel={() => setEditing(false)} />
      </li>
    );
  return (
    <li className="person">
      <b>{fullName(g)}</b>
      <span className="muted small">
        {[g.email, fmtPhone(g.phone)].filter(Boolean).join(" · ")}
        {g.ageRange && ` · ${g.ageRange === "prefer_not_to_say" ? "age not given" : `age ${g.ageRange}`}`}
        {g.preferredLanguage && ` · prefers ${languageName(languages, g.preferredLanguage)}`}
        {g.contactConsent && " · OK to contact"}
      </span>
      <div className="person-actions">
        <button className="link" onClick={() => setEditing(true)}>
          Edit
        </button>
        {onlyAdult ? (
          <span className="muted small">A family needs at least one adult, so this one can't be removed.</span>
        ) : (
          <ConfirmAction
            label="Remove"
            question={
              <>
                Remove <b>{fullName(g)}</b> from this family? Their name and contact details are deleted. Surveys they answered stay with
                the family.
              </>
            }
            onConfirm={async () => onDone(await api<Family>(`/api/households/${householdId}/guardians/${g.id}`, { method: "DELETE" }))}
          />
        )}
      </div>
    </li>
  );
}

function ChildRow({ c, books, householdId, onDone }: { c: Child; books: number; householdId: string; onDone: (f: Family) => void }) {
  const [editing, setEditing] = useState(false);
  if (editing)
    return (
      <li className="person">
        <ChildForm householdId={householdId} child={c} onDone={(f) => (onDone(f), setEditing(false))} onCancel={() => setEditing(false)} />
      </li>
    );
  return (
    <li className="person">
      <b>{c.firstName}</b>
      <span className="muted small">
        {c.age != null ? `${c.birthYearEstimated ? "about " : ""}${c.age} ${c.age === 1 ? "yr" : "yrs"}` : "age unknown"}
        {c.ageBracket && ` · ages ${c.ageBracket}`}
        {c.birthYear && ` · born ${c.birthMonth ? MONTHS[c.birthMonth - 1] + " " : ""}${c.birthYear}${c.birthYearEstimated ? " (est.)" : ""}`}
        {` · ${plural(books, "book")}`}
      </span>
      <div className="person-actions">
        <button className="link" onClick={() => setEditing(true)}>
          Edit
        </button>
        {books > 0 ? (
          <span className="muted small">Has received books, so stays on the record. Edit if something is wrong.</span>
        ) : (
          <ConfirmAction
            label="Remove"
            question={
              <>
                Remove <b>{c.firstName}</b> from this family? Use this only if they were added by mistake.
              </>
            }
            onConfirm={async () => onDone(await api<Family>(`/api/households/${householdId}/children/${c.id}`, { method: "DELETE" }))}
          />
        )}
      </div>
    </li>
  );
}

/** Add a child, or correct one (`child` given). */
function ChildForm({ householdId, child, onDone, onCancel }: { householdId: string; child?: Child; onDone: (f: Family) => void; onCancel: () => void }) {
  // A child whose birth year was worked out from an age is edited as an age.
  const known = child && !child.birthYearEstimated;
  const [firstName, setFirstName] = useState(child?.firstName ?? "");
  const [birthYear, setBirthYear] = useState(known && child.birthYear != null ? String(child.birthYear) : "");
  const [birthMonth, setBirthMonth] = useState(known && child.birthMonth != null ? String(child.birthMonth) : "");
  const [age, setAge] = useState(child && !known && child.age != null ? String(child.age) : "");
  const [error, setError] = useState<Error | null>(null);
  const [busy, setBusy] = useState(false);
  const id = child ? `c-${child.id}` : "nc";

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const body =
        birthYear !== ""
          ? { firstName, birthYear: Number(birthYear), birthMonth: birthMonth ? Number(birthMonth) : null }
          : { firstName, age: age === "" ? null : Number(age) };
      const path = `/api/households/${householdId}/children${child ? `/${child.id}` : ""}`;
      onDone(await api<Family>(path, child ? { method: "PATCH", json: body } : { json: body }));
    } catch (err) {
      setError(toApiError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="child" onSubmit={submit}>
      <label htmlFor={`${id}-first`}>First name</label>
      <input id={`${id}-first`} value={firstName} onChange={(e) => setFirstName(e.target.value)} required autoFocus />
      <div className="grid3">
        <div>
          <label htmlFor={`${id}-year`}>Birth year</label>
          <input id={`${id}-year`} type="number" inputMode="numeric" value={birthYear} onChange={(e) => setBirthYear(e.target.value)} />
        </div>
        <div>
          <label htmlFor={`${id}-month`}>Month</label>
          <select id={`${id}-month`} value={birthMonth} onChange={(e) => setBirthMonth(e.target.value)}>
            <option value="">—</option>
            {MONTHS.map((m, i) => (
              <option key={m} value={i + 1}>
                {m}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor={`${id}-age`}>…or age</label>
          <input
            id={`${id}-age`}
            type="number"
            inputMode="numeric"
            min={0}
            max={25}
            value={age}
            onChange={(e) => setAge(e.target.value)}
            disabled={birthYear !== ""}
          />
        </div>
      </div>
      <ErrorBox error={error} />
      <div className="actions">
        <button className="primary" disabled={busy}>
          {busy ? "Saving…" : child ? "Save changes" : "Add child"}
        </button>
        <button type="button" className="ghost" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

/** Add an adult, or correct one (`adult` given). */
function AdultForm({ householdId, adult, onDone, onCancel }: { householdId: string; adult?: Guardian; onDone: (f: Family) => void; onCancel: () => void }) {
  const { languages } = useApp();
  const [a, setA] = useState({
    firstName: adult?.firstName ?? "",
    lastName: adult?.lastName ?? "",
    email: adult?.email ?? "",
    phone: adult?.phone ? (fmtPhone(adult.phone) ?? adult.phone) : "",
    ageRange: adult?.ageRange ?? "",
    preferredLanguage: adult?.preferredLanguage ?? "",
    contactConsent: adult?.contactConsent ?? false,
  });
  const [error, setError] = useState<Error | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<typeof a>) => setA((x) => ({ ...x, ...patch }));
  const id = adult ? `a-${adult.id}` : "na";

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!a.email.trim() && !a.phone.trim()) return setError(new Error("Add an email or a phone number (either is fine)."));
    setBusy(true);
    setError(null);
    try {
      const body = {
        firstName: a.firstName,
        lastName: a.lastName || null,
        email: a.email || null,
        phone: a.phone || null,
        ageRange: a.ageRange || null,
        preferredLanguage: a.preferredLanguage || null,
        contactConsent: a.contactConsent,
      };
      const path = `/api/households/${householdId}/guardians${adult ? `/${adult.id}` : ""}`;
      onDone(await api<Family>(path, adult ? { method: "PATCH", json: body } : { json: body }));
    } catch (err) {
      setError(toApiError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="child" onSubmit={submit}>
      <div className="grid2">
        <div>
          <label htmlFor={`${id}-first`}>First name</label>
          <input id={`${id}-first`} value={a.firstName} onChange={(e) => set({ firstName: e.target.value })} required autoFocus />
        </div>
        <div>
          <label htmlFor={`${id}-last`}>
            Last name <span className="opt">optional</span>
          </label>
          <input id={`${id}-last`} value={a.lastName} onChange={(e) => set({ lastName: e.target.value })} />
        </div>
        <div>
          <label htmlFor={`${id}-email`}>Email</label>
          <input id={`${id}-email`} type="email" value={a.email} onChange={(e) => set({ email: e.target.value })} autoComplete="off" />
        </div>
        <div>
          <label htmlFor={`${id}-phone`}>Phone</label>
          <input id={`${id}-phone`} type="tel" value={a.phone} onChange={(e) => set({ phone: e.target.value })} autoComplete="off" />
        </div>
        <div>
          <label htmlFor={`${id}-age`}>Age range</label>
          <select id={`${id}-age`} value={a.ageRange} onChange={(e) => set({ ageRange: e.target.value })}>
            <option value="">—</option>
            {AGE_RANGES.map((r) => (
              <option key={r} value={r}>
                {r === "prefer_not_to_say" ? "Prefer not to say" : r}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor={`${id}-lang`}>Preferred language</label>
          <select id={`${id}-lang`} value={a.preferredLanguage} onChange={(e) => set({ preferredLanguage: e.target.value })}>
            <option value="">—</option>
            {languages.map((l) => (
              <option key={l.code} value={l.code}>
                {l.name}
              </option>
            ))}
          </select>
        </div>
      </div>
      <p className="hint">An email or a phone number is required (either is fine).</p>
      <label className="check">
        <input type="checkbox" checked={a.contactConsent} onChange={(e) => set({ contactConsent: e.target.checked })} /> OK to contact about
        events and new books
      </label>
      <ErrorBox error={error} />
      <div className="actions">
        <button className="primary" disabled={busy}>
          {busy ? "Saving…" : adult ? "Save changes" : "Add adult"}
        </button>
        <button type="button" className="ghost" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
