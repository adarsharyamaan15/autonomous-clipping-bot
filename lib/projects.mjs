import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const defaultProject = { id: "default", name: "Default project" };
export const emptyProject = () => ({
  videos: [],
  clips: [],
  jobs: [],
  batches: [],
});

export function openProjects(root) {
  const registry = path.join(root, "projects.json");
  let state = fs.existsSync(registry)
    ? JSON.parse(fs.readFileSync(registry, "utf8"))
    : { activeId: "default", projects: [defaultProject] };
  function persist(next) {
    fs.writeFileSync(registry + ".tmp", JSON.stringify(next));
    fs.renameSync(registry + ".tmp", registry);
    state = next;
  }
  function directory(id) {
    if (id === "default") return root;
    if (!UUID.test(id)) throw new Error("Project not found");
    return path.join(root, "projects", id);
  }
  function activate(id) {
    if (!state.projects.some((project) => project.id === id))
      throw new Error("Project not found");
    persist({ ...state, activeId: id });
  }
  function create(name) {
    if (
      state.projects.some(
        (project) => project.name.toLowerCase() === name.toLowerCase(),
      )
    )
      throw new Error("A project already has that name.");
    const project = { id: randomUUID(), name };
    fs.mkdirSync(directory(project.id), { recursive: true, mode: 0o700 });
    persist({
      ...state,
      activeId: project.id,
      projects: [...state.projects, project],
    });
  }
  function clear(all) {
    const ids = all
      ? state.projects.map((project) => project.id)
      : [state.activeId];
    const staging = path.join(root, ".clear-" + randomUUID());
    fs.mkdirSync(staging, { mode: 0o700 });
    const moved = [];
    function stage(source) {
      if (!fs.existsSync(source)) return;
      const target = path.join(staging, String(moved.length));
      fs.renameSync(source, target);
      moved.push({ source, target });
    }
    try {
      for (const id of ids) {
        if (id !== "default") {
          stage(directory(id));
          continue;
        }
        for (const name of fs.readdirSync(root)) {
          if (
            UUID.test(name) ||
            [
              "studio.json",
              "studio.json.tmp",
              "originals",
              "research",
              "agent-work",
            ].includes(name)
          )
            stage(path.join(root, name));
        }
      }
      if (all) persist({ activeId: "default", projects: [defaultProject] });
    } catch (error) {
      for (const { source, target } of moved.reverse())
        fs.renameSync(target, source);
      fs.rmSync(staging, { recursive: true, force: true });
      throw error;
    }
    fs.rmSync(staging, { recursive: true, force: true });
  }
  return { snapshot: () => state, directory, activate, create, clear };
}
