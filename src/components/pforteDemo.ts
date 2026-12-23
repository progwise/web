const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const get = (root: Element, selector: string) => root.querySelector<HTMLElement>(selector)!;
const all = (root: Element, selector: string) => Array.from(root.querySelectorAll<HTMLElement>(selector));

// The simulation runs locally and never calls a backend.
function player(root: HTMLElement, duration: number, render: (time: number) => void) {
  const toggle = get(root, ".toggle");
  const progress = root.querySelector("progress")!;
  let playing = !reduced.matches, visible = false, elapsed = 0, last = 0, frame = 0;
  function paint() {
    render(elapsed);
    progress.value = elapsed / duration;
  }
  function tick(now: number) {
    if (last) elapsed += Math.min(100, now - last);
    last = now;
    if (elapsed >= duration) elapsed = 0;
    paint();
    frame = requestAnimationFrame(tick);
  }
  function schedule() {
    cancelAnimationFrame(frame);
    last = 0;
    toggle.textContent = playing ? toggle.dataset.pause! : toggle.dataset.play!;
    if (playing && visible && !document.hidden) frame = requestAnimationFrame(tick);
  }
  function seek(time: number, autoplay = false) {
    elapsed = time;
    playing = autoplay;
    paint();
    schedule();
  }
  toggle.onclick = () => { playing = !playing; schedule(); };
  get(root, ".replay").onclick = () => seek(0, true);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    schedule();
  }, {rootMargin: "0px 0px -12% 0px"}).observe(get(root, ".scene"));
  document.addEventListener("visibilitychange", schedule);
  reduced.addEventListener("change", () => { if (reduced.matches) seek(0); });
  get(root, ".player").hidden = false;
  seek(0, playing);
  return seek;
}

function point(panel: HTMLElement, target: HTMLElement | null, phase: number) {
  const cursor = get(panel, ".cursor");
  cursor.hidden = !target || phase < .12;
  if (!target || cursor.hidden) return;
  const box = panel.getBoundingClientRect(), dest = target.getBoundingClientRect();
  const t = Math.min(1, (phase - .12) / .55);
  const ease = t * t * (3 - 2 * t);
  const x = box.width * .74 * (1 - ease) + (dest.left - box.left + dest.width * .6) * ease;
  const y = box.height * .38 * (1 - ease) + (dest.top - box.top + dest.height * .4) * ease;
  cursor.style.transform = "translate(" + x + "px," + y + "px)";
  cursor.classList.toggle("press", phase >= .8 && phase <= .95);
}

const workflow = document.getElementById("workflow")!;
const scene = get(workflow, ".scene");
const stages = all(scene, ".stage");
const buttons = all(workflow, ".steps button");
const request = get(stages[0], "p");
const message = request.textContent!;
const times = [0,8000,13000,17000,22000,27000,31500,36500,41500,45500,51000];
let current = -1;
const seek = player(workflow, times.at(-1)!, time => {
  const index = times.findLastIndex(start => start <= time);
  const phase = (time - times[index]) / (times[index+1] - times[index]);
  if (index !== current) {
    current = index;
    stages.forEach((stage,i) => stage.hidden = i !== index);
    buttons.forEach((button,i) => {
      button.setAttribute("aria-pressed", String(i === index));
      button.classList.toggle("complete", i < index);
    });
  }
  if (!index) {
    const copy = reduced.matches ? message : message.slice(0, Math.floor(time / 4000 * message.length));
    if (copy !== request.textContent) request.textContent = copy;
  }
  const action = stages[index].querySelector<HTMLButtonElement>(".advance");
  point(scene, action, index ? phase : (phase - .5) * 2);
});
buttons.forEach((button,i) => button.onclick = () => {
  seek(i ? times[i] : 4000);
});
stages.forEach((stage,i) => {
  const button = stage.querySelector("button");
  if (button) button.onclick = () => {
    seek(times[i+1], !reduced.matches);
    buttons[i+1].focus({preventScroll:true});
  };
});
export {};
