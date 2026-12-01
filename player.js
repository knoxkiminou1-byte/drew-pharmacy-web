(function () {
  const AUDIO_SRC = '/public/audio/drew-center-intro-music.m4a';
  const VOLUME = 0.10;
  const FADE_IN_MS = 2500;
  const FADE_CROSS_MS = 400;
  const FADE_OUT_MS = 500;
  const MUSIC_START = 4.0;
  const LOOP_GAP_GUARD = 0.15;
  const NAV_WINDOW_MS = 3000;
  const isIndex = !!document.getElementById('introMusic');

  const player = document.createElement('div');
  player.id = 'floatingPlayer';
  player.className = 'fp';
  player.setAttribute('role', 'region');
  player.setAttribute('aria-label', 'Background music player');
  player.innerHTML = `
    <div class="fp-eq" aria-hidden="true">
      <span class="fp-bar"></span>
      <span class="fp-bar"></span>
      <span class="fp-bar"></span>
      <span class="fp-bar"></span>
    </div>
    <span class="fp-title">Drew Center Anthem</span>
    <button class="fp-btn" id="fpBtn" aria-label="Toggle music">
      <span class="fp-icons">
        <svg class="fp-icon fp-icon-play" width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path d="M4 2.5L13 8L4 13.5V2.5Z" fill="currentColor"/>
        </svg>
        <svg class="fp-icon fp-icon-pause" width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <rect x="3" y="2" width="4" height="12" rx="1.5" fill="currentColor"/>
          <rect x="9" y="2" width="4" height="12" rx="1.5" fill="currentColor"/>
        </svg>
      </span>
    </button>`;
  document.body.appendChild(player);

  const fpBtn = player.querySelector('#fpBtn');

  let audio = isIndex ? document.getElementById('introMusic') : null;

  if (!isIndex) {
    audio = document.createElement('audio');
    audio.src = AUDIO_SRC;
    audio.preload = 'auto';
    audio.volume = 1.0;
    document.body.appendChild(audio);

    // Seamless loop: seek before the native .m4a gap, back to MUSIC_START
    audio.addEventListener('timeupdate', () => {
      if (audio.duration && audio.currentTime > audio.duration - LOOP_GAP_GUARD) {
        audio.currentTime = MUSIC_START;
      }
    });
  }

  // ── Web Audio chain (non-index pages only) ──────────────────────────────────
  let audioCtx = null;
  let gainNode = null;
  let fadeOutTimer = null;

  function setupWebAudio() {
    if (audioCtx || isIndex) return;
    try {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      const source = audioCtx.createMediaElementSource(audio);

      const compressor = audioCtx.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-20, audioCtx.currentTime);
      compressor.knee.setValueAtTime(30, audioCtx.currentTime);
      compressor.ratio.setValueAtTime(4, audioCtx.currentTime);
      compressor.attack.setValueAtTime(0.003, audioCtx.currentTime);
      compressor.release.setValueAtTime(0.25, audioCtx.currentTime);

      gainNode = audioCtx.createGain();
      gainNode.gain.setValueAtTime(0, audioCtx.currentTime);

      source.connect(compressor);
      compressor.connect(gainNode);
      gainNode.connect(audioCtx.destination);
    } catch (_e) {
      audioCtx = null;
      gainNode = null;
    }
  }

  // ── Volume helpers ──────────────────────────────────────────────────────────
  function rampGain(target, durationMs) {
    if (!gainNode || !audioCtx) return false;
    gainNode.gain.cancelScheduledValues(audioCtx.currentTime);
    gainNode.gain.setValueAtTime(gainNode.gain.value, audioCtx.currentTime);
    gainNode.gain.linearRampToValueAtTime(target, audioCtx.currentTime + durationMs / 1000);
    return true;
  }

  function rAFFade(from, to, durationMs, onComplete) {
    audio.volume = from;
    const start = performance.now();
    function step(now) {
      const t = Math.min((now - start) / durationMs, 1);
      const ease = t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t;
      audio.volume = from + (to - from) * ease;
      if (t < 1) requestAnimationFrame(step);
      else { audio.volume = to; onComplete && onComplete(); }
    }
    requestAnimationFrame(step);
  }

  function fadeIn(durationMs) {
    const dur = durationMs !== undefined ? durationMs : FADE_IN_MS;
    setupWebAudio();
    if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
    if (!rampGain(VOLUME, dur)) {
      rAFFade(0, VOLUME, dur);
    }
  }

  function fadeOutAndPause() {
    clearTimeout(fadeOutTimer);
    if (gainNode && audioCtx) {
      rampGain(0, FADE_OUT_MS);
      fadeOutTimer = setTimeout(() => audio.pause(), FADE_OUT_MS);
    } else {
      rAFFade(audio.volume, 0, FADE_OUT_MS, () => audio.pause());
    }
  }

  function fadeOutThenNavigate(href) {
    clearTimeout(fadeOutTimer);
    sessionStorage.setItem('drewMusicPosition', String(audio.currentTime));
    sessionStorage.setItem('drewMusicNavTime', String(Date.now()));
    if (gainNode && audioCtx) {
      rampGain(0, FADE_OUT_MS);
      setTimeout(() => { location.href = href; }, FADE_OUT_MS);
    } else {
      rAFFade(audio.volume, 0, FADE_OUT_MS, () => { location.href = href; });
    }
  }

  // ── State sync ──────────────────────────────────────────────────────────────
  function syncState() {
    const playing = !audio.paused;
    player.classList.toggle('fp-playing', playing);
    fpBtn.setAttribute('aria-label', playing ? 'Pause music' : 'Play music');
    sessionStorage.setItem('drewMusicActive', playing ? 'true' : 'false');
  }

  audio.addEventListener('play',  syncState);
  audio.addEventListener('pause', syncState);
  audio.addEventListener('ended', syncState);

  function showPlayer() {
    requestAnimationFrame(() => { player.classList.add('fp-visible'); });
  }

  // ── Intercept internal link clicks for crossfade ────────────────────────────
  document.addEventListener('click', (e) => {
    if (audio.paused) return;
    const link = e.target.closest('a[href]');
    if (!link || !link.href || link.target === '_blank') return;
    try {
      const url = new URL(link.href);
      if (url.origin !== location.origin || url.pathname === location.pathname) return;
    } catch (_) { return; }
    e.preventDefault();
    fadeOutThenNavigate(link.href);
  }, true);

  // ── Button ──────────────────────────────────────────────────────────────────
  fpBtn.addEventListener('click', () => {
    if (audio.paused) {
      setupWebAudio();
      if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
      audio.loop = !isIndex ? false : true;
      if (gainNode) gainNode.gain.setValueAtTime(0, audioCtx.currentTime);
      else audio.volume = 0;
      audio.play().then(() => fadeIn(FADE_IN_MS)).catch(() => {});
    } else {
      fadeOutAndPause();
    }
  });

  // ── Init ────────────────────────────────────────────────────────────────────
  if (isIndex) {
    window.addEventListener('drewIntroComplete', () => {
      showPlayer();
      syncState();
    });
  } else {
    showPlayer();
    const wasPlaying = sessionStorage.getItem('drewMusicActive') === 'true';
    if (wasPlaying) {
      const navTime = parseInt(sessionStorage.getItem('drewMusicNavTime') || '0', 10);
      const isQuickNav = (Date.now() - navTime) < NAV_WINDOW_MS;
      const savedPos = parseFloat(sessionStorage.getItem('drewMusicPosition') || '0');

      const startPlayback = () => {
        setupWebAudio();
        if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
        audio.loop = false;
        audio.currentTime = (isQuickNav && savedPos > MUSIC_START && savedPos < (audio.duration || Infinity))
          ? savedPos
          : MUSIC_START;
        const dur = isQuickNav ? FADE_CROSS_MS : FADE_IN_MS;
        if (gainNode) gainNode.gain.setValueAtTime(0, audioCtx.currentTime);
        else audio.volume = 0;
        audio.play().then(() => fadeIn(dur)).catch(() => {});
      };

      audio.currentTime = (isQuickNav && savedPos > MUSIC_START && savedPos < (audio.duration || Infinity))
        ? savedPos
        : MUSIC_START;
      audio.play()
        .then(() => fadeIn(isQuickNav ? FADE_CROSS_MS : FADE_IN_MS))
        .catch(() => {
          ['pointerdown', 'mousedown', 'touchstart', 'keydown'].forEach(evt => {
            window.addEventListener(evt, startPlayback, { once: true, passive: true });
          });
        });
    }
  }
})();
