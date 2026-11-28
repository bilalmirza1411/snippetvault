import { useEffect, useRef, useState } from "react";
import type { FormEvent, KeyboardEvent } from "react";
import AuthForm from "./AuthForm";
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

export default function App() {
  // ---- login state: start from whatever the browser remembered ----
  const [token, setToken] = useState<string | null>(() => localStorage.getItem("token"));
  const [username, setUsername] = useState<string | null>(() => localStorage.getItem("username"));

  // ---- snippet state ----
  const [tab, setTab] = useState<Tab>("mine"); // which tab is showing
  const [snippets, setSnippets] = useState<Snippet[]>([]);
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<Mode>("fuzzy");
  const [ms, setMs] = useState<number | null>(null); // how long the last fetch took
  const [error, setError] = useState("");

  // form fields (used for both adding and editing)
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [source, setSource] = useState("");
  const [isPublic, setIsPublic] = useState(false);

  // null = the form is adding a new snippet; a number = editing that snippet's id
  const [editingId, setEditingId] = useState<number | null>(null);

  // lets us scroll the page down to the form when Edit is clicked
  const formRef = useRef<HTMLFormElement>(null);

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
  // The tab is passed in (instead of read from state) so switching tabs loads the right one immediately.
  async function load(q: string, m: Mode, t: Tab) {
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
      setMs(Math.round(performance.now() - start));
      setSnippets(data);
    } catch {
      setError("Couldn't load snippets. Is Flask running on port 3001?");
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
    setSnippets([]);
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
    try {
      await request(isEditing ? `/snippets/${editingId}` : "/snippets", {
        method: isEditing ? "PUT" : "POST",
        body: JSON.stringify({ title, content, source: source || null, is_public: isPublic }),
      });
      resetForm();
      load(query, mode, tab); // refresh the list
    } catch {
      setError("Couldn't save the snippet.");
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
      setSnippets(snippets.filter((s) => s.id !== id)); // remove it from the screen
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
          <span>Hi, {username}</span>
          <button onClick={logout}>Log out</button>
        </div>
      </div>

      <div className="tabs">
        <button
          className={tab === "mine" ? "tab active" : "tab"}
          onClick={() => switchTab("mine")}
        >
          My snippets
        </button>
        <button
          className={tab === "public" ? "tab active" : "tab"}
          onClick={() => switchTab("public")}
        >
          Public
        </button>
      </div>

      <form onSubmit={handleSearch} className="row">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={tab === "mine" ? "Search my snippets..." : "Search public snippets..."}
        />
        <select value={mode} onChange={(e) => setMode(e.target.value as Mode)}>
          <option value="fuzzy">Fuzzy</option>
          <option value="exact">Exact</option>
        </select>
        <button type="submit">Search</button>
      </form>

      {error && <p className="error">{error}</p>}
      {ms !== null && (
        <p className="meta">
          {snippets.length} result(s) in {ms} ms
        </p>
      )}
      {ms !== null && snippets.length === 0 && (
        <p className="meta">
          {tab === "mine" ? "No snippets here yet." : "No public snippets found."}
        </p>
      )}

      <ul className="list">
        {snippets.map((s) => {
          const isMine = s.username === username; // only used to decide which buttons to show
          return (
            <li key={s.id} className="card">
              <div className="card-head">
                <h3>
                  {s.title}{" "}
                  {isMine ? (
                    <span className="badge">{s.is_public ? "Public" : "Private"}</span>
                  ) : (
                    <span className="badge">by {s.username}</span>
                  )}
                </h3>
                {isMine && (
                  <div className="actions">
                    <button onClick={() => startEdit(s)}>Edit</button>
                    <button onClick={() => handleDelete(s.id)}>Delete</button>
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
        <label className="check">
          <input
            type="checkbox"
            checked={isPublic}
            onChange={(e) => setIsPublic(e.target.checked)}
          />
          Make this snippet public
        </label>
        <div className="actions">
          <button type="submit">{editingId === null ? "Add" : "Save"}</button>
          {editingId !== null && (
            <button type="button" onClick={resetForm}>
              Cancel
            </button>
          )}
        </div>
      </form>
    </main>
  );
}