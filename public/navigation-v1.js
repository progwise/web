(() => {
  const bar = document.querySelector(".site-header");
  const menu = bar.querySelector("details");
  const trigger = menu.querySelector("summary");
  function close() {
    menu.open = false;
  }
  function shadow() {
    bar.classList.toggle("scrolled", window.scrollY > 2);
  }
  document.addEventListener("click", (event) => {
    if (!trigger.contains(event.target)) close();
  });
  document.addEventListener("focusin", (event) => {
    if (!menu.contains(event.target)) close();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && menu.open) {
      close();
      trigger.focus();
    }
  });
  window.addEventListener("scroll", shadow, { passive: true });
  window.addEventListener("pageshow", () => {
    close();
    shadow();
  });
  shadow();
})();
