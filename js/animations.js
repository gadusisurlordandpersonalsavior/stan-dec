// Top scroll progress bar
const progressBar = document.getElementById('scroll-progress');
window.addEventListener('scroll', () => {
  const scrollTop = window.scrollY;
  const docHeight = document.documentElement.scrollHeight - window.innerHeight;
  const scrolled = docHeight > 0 ? (scrollTop / docHeight) * 100 : 0;
  if (progressBar) progressBar.style.width = `${scrolled}%`;
});

// Scroll reveal observer
const observer = new IntersectionObserver(
  (entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add('active');
        observer.unobserve(entry.target); // Animate once when scrolled into view
      }
    });
  },
  { threshold: 0.15 }
);

export function observeReveals(root = document) {
  root.querySelectorAll('.reveal').forEach((el) => observer.observe(el));
}

observeReveals();