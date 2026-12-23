import { demoPlayer } from "./demoPlayer.mjs";
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const get = (root: Element, selector: string) => root.querySelector<HTMLElement>(selector)!;
const all = (root: Element, selector: string) => Array.from(root.querySelectorAll<HTMLElement>(selector));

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
const { seek } = demoPlayer({
  panels: [scene], controls: get(workflow, ".player"), duration: times.at(-1)!, reduced,
  render: renderWorkflow,
});
function renderWorkflow(time: number) {
  const index = Math.min(stages.length - 1, times.findLastIndex(start => start <= time));
  const phase = (time - times[index]) / (times[index+1] - times[index]);
  if (index !== current || time === times.at(-1)) {
    current = index;
    stages.forEach((stage,i) => stage.hidden = i !== index);
    buttons.forEach((button,i) => {
      button.setAttribute("aria-pressed", String(i === index));
      button.classList.toggle("complete", i < index || time === times.at(-1));
    });
  }
  if (!index) {
    const copy = reduced.matches ? message : message.slice(0, Math.floor(time / 4000 * message.length));
    if (copy !== request.textContent) request.textContent = copy;
  }
  const action = stages[index].querySelector<HTMLButtonElement>(".advance");
  point(scene, action, index ? phase : (phase - .5) * 2);
}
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
