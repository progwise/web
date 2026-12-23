// One timeline per demo. Stacked comparison panels share the same clock.
export function demoPlayer({ panels, controls, duration, render, reduced, reset, manual }) {
  const toggle = controls.querySelector("[data-play]");
  const replay = controls.querySelector(".replay");
  const progress = controls.querySelector("progress");
  const visible = new Set();
  let elapsed = 0, playing = !reduced.matches, frame = 0, last = null;
  const interval = 1000 / 30;

  function paint() {
    render(elapsed);
    progress.value = elapsed / duration;
  }
  function schedule() {
    cancelAnimationFrame(frame);
    last = null;
    const finished = elapsed >= duration;
    toggle.disabled = finished;
    const state = finished ? "done" : playing ? "pause" : elapsed ? "resume" : "play";
    toggle.textContent = toggle.dataset[state];
    if (playing && !finished && visible.size && !document.hidden)
      frame = requestAnimationFrame(tick);
  }
  function tick(now) {
    if (last === null) last = now;
    if (now - last >= interval - 0.1) {
      elapsed = Math.min(duration, elapsed + Math.min(now - last, 100));
      last = now;
      paint();
      if (elapsed === duration) {
        playing = false;
        schedule();
        return;
      }
    }
    frame = requestAnimationFrame(tick);
  }
  function seek(time, autoplay = false) {
    elapsed = time;
    playing = autoplay && time < duration;
    paint();
    schedule();
  }
  function restart() {
    reset?.();
    seek(0, true);
  }
  function stop() {
    playing = false;
    elapsed = progress.value = 0;
    schedule();
  }
  toggle.onclick = () => {
    if (!playing && !elapsed) return restart();
    playing = !playing;
    schedule();
  };
  replay.onclick = restart;
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (entry.intersectionRatio >= 0.5) visible.add(entry.target);
      else visible.delete(entry.target);
    }
    schedule();
  }, { threshold: 0.5 });
  for (const panel of panels) observer.observe(panel);
  document.addEventListener("visibilitychange", schedule);
  reduced.addEventListener("change", () => {
    if (reduced.matches && elapsed < duration) {
      if (manual) manual();
      else seek(0);
    }
  });
  controls.hidden = false;
  if (playing || !manual) paint();
  schedule();
  return { seek, stop, restart };
}
