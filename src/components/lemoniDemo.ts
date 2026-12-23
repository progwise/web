import { demoPlayer } from "./demoPlayer.mjs";
import { editorMinutes, promptMinutes, approvalMinutes, aiMinutes } from "./lemoniTime";

const root = document.querySelector<HTMLElement>("#lemoni")!;
const editor = root.querySelector<HTMLElement>("#editor")!;
const next = editor.querySelector<HTMLButtonElement>("#next-edit")!;
const back = editor.querySelector<HTMLButtonElement>(".back")!;
const steps = editor.querySelectorAll<HTMLElement>(".controls p");
const labels: string[] = JSON.parse(next.dataset.labels!);
const targets = Array.from(editor.querySelectorAll<HTMLButtonElement>("[data-at]"));
const pointer = editor.querySelector<HTMLElement>(".pointer")!;
const chat = root.querySelector<HTMLElement>(".chat")!;
const chatPointer = pointer.cloneNode(true) as HTMLElement;
chat.prepend(chatPointer);
const send = chat.querySelector<HTMLButtonElement>("#send-example")!;
const reply = chat.querySelector<HTMLElement>("#reply")!;
const dates = reply.querySelectorAll<HTMLInputElement>("input");
const prompt = chat.querySelector<HTMLElement>(".prompt")!;
const typed = chat.querySelector<HTMLElement>(".typed")!;
const message = prompt.textContent!;
const controls = root.querySelector<HTMLElement>(".playback")!;
const reduced = matchMedia("(prefers-reduced-motion: reduce)");

const editorTime = root.querySelector<HTMLElement>("#editor-time")!;
const aiTime = root.querySelector<HTMLElement>("#ai-time")!;
const statuses = reply.querySelectorAll<HTMLElement>(".status p");
const approve = reply.querySelector<HTMLButtonElement>("#approve")!;
const deploy = reply.querySelector<HTMLButtonElement>("#deploy")!;
const lists = root.querySelectorAll<HTMLElement>(".checklists > div");
for (const list of lists) {
  const expand = list.querySelector<HTMLButtonElement>(".expand")!;
  expand.onclick = () => {
    const open = expand.getAttribute("aria-expanded") !== "true";
    expand.setAttribute("aria-expanded", String(open));
    expand.textContent = open ? expand.dataset.less! : expand.dataset.all!;
  };
}
function updateList(list: HTMLElement, count: number) {
  const items = list.querySelectorAll("li");
  list.querySelector("h3 span")!.textContent = count + " / " + items.length;
  const first = Math.max(0, Math.min(count - 1, items.length - 2));
  items.forEach((item, i) => {
    item.toggleAttribute("data-visible", i === first || i === first + 1);
    item.querySelector("input")!.checked = i < count;
    if (i === count) item.setAttribute("aria-current", "step");
    else item.removeAttribute("aria-current");
  });
}

const msPerMinute = 1000;
const sendMs = promptMinutes * msPerMinute;
const typingMs = 4000;
const readingMs = 4000;
const introMs = typingMs + readingMs;
const approvalMs = (promptMinutes + approvalMinutes) * msPerMinute;
const deployMs = aiMinutes * msPerMinute;
const reviewWaitMs = 1600;
const reviewEnd = introMs + reviewWaitMs;
const approvalEnd = reviewEnd + 5000;
const publishEnd = approvalEnd + 4000;
let reviewTimer = 0;
const stepTimes = editorMinutes.map(minutes => minutes * msPerMinute);

function displayTime(clock: HTMLElement, seconds: number) {
  const text = String(Math.floor(seconds / 60)).padStart(2, "0") + ":" + String(seconds % 60).padStart(2, "0");
  if (clock.textContent !== text) clock.textContent = text;
}

function displayEditorTime(minutes: number) {
  const seconds = Math.floor(minutes * 60);
  displayTime(editorTime, seconds);
}

function showStep(index: number) {
  updateList(lists[0], index);
  displayEditorTime(editorMinutes[index]);
  targets.forEach(target => target.disabled = Number(target.dataset.at) !== index);
  editor.dataset.step = String(index);
  steps.forEach((p, i) => p.hidden = i !== index);
  next.textContent = labels[index];
  back.disabled = index === 0;
}

let stage = -1;
function showStage(index: number) {
  if (stage === index) return;
  stage = index;
  updateList(lists[1], index);
  send.hidden = index !== 0;
  send.setAttribute("aria-expanded", String(index > 0));
  reply.hidden = index === 0;
  statuses.forEach((p, i) => p.hidden = i + 1 !== index);
  approve.hidden = index !== 2;
  deploy.hidden = index !== 3;
}

// Measure actual controls so the tip hits the button even at narrow widths.
let origin = { x: 0, y: 0 };
let target = next;
let current = -1;
const duration = stepTimes.at(-1)!;

function animateEditor(time: number) {
  const index = stepTimes.findLastIndex(start => start <= time);
  if (index !== current) {
    const box = editor.getBoundingClientRect();
    const tip = pointer.getBoundingClientRect();
    origin = current < 0 ? { x: box.width * .72, y: 135 }
      : { x: tip.left - box.left, y: tip.top - box.top };
    current = index;
    showStep(index);
    pointer.hidden = time >= duration;
    target = targets.find(el => !el.disabled && el.offsetWidth) ?? next;
  }
  if (pointer.hidden) return;
  displayEditorTime(time / msPerMinute);
  const phase = (time - stepTimes[index]) / (stepTimes[index + 1] - stepTimes[index]);
  movePointer(pointer, editor, target, origin, phase);
}

function movePointer(cursor: HTMLElement, panel: HTMLElement, target: HTMLElement,
  origin: { x: number; y: number }, phase: number) {
  const box = panel.getBoundingClientRect();
  const dest = target.getBoundingClientRect();
  const t = Math.min(1, Math.max(0, (phase - .17) / .49));
  const ease = t * t * (3 - 2 * t);
  const x = origin.x + (dest.left - box.left + dest.width * .62 - origin.x) * ease;
  const y = origin.y + (dest.top - box.top + dest.height * .45 - origin.y) * ease;
  const point = { x, y: y - Math.sin(Math.PI * t) * 18 };
  cursor.style.transform = "translate(" + point.x + "px," + point.y + "px)";
  cursor.classList.toggle("press", phase >= .8 && phase < .93);
  cursor.style.setProperty("--ring", String(Math.max(0, (phase - .8) / .2)));
  return point;
}

let approvalPoint = { x: 0, y: 0 };
function animateChatPointer(time: number, wallTime: number) {
  const sending = stage === 0 && wallTime >= typingMs;
  chatPointer.hidden = !sending && stage !== 2 && stage !== 3;
  const phase = sending ? (wallTime - typingMs) / readingMs
    : stage === 2 ? (time - sendMs) / (approvalMs - sendMs)
    : (time - approvalMs) / (deployMs - approvalMs);
  const pressed = phase >= .8 && phase < .93;
  send.classList.toggle("press", sending && pressed);
  approve.classList.toggle("press", stage === 2 && pressed);
  deploy.classList.toggle("press", stage === 3 && pressed);
  if (chatPointer.hidden) return;

  const box = chat.getBoundingClientRect();
  if (sending) {
    movePointer(chatPointer, chat, send, { x: box.width * .32, y: send.getBoundingClientRect().top - box.top + 10 }, phase);
    return;
  }
  const origin = { x: box.width * .68, y: box.height * .44 };
  // Move away from the first click before approaching the publish button.
  if (stage === 3) {
    const retreat = Math.min(1, phase / .25);
    origin.x = approvalPoint.x + (origin.x - approvalPoint.x) * retreat;
    origin.y = approvalPoint.y + (origin.y - approvalPoint.y) * retreat;
    movePointer(chatPointer, chat, deploy, origin, phase);
  } else {
    approvalPoint = movePointer(chatPointer, chat, approve, origin, phase);
  }
}

function animateChat(time: number, wallTime: number) {
  const reviewing = wallTime < reviewEnd;
  const minutes = Math.min(aiMinutes, time / msPerMinute);
  displayTime(aiTime, Math.floor(minutes * 60));
  showStage(time < sendMs ? 0 : reviewing ? 1 : time < approvalMs ? 2 : time < deployMs ? 3 : 4);
  animateChatPointer(time, wallTime);
  const length = Math.floor(message.length * wallTime / typingMs);
  if (length < message.length && typed.textContent!.length !== length)
    typed.textContent = message.slice(0, length);
  typed.hidden = length >= message.length;
  // Preview the automatic expiry when Elementor requires each follow-up edit.
  if (!reply.hidden) dates[time < stepTimes[9] ? 0 : time < stepTimes[10] ? 1 : 2].checked = true;
}

// Keep both panels in sync while either panel is at least half visible.
const playbackMs = publishEnd + (duration - deployMs);

// Both clocks follow the same pace, including the pause for automatic review.
function workTime(ms: number) {
  if (ms < introMs) return sendMs * ms / introMs;
  if (ms < reviewEnd) return sendMs;
  if (ms < approvalEnd) return sendMs + (approvalMs - sendMs) * (ms - reviewEnd) / (approvalEnd - reviewEnd);
  if (ms < publishEnd) return approvalMs + (deployMs - approvalMs) * (ms - approvalEnd) / (publishEnd - approvalEnd);
  return deployMs + (ms - publishEnd);
}
showStep(0);
showStage(0);
const player = demoPlayer({
  panels: [editor, chat], controls, duration: playbackMs, reduced, manual,
  reset() {
    current = -1;
    clearTimeout(reviewTimer);
    reviewTimer = 0;
  },
  render(ms: number) {
    const time = workTime(ms);
    animateEditor(time);
    animateChat(time, ms);
    chat.toggleAttribute("data-finished", ms === playbackMs);
  },
});

// Manual interaction takes precedence. Automatic playback never focuses or scrolls.
function manual() {
  player.stop();
  chat.removeAttribute("data-finished");
  pointer.hidden = chatPointer.hidden = typed.hidden = true;
  for (const button of [send, approve, deploy]) button.classList.remove("press");
  if (stage === 1 && !reviewTimer) startManualReview();
}
for (const panel of [editor, chat.querySelector(".messages")!]) {
  panel.addEventListener("click", manual, true);
  panel.addEventListener("focusin", manual);
}
next.onclick = () => showStep((Number(editor.dataset.step) + 1) % steps.length);
back.onclick = () => showStep(Number(editor.dataset.step) - 1);
targets.forEach(target => target.onclick = () => {
  next.click();
  next.focus({preventScroll:true});
});
function startManualReview() {
  reviewTimer = window.setTimeout(() => {
    reviewTimer = 0;
    showStage(2);
  }, reviewWaitMs);
}
send.onclick = () => {
  displayTime(aiTime, promptMinutes * 60);
  dates[0].checked = true;
  showStage(1);
  startManualReview();
  reply.scrollIntoView({block:"nearest"});
};
approve.onclick = () => {
  displayTime(aiTime, (promptMinutes + approvalMinutes) * 60);
  showStage(3);
  deploy.focus({preventScroll:true});
};
deploy.onclick = () => {
  displayTime(aiTime, aiMinutes * 60);
  showStage(4);
};
reply.querySelector<HTMLButtonElement>(".reset")!.onclick = () => {
  clearTimeout(reviewTimer);
  reviewTimer = 0;
  displayTime(aiTime, 0);
  showStage(0);
  send.focus();
};
chat.querySelector<HTMLButtonElement>(".again")!.onclick = player.restart;
root.querySelectorAll<HTMLElement>(".clock").forEach(clock => clock.hidden = false);

export {};
