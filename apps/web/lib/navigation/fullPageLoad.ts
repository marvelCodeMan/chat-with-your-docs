// A real page load drops every bit of React state, so nothing from one session survives into the next (W7).
export function fullPageLoad(url: string): void {
  window.location.assign(url);
}
