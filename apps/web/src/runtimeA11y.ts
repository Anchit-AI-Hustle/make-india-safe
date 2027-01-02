/** The vendored agent runtime must not be edited, so its resize handle gets its missing names and values from here. */
export function nameRuntimeParts(mount: string) {
  const root = document.querySelector(mount), split = root?.querySelector<HTMLElement>('[role=separator]'); if (!split) return; const box = split.parentElement!;
  const set = () => { const w = box.clientWidth, x = split.offsetLeft; split.setAttribute('aria-valuenow', String(w ? Math.min(100, Math.max(0, Math.round((x / w) * 100))) : 50)); };
  split.setAttribute('aria-label', 'Resize the panels'); split.setAttribute('aria-valuemin', '0'); split.setAttribute('aria-valuemax', '100'); set(); new ResizeObserver(set).observe(box); for (const e of ['pointerup', 'keyup']) split.addEventListener(e, set);
}
