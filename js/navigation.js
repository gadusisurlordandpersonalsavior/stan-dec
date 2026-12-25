/*
 * Standec standalone navigation controller.
 * Deliberately has no imports: the mobile menu keeps working even if an
 * unrelated Supabase/auth module fails to load.
 */
(() => {
  "use strict";

  const init = () => {
    const navbar = document.querySelector(".navbar");
    if (!navbar) return;

    const toggle = navbar.querySelector(".menu-toggle");
    const links = navbar.querySelectorAll(".nav-links a, .nav-actions a");

    if (!toggle) return;

    const setOpen = (open) => {
      navbar.classList.toggle("open", open);
      toggle.setAttribute("aria-expanded", String(open));
      toggle.setAttribute(
        "aria-label",
        open ? "Close navigation menu" : "Open navigation menu"
      );
      toggle.textContent = open ? "×" : "☰";
    };

    toggle.setAttribute("aria-controls", "standec-navigation");
    toggle.setAttribute("aria-expanded", "false");
    toggle.setAttribute("aria-label", "Open navigation menu");

    const navList = navbar.querySelector(".nav-links");
    if (navList && !navList.id) navList.id = "standec-navigation";

    toggle.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      setOpen(!navbar.classList.contains("open"));
    });

    links.forEach((link) => {
      link.addEventListener("click", () => setOpen(false));
    });

    document.addEventListener("click", (event) => {
      if (!navbar.contains(event.target)) setOpen(false);
    });

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        setOpen(false);
        toggle.focus();
      }
    });

    window.addEventListener("resize", () => {
      if (window.innerWidth > 768) setOpen(false);
    }, { passive: true });

    // Ensure the menu starts closed after browser restores page state.
    setOpen(false);
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();
