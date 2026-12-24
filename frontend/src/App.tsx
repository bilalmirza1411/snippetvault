import { useEffect, useRef, useState } from "react";
import type { CSSProperties, FormEvent, KeyboardEvent } from "react";
import AuthForm from "./AuthForm";
import HoldButton from "./components/HoldButton";
import ProgressButton from "./components/ProgressButton";
import type { Status } from "./components/ProgressButton";
import Segmented from "./components/Segmented";
import SkeletonCard from "./components/SkeletonCard";
import Toggle from "./components/Toggle";
import "./App.css";

// Where your Flask API lives (set VITE_API_URL when deployed)
const API = import.meta.env.VITE_API_URL ?? "http://localhost:3001";

// The shape of one snippet coming back from the API
type Snippet = {
  id: number;
  user_id: number;
  username: string; // the owner's username
  title: string;
  content: string;
  source: string | null;
  is_public: boolean;
  created_at: string;
  score?: number; // only present on fuzzy search results
};

type Mode = "exact" | "fuzzy";
type Tab = "mine" | "public";

const TAB_OPTIONS: { value: Tab; label: string }[] = [
  { value: "mine", label: "My snippets" },
  { value: "public", label: "Public" },
];

const MODE_OPTIONS: { value: Mode; label: string }[] = [
  { value: "fuzzy", label: "Fuzzy" },
  { value: "exact", label: "Exact" },
];

export default function App() {
  // ---- login state: start from whatever the browser remembered ----
  const [token, setToken] = useState<string | null>(() =>
    localStorage.getItem("token"),
  );
  const [username, setUsername] = useState<string | null>(() =>
    localStorage.getItem("username"),
  );

  // ---- snippet state ----
  const [tab, setTab] = useState<Tab>("mine"); // which tab is showing
  const [snippets, setSnippets] = useState<Snippet[]>([]);
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<Mode>("fuzzy");
  const [ms, setMs] = useState<number | null>(null); // how long the last fetch took
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false); // true while a request is in flight
  const [searchOpen, setSearchOpen] = useState(false); // is the search bar expanded?

  // form fields (used for both adding and editing)
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [source, setSource] = useState("");
  const [isPublic, setIsPublic] = useState(false);
  const [saveStatus, setSaveStatus] = useState<Status>("idle");

  // null = the form is adding a new snippet; a number = editing that snippet's id
  const [editingId, setEditingId] = useState<number | null>(null);

  // lets us scroll the page down to the form when Edit is clicked
  const formRef = useRef<HTMLFormElement>(null);

  // counts requests so a slow, old reply can't overwrite a newer one
  const loadId = useRef(0);

  // ---- login / logout ----
  function handleAuth(newToken: string, newUsername: string) {
    localStorage.setItem("token", newToken);
    localStorage.setItem("username", newUsername);
    setToken(newToken);
    setUsername(newUsername);
  }

  function logout() {
    localStorage.removeItem("token");
    localStorage.removeItem("username");
    setToken(null);
    setUsername(null);
    setTab("mine");
    setSnippets([]);
    setQuery("");
    setMs(null);
    resetForm();
  }

  // One place that talks to the API: adds the token header, and logs out if the token is rejected
  async function request(path: string, options: RequestInit = {}) {
    const res = await fetch(`${API}${path}`, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    });
    if (res.status === 401) {
      logout(); // expired or invalid token: back to the login screen
      throw new Error("Please log in again");
    }
    if (!res.ok) throw new Error("Server returned " + res.status);
    return res;
  }

  // Get snippets for a tab: everything in that tab if the search box is empty, otherwise search it.
  async function load(q: string, m: Mode, t: Tab) {
    const id = ++loadId.current; // this request is now the newest one
    setLoading(true);
    setError("");
    try {
      const start = performance.now();
      const path = q.trim()
        ? `/snippets/search?q=${encodeURIComponent(q)}&mode=${m}&scope=${t}`
        : t === "mine"
          ? "/snippets"
          : "/snippets/public";
      const res = await request(path);
      const data: Snippet[] = await res.json();
      if (id !== loadId.current) return; // a newer request started: ignore this stale reply
      setMs(Math.round(performance.now() - start));
      setSnippets(data);
    } catch {
      if (id === loadId.current) {
        setError("Couldn't load snippets. Is the API running?");
      }
    } finally {
      if (id === loadId.current) setLoading(false);
    }
  }

  // Load snippets whenever there's a token (on page load, and right after logging in)
  useEffect(() => {
    if (token) load("", "fuzzy", tab);
  }, [token]);

  function switchTab(t: Tab) {
    setTab(t);
    setQuery("");
    setMs(null);
    setSnippets([]); // empty list + loading = skeleton cards
    load("", mode, t);
  }

  function handleSearch(e: FormEvent) {
    e.preventDefault(); // stop the browser reloading the page
    load(query, mode, tab);
  }

  // Empty the form and go back to "add" mode
  function resetForm() {
    setTitle("");
    setContent("");
    setSource("");
    setIsPublic(false);
    setEditingId(null);
  }

  // One submit handler for the form: POST when adding, PUT when editing
  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const isEditing = editingId !== null;
    setSaveStatus("loading");
    try {
      await request(isEditing ? `/snippets/${editingId}` : "/snippets", {
        method: isEditing ? "PUT" : "POST",
        body: JSON.stringify({
          title,
          content,
          source: source || null,
          is_public: isPublic,
        }),
      });
      resetForm();
      load(query, mode, tab); // refresh the list
      setSaveStatus("done"); // button turns green and says "Saved ✓"
      setTimeout(() => setSaveStatus("idle"), 1200);
    } catch {
      setError("Couldn't save the snippet.");
      setSaveStatus("idle");
    }
  }

  // Edit clicked: copy the snippet into the form and scroll to it
  function startEdit(s: Snippet) {
    setEditingId(s.id);
    setTitle(s.title);
    setContent(s.content);
    setSource(s.source ?? ""); // null becomes an empty box
    setIsPublic(s.is_public);
    formRef.current?.scrollIntoView({ behavior: "smooth" });
  }

  async function handleDelete(id: number) {
    try {
      await request(`/snippets/${id}`, { method: "DELETE" });
      setSnippets((current) => current.filter((s) => s.id !== id)); // remove it from the screen
      if (editingId === id) resetForm(); // don't keep editing something that's gone
    } catch {
      setError("Couldn't delete the snippet.");
    }
  }

  // Pressing Tab in the content box inserts spaces instead of jumping to the next field
  function handleTab(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key !== "Tab") return;
    e.preventDefault();
    const el = e.currentTarget;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    setContent(content.slice(0, start) + "    " + content.slice(end));
    // after React redraws, put the cursor just after the inserted spaces
    requestAnimationFrame(() => {
      el.selectionStart = el.selectionEnd = start + 4;
    });
  }

  // ---- not logged in: show only the login screen ----
  if (!token) {
    return (
      <main className="app">
        <h1>Snippet Vault</h1>
        <AuthForm api={API} onAuth={handleAuth} />
      </main>
    );
  }

  // ---- logged in: the full app ----
  return (
    <main className="app">
      <div className="topbar">
        <h1>Snippet Vault</h1>
        <div className="actions">
          <span className="muted">Hi, {username}</span>
          <button className="btn" onClick={logout}>
            Log out
          </button>
        </div>
      </div>

      <div className="tabs">
        <Segmented options={TAB_OPTIONS} value={tab} onChange={switchTab} />
      </div>

      <form
        onSubmit={handleSearch}
        className={searchOpen || query ? "searchbar open" : "searchbar"}
        onFocus={() => setSearchOpen(true)}
        onBlur={(e) => {
          // only collapse when focus leaves the whole search bar
          if (!e.currentTarget.contains(e.relatedTarget as Node | null))
            setSearchOpen(false);
        }}
      >
        <svg
          className="search-icon"
          viewBox="0 0 24 24"
          width="18"
          height="18"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={
            tab === "mine"
              ? "Search my snippets..."
              : "Search public snippets..."
          }
        />
        <div className="search-extras">
          <Segmented options={MODE_OPTIONS} value={mode} onChange={setMode} />
          <button type="submit" className="btn primary">
            Search
          </button>
        </div>
      </form>

      {error && <p className="error">{error}</p>}
      {ms !== null && (
        <p className="meta">
          {snippets.length} result(s) in {ms} ms
        </p>
      )}
      {!loading && ms !== null && snippets.length === 0 && (
        <p className="meta">
          {tab === "mine"
            ? "No snippets here yet."
            : "No public snippets found."}
        </p>
      )}

      <ul
        className={loading && snippets.length > 0 ? "list refreshing" : "list"}
      >
        {loading && snippets.length === 0
          ? [0, 1, 2].map((i) => <SkeletonCard key={i} />)
          : snippets.map((s, i) => {
              const isMine = s.username === username; // only used to decide which buttons to show
              return (
                <li
                  key={s.id}
                  className="card"
                  style={{ "--i": i } as CSSProperties}
                >
                  <div className="card-head">
                    <h3>
                      {s.title}{" "}
                      {isMine ? (
                        <span className="badge">
                          {s.is_public ? "Public" : "Private"}
                        </span>
                      ) : (
                        <span className="badge">by {s.username}</span>
                      )}
                    </h3>
                    {isMine && (
                      <div className="actions">
                        <button className="btn" onClick={() => startEdit(s)}>
                          Edit
                        </button>
                        <HoldButton
                          onConfirm={() => handleDelete(s.id)}
                          label="Delete"
                        />
                      </div>
                    )}
                  </div>
                  <pre className="code">
                    <code>{s.content}</code>
                  </pre>
                  {s.source && <small>Source: {s.source}</small>}
                  {s.score !== undefined && <small> · typos: {s.score}</small>}
                </li>
              );
            })}
      </ul>

      <h2>{editingId === null ? "Add a snippet" : "Edit snippet"}</h2>
      <form onSubmit={handleSubmit} className="col" ref={formRef}>
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Title"
          required
        />
        <textarea
          className="code"
          value={content}
          onChange={(e) => setContent(e.target.value)}
          onKeyDown={handleTab}
          placeholder="Content (paste code here)"
          required
        />
        <input
          value={source}
          onChange={(e) => setSource(e.target.value)}
          placeholder="Source (optional)"
        />
        <Toggle
          checked={isPublic}
          onChange={setIsPublic}
          label="Make this snippet public"
        />
        <div className="actions">
          <ProgressButton
            status={saveStatus}
            idle={editingId === null ? "Add" : "Save"}
          />
          {editingId !== null && (
            <button type="button" className="btn" onClick={resetForm}>
              Cancel
            </button>
          )}
        </div>
      </form>
    </main>
  );
}
