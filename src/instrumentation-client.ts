// Fires for every App Router navigation (Link, router.push/replace, back/forward); NavProgress listens.
export function onRouterTransitionStart(url: string) {
  if (!holder.isConnected) document.documentElement.prepend(holder);
  const to = new URL(url, location.href);
  // Same page or hash-only: the route never changes, so the bar would never finish.
  if (to.pathname === location.pathname && to.search === location.search) return;
  // Next calls this inside its navigation transition; a state update made there would wait for the new page
  // to render, so the bar would never show. Dispatching after the transition scope makes it urgent.
  queueMicrotask(() => window.dispatchEvent(new Event("nav-start")));
}

// Next mounts each page's <title> in a fresh Suspense boundary, and React swaps it before Next pushes the new URL.
// Chrome then shows the URL, or the old title, in the tab for a moment. So the tab reads a spare <title> placed before
// <head> (the first <title> in the document wins) that copies the real one from a MutationObserver, which runs after
// the URL has changed and never sees the gap. `itemprop` stops React from adopting it as its own title element.
// It is only added at the first navigation: before hydration, React would skip the server <title> and leave a stray copy.
const holder = document.createElement("title");
holder.setAttribute("itemprop", "name");
const sync = () => {
  const real = document.head.getElementsByTagName("title")[0];
  if (real && holder.textContent !== real.textContent) holder.textContent = real.textContent;
};

sync();
new MutationObserver(sync).observe(document.head, { childList: true, subtree: true, characterData: true });
