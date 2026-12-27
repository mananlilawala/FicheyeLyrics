(function () {
  "use strict";

  // Show clean placeholder only when the user hasn't dropped a recording in landing/videos/ yet
  function wireVideoFallback(videoEl, emptyEl, onEmpty) {
    if (!videoEl || !emptyEl) return;
    function showEmpty() {
      videoEl.style.display = "none";
      emptyEl.hidden = false;
      if (onEmpty) onEmpty();
    }
    function showVideo() {
      emptyEl.hidden = true;
      videoEl.style.display = "block";
    }
    videoEl.addEventListener("error", showEmpty);
    videoEl.addEventListener("loadeddata", showVideo);
  }

  const heroVideo = document.getElementById("hero-video");
  const heroEmpty = document.getElementById("hero-video-empty");
  wireVideoFallback(heroVideo, heroEmpty);

  const showcaseVideo = document.getElementById("showcase-video");
  const showcaseEmpty = document.getElementById("showcase-video-empty");
  const emptyTitle = document.getElementById("showcase-empty-title");
  const emptySub = document.getElementById("showcase-empty-sub");

  let activeClipName = "Song Transitions";
  let activeClipSrc = "./videos/hero.mp4";

  wireVideoFallback(showcaseVideo, showcaseEmpty, () => {
    const rel = activeClipSrc.replace("./", "landing/");
    if (emptyTitle) emptyTitle.textContent = `${activeClipName} recording`;
    if (emptySub) {
      emptySub.innerHTML = `Place your clip at <code class="inline-code">${rel}</code> and refresh.`;
    }
  });

  const clipBtns = document.querySelectorAll(".clip-btn[data-src]");
  clipBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const src = btn.getAttribute("data-src");
      const name = btn.getAttribute("data-name") || "Showcase";
      if (!src || !showcaseVideo) return;

      clipBtns.forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");

      activeClipName = name;
      activeClipSrc = src;
      if (showcaseEmpty) showcaseEmpty.hidden = true;
      showcaseVideo.style.display = "block";
      showcaseVideo.src = src;
      showcaseVideo.load();
      void showcaseVideo.play().catch(() => {});
    });
  });

  // FAQ Accordion
  document.querySelectorAll(".faq-q").forEach((btn) => {
    btn.addEventListener("click", () => {
      const item = btn.closest(".faq-item");
      if (!item) return;
      const isOpen = item.classList.contains("open");
      document.querySelectorAll(".faq-item.open").forEach((o) => {
        o.classList.remove("open");
        o.querySelector(".faq-q")?.setAttribute("aria-expanded", "false");
      });
      if (!isOpen) {
        item.classList.add("open");
        btn.setAttribute("aria-expanded", "true");
      }
    });
  });

  // Scroll Reveal
  const reveals = document.querySelectorAll(".reveal");
  const io = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add("in");
        io.unobserve(entry.target);
      }
    },
    { threshold: 0.1 }
  );
  reveals.forEach((el) => io.observe(el));
})();
