// A selected tab can be visible while another window still has focus.
export async function waitForLinkFocus(page = document) {
  const view = page.defaultView;
  while (page.visibilityState !== "visible" || !page.hasFocus()) {
    await new Promise((resolve) => {
      function changed() {
        page.removeEventListener("visibilitychange", changed);
        view.removeEventListener("focus", changed);
        view.removeEventListener("pageshow", changed);
        resolve();
      }
      page.addEventListener("visibilitychange", changed);
      view.addEventListener("focus", changed);
      view.addEventListener("pageshow", changed);
    });
  }
}
