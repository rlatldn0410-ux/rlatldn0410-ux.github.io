(() => {
  const film = document.querySelector(".branch-film video");
  const button = document.querySelector(".film-toggle");
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const update = () => { button.textContent = film.paused ? "영상 재생" : "일시정지"; };
  film.addEventListener("playing", update);
  film.addEventListener("pause", update);
  film.addEventListener("ended", update);
  film.addEventListener("error", () => { button.hidden = true; });
  button.hidden = false;
  button.addEventListener("click", () => {
    if (!film.paused) film.pause();
    else film.play().catch(update);
  });
  motion.addEventListener("change", () => { if (motion.matches) film.pause(); });
  if (!motion.matches && !navigator.connection?.saveData) film.play().catch(update);
})();
