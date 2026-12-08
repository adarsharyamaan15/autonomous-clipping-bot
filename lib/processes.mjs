export const activeProcesses = new Set();
export function stopProcesses() {
  for (const child of activeProcesses) child.kill("SIGKILL");
}
