import { useState } from "react";
import type { FormEvent } from "react";
import ProgressButton from "./components/ProgressButton";
import type { Status } from "./components/ProgressButton";

// Props = the things the parent (App) hands to this component
type Props = {
  api: string; // the API address
  onAuth: (token: string, username: string) => void; // called after a successful login
};

export default function AuthForm({ api, onAuth }: Props) {
  const [isRegister, setIsRegister] = useState(false); // false = login screen, true = register screen
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [status, setStatus] = useState<Status>("idle");

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setStatus("loading");
    try {
      const res = await fetch(`${api}/${isRegister ? "register" : "login"}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Something went wrong"); // show the message Flask sent
        setStatus("idle");
        return;
      }
      onAuth(data.token, data.username); // tell App "we're logged in"
    } catch {
      setError("Couldn't reach the API. Is it running?");
      setStatus("idle");
    }
  }

  return (
    <form onSubmit={handleSubmit} className="col auth">
      <h2>{isRegister ? "Create an account" : "Log in"}</h2>
      <input
        value={username}
        onChange={(e) => setUsername(e.target.value)}
        placeholder="Username"
        autoComplete="username"
        required
      />
      <input
        type="password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        placeholder="Password (8+ characters)"
        autoComplete={isRegister ? "new-password" : "current-password"}
        required
      />
      {error && <p className="error">{error}</p>}
      <ProgressButton
        status={status}
        idle={isRegister ? "Register" : "Log in"}
        loading={isRegister ? "Creating account…" : "Logging in…"}
      />
      <button
        type="button"
        className="link"
        onClick={() => setIsRegister(!isRegister)}
      >
        {isRegister
          ? "Already have an account? Log in"
          : "No account? Register"}
      </button>
    </form>
  );
}
