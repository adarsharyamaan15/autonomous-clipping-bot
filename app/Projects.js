"use client";
import { useEffect, useRef, useState } from "react";

export default function Projects({ tab, onChange }) {
  const dialog = useRef(null);
  const [state, setState] = useState({ projects: [], activeId: "default" });
  const [name, setName] = useState("");
  const [clear, setClear] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const active = state.projects.find(
    (project) => project.id === state.activeId,
  );
  useEffect(() => {
    fetch("/api/projects")
      .then((response) => {
        if (!response.ok) throw new Error("Could not load projects");
        return response.json();
      })
      .then((projects) => {
        setState(projects);
        onChange(projects.activeId);
      })
      .catch((error) => setError(error.message));
  }, []);
  async function action(body) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/projects", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Studio-Client": "local",
        },
        body: JSON.stringify(body),
      });
      const result = await response.json();
      if (!response.ok)
        throw new Error(result.error || "Could not update projects");
      sessionStorage.setItem("studio-project-tab", tab);
      window.location.reload();
    } catch (error) {
      setError(error.message);
      setBusy(false);
    }
  }
  function beginClear(scope) {
    setClear(scope);
    setConfirmation("");
    setError("");
  }
  return (
    <>
      <button
        className="project-trigger"
        aria-haspopup="dialog"
        onClick={() => dialog.current.showModal()}
      >
        <span>{active?.name || "Projects"}</span>
        <span aria-hidden="true">⌄</span>
      </button>
      <dialog
        className="project-dialog"
        ref={dialog}
        aria-labelledby="project-title"
        onClose={() => {
          setClear("");
          setConfirmation("");
        }}
      >
        <div className="project-title">
          <h2 id="project-title">Projects</h2>
          <button
            aria-label="Close projects"
            disabled={busy}
            onClick={() => dialog.current.close()}
          >
            ×
          </button>
        </div>
        {clear ? (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              action(
                clear === "all"
                  ? { action: "clear-all", confirmation }
                  : { action: "clear", id: state.activeId, confirmation },
              );
            }}
          >
            <h3>
              {clear === "all"
                ? "Clear all projects"
                : `Clear ${active?.name || "this project"}`}
            </h3>
            <p>
              This permanently removes{" "}
              {clear === "all" ? "all projects and their" : "this project's"}{" "}
              imported media, research, scripts, jobs, exports, and memory.
              Saved connections stay available.
            </p>
            <label>
              Type {clear === "all" ? "CLEAR ALL" : "CLEAR"} to confirm
              <input
                value={confirmation}
                autoComplete="off"
                onChange={(event) => setConfirmation(event.target.value)}
              />
            </label>
            <div className="project-actions">
              <button
                type="button"
                disabled={busy}
                onClick={() => beginClear("")}
              >
                Back
              </button>
              <button
                className="project-danger"
                disabled={
                  busy ||
                  confirmation !== (clear === "all" ? "CLEAR ALL" : "CLEAR")
                }
              >
                Clear permanently
              </button>
            </div>
          </form>
        ) : (
          <>
            <ul className="project-list">
              {state.projects.map((project) => (
                <li key={project.id}>
                  <button
                    disabled={busy || project.id === state.activeId}
                    onClick={() => action({ action: "switch", id: project.id })}
                  >
                    <span>{project.name}</span>
                    <small>
                      {project.id === state.activeId ? "Active" : "Switch"}
                    </small>
                  </button>
                </li>
              ))}
            </ul>
            <form
              className="project-new"
              onSubmit={(event) => {
                event.preventDefault();
                action({ action: "create", name });
              }}
            >
              <label htmlFor="new-project-name">New project</label>
              <input
                id="new-project-name"
                value={name}
                required
                maxLength={60}
                onChange={(event) => setName(event.target.value)}
                placeholder="Project name"
              />
              <button disabled={busy || !name.trim()}>Create project</button>
            </form>
            <div className="project-actions">
              <button
                type="button"
                disabled={busy || !active}
                onClick={() => beginClear("current")}
              >
                Clear this project
              </button>
              <button
                className="project-danger"
                type="button"
                disabled={busy || !active}
                onClick={() => beginClear("all")}
              >
                Clear all projects
              </button>
            </div>
          </>
        )}
        {error && (
          <p role="alert" className="form-error">
            {error}
          </p>
        )}
      </dialog>
    </>
  );
}
