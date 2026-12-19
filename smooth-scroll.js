// Soft, gliding scroll on every page (uses the free Lenis library, loaded just before this file).
// To make it feel slower, lower the lerp number (e.g. 0.06). To make it snappier, raise it (e.g. 0.12).
(function () {
    // Visitors who turn on "reduce motion" keep normal scrolling, and so does everyone if the library fails to load
    if (typeof Lenis === 'undefined' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    // The browser's own smooth scrolling would fight with this effect
    document.documentElement.style.scrollBehavior = 'auto';

    new Lenis({
        lerp: 0.085,
        autoRaf: true,
        allowNestedScroll: true,       // scrollable boxes inside the page still scroll
        stopInertiaOnNavigate: true,
        // While a pop-up or Discover Mode is open, the page behind it stays still
        prevent: () => document.body.style.overflow === 'hidden'
    });
})();
