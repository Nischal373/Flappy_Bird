(() => {
  const cvs = document.getElementById('game');
  const ctx = cvs.getContext('2d');
  const UI = {
    score: document.getElementById('score'),
    best: document.getElementById('best'),
    btnStart: document.getElementById('btnStart'),
    speed: document.getElementById('speed')
  };

  // ---------- View & scaling ----------
  let dpr = 1, viewW = 360, viewH = 640;
  let scale = 1; // relative to a 360x640 baseline

  function fitDPR() {
    dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
    viewW = Math.max(320, window.innerWidth);
    viewH = Math.max(480, window.innerHeight);
    cvs.style.width = viewW + 'px';
    cvs.style.height = viewH + 'px';
    cvs.width = Math.floor(viewW * dpr);
    cvs.height = Math.floor(viewH * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    scale = viewH / 640; // keep gameplay feel consistent across sizes
    setScaledConstants();
  }

  // ---------- Base & scaled constants ----------
  const BASE = {
    GRAVITY: 0.45,
    FLAP: -9.5, // stronger upward flap for slower descent
    PIPE_GAP: 140,
    PIPE_W: 60,
    PIPE_INTERVAL: 1100,
    PIPE_SPEED: 2.6,
    GROUND_GRASS: 60,
    GROUND_DIRT_OFFSET: 40
  };

  let GRAVITY, FLAP, PIPE_GAP, PIPE_W, PIPE_INTERVAL_BASE, PIPE_SPEED_BASE, groundY;

  function setScaledConstants(){
    GRAVITY = BASE.GRAVITY * scale * 0.9; // slightly reduce gravity strength
    FLAP = BASE.FLAP * scale;
    PIPE_GAP = Math.max(90, BASE.PIPE_GAP * scale);
    PIPE_W = Math.max(40, BASE.PIPE_W * scale);
    PIPE_INTERVAL_BASE = BASE.PIPE_INTERVAL; // ms (time-based, not pixels)
    PIPE_SPEED_BASE = BASE.PIPE_SPEED * scale; // px/frame
    groundY = Math.max(120, viewH - (BASE.GROUND_GRASS + BASE.GROUND_DIRT_OFFSET));
  }

  fitDPR();
  window.addEventListener('resize', () => { fitDPR(); reset(true); });

  // ---------- Speed control ----------
  let speedMultiplier = Number(localStorage.getItem('flappy_speed') || 1);
  UI.speed.value = String(speedMultiplier);
  UI.speed.addEventListener('change', () => {
    speedMultiplier = Number(UI.speed.value);
    localStorage.setItem('flappy_speed', String(speedMultiplier));
  });

  // ---------- Game state ----------
  let bird, pipes, lastSpawn, running = false, gameOver = false, score = 0, best = Number(localStorage.getItem('flappy_best') || 0);
  UI.best.textContent = best;

  function reset(fromResize = false) {
    bird = { x: Math.floor(viewW * 0.25), y: Math.floor(viewH * 0.4), vy: 0, r: Math.max(12, 16 * scale), rot: 0 };
    pipes = []; // each: {x, topH, passed}
    lastSpawn = performance.now();
    if (!fromResize) { running = false; gameOver = false; score = 0; UI.score.textContent = score; }
  }
  reset();

  function spawnPipe() {
    const minTop = Math.max(40, 40 * scale);
    const maxTop = groundY - PIPE_GAP - Math.max(60, 80 * scale);
    const topH = Math.floor(minTop + Math.random() * Math.max(40, (maxTop - minTop)));
    pipes.push({ x: viewW + 20, topH, passed: false });
  }

  function flap() {
    if (!running) { running = true; lastSpawn = performance.now(); }
    if (gameOver) { reset(); gameOver = false; return; }
    bird.vy = FLAP;
  }

  // Input
  UI.btnStart.addEventListener('click', flap);
  window.addEventListener('keydown', (e) => { if (e.code === 'Space' || e.code === 'ArrowUp') { e.preventDefault(); flap(); }});
  cvs.addEventListener('pointerdown', flap);

  // Collision helper
  function circleRectCollide(cx, cy, cr, rx, ry, rw, rh) {
    const testX = Math.max(rx, Math.min(cx, rx + rw));
    const testY = Math.max(ry, Math.min(cy, ry + rh));
    const dx = cx - testX, dy = cy - testY;
    return dx*dx + dy*dy <= cr*cr;
  }

  // Main loop
  let last = performance.now();
  function loop(now) {
    const dt = Math.min(32, now - last); // clamp delta
    last = now;

    // Update
    if (running && !gameOver) {
      bird.vy += GRAVITY; // gravity
      bird.y += bird.vy;
      bird.rot = Math.atan2(bird.vy, 10 * scale); // tilt bird

      // spawn pipes (faster speed -> shorter interval)
      const spawnInterval = PIPE_INTERVAL_BASE / Math.max(0.5, speedMultiplier);
      if (now - lastSpawn > spawnInterval) { spawnPipe(); lastSpawn = now; }

      // move pipes & scoring
      for (let i = pipes.length - 1; i >= 0; i--) {
        pipes[i].x -= PIPE_SPEED_BASE * speedMultiplier;
        // passed pipe center for score
        const centerX = pipes[i].x + PIPE_W / 2;
        if (!pipes[i].passed && centerX < bird.x) {
          pipes[i].passed = true;
          score += 1; UI.score.textContent = score;
        }
        // remove off-screen pipes
        if (pipes[i].x + PIPE_W < -10) pipes.splice(i,1);
      }

      // Collisions: ground/ceiling
      if (bird.y + bird.r > groundY || bird.y - bird.r < 0) {
        gameOver = true; running = false; best = Math.max(best, score); localStorage.setItem('flappy_best', best); UI.best.textContent = best;
      }
      // Collisions: pipes
      for (const p of pipes) {
        const topRect = { x: p.x, y: 0, w: PIPE_W, h: p.topH };
        const botRect = { x: p.x, y: p.topH + PIPE_GAP, w: PIPE_W, h: groundY - (p.topH + PIPE_GAP) };
        if (circleRectCollide(bird.x, bird.y, bird.r, topRect.x, topRect.y, topRect.w, topRect.h) ||
            circleRectCollide(bird.x, bird.y, bird.r, botRect.x, botRect.y, botRect.w, botRect.h)) {
          gameOver = true; running = false; best = Math.max(best, score); localStorage.setItem('flappy_best', best); UI.best.textContent = best; break;
        }
      }
    }

    // Draw
    draw();
    requestAnimationFrame(loop);
  }

  function drawGround() {
    ctx.fillStyle = '#77b255';
    ctx.fillRect(0, groundY, viewW, BASE.GROUND_GRASS);
    ctx.fillStyle = '#6aa84f';
    for (let x = 0; x < viewW; x += Math.max(16, 24 * scale)) ctx.fillRect(x, groundY - 8 * scale, 18 * scale, 8 * scale);
    ctx.fillStyle = '#c2b280';
    ctx.fillRect(0, groundY + BASE.GROUND_DIRT_OFFSET, viewW, 100 * scale);
  }

  function drawBird() {
    const { x, y, r, rot } = bird;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    // body
    ctx.fillStyle = '#ffd166';
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    // wing
    ctx.fillStyle = 'rgba(0,0,0,.15)';
    ctx.beginPath();
    ctx.ellipse(-4 * scale, 0, r*0.7, r*0.4, 0, 0, Math.PI*2);
    ctx.fill();
    // eye
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(6 * scale, -5 * scale, 5 * scale, 0, Math.PI*2); ctx.fill();
    ctx.fillStyle = '#000';
    ctx.beginPath(); ctx.arc(7 * scale, -5 * scale, 2 * scale, 0, Math.PI*2); ctx.fill();
    // beak
    ctx.fillStyle = '#ff9f1c';
    ctx.beginPath(); ctx.moveTo(r, 0); ctx.lineTo(r+10 * scale, -4 * scale); ctx.lineTo(r+10 * scale, 4 * scale); ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  function drawPipes() {
    ctx.fillStyle = '#2ecc71';
    for (const p of pipes) {
      // top
      ctx.fillRect(p.x, 0, PIPE_W, p.topH);
      ctx.fillRect(p.x - 6 * scale, p.topH - 18 * scale, PIPE_W + 12 * scale, 18 * scale); // lip
      // bottom
      const y = p.topH + PIPE_GAP;
      ctx.fillRect(p.x, y, PIPE_W, groundY - y);
      ctx.fillRect(p.x - 6 * scale, y, PIPE_W + 12 * scale, 18 * scale); // lip
    }
  }

  function drawHUD() {
    ctx.fillStyle = 'rgba(0,0,0,.15)';
    ctx.fillRect(12, 12, 110, 44);
    ctx.fillStyle = '#fff';
    ctx.font = `bold ${Math.floor(20*scale)}px system-ui, sans-serif`;
    ctx.fillText('Score', 20, 36 * scale);
    ctx.font = `bold ${Math.floor(28*scale)}px system-ui, sans-serif`;
    ctx.fillText(String(score), 80, 36 * scale);

    if (!running && !gameOver) {
      ctx.fillStyle = 'rgba(0,0,0,.35)';
      ctx.fillRect(0,0,viewW,viewH);
      ctx.fillStyle = '#fff';
      ctx.font = `bold ${Math.floor(28*scale)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText('Click / Space to Flap', viewW/2, 220 * scale);
      ctx.font = `${Math.floor(16*scale)}px system-ui, sans-serif`;
      ctx.fillText('Choose speed ↑  •  Avoid pipes. Pass gaps to score.', viewW/2, 252 * scale);
    }

    if (gameOver) {
      ctx.fillStyle = 'rgba(0,0,0,.45)';
      ctx.fillRect(0,0,viewW,viewH);
      ctx.fillStyle = '#fff';
      ctx.textAlign = 'center';
      ctx.font = `bold ${Math.floor(36*scale)}px system-ui, sans-serif`;
      ctx.fillText('Game Over', viewW/2, 240 * scale);
      ctx.font = `${Math.floor(20*scale)}px system-ui, sans-serif`;
      ctx.fillText(`Score ${score}  •  Best ${best}` , viewW/2, 270 * scale);
      ctx.fillText('Press Space / Click to Restart', viewW/2, 306 * scale);
    }
  }

  function draw() {
    // sky
    ctx.clearRect(0,0,viewW,viewH);

    // background subtle clouds
    ctx.fillStyle = 'rgba(255,255,255,.6)';
    for (let i=0;i<6;i++) {
      const cx = (i*120*scale + (performance.now()/20 % (120*scale))) % viewW - 60*scale;
      const cy = 90*scale + (i%3)*30*scale;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 26*scale, 16*scale, 0, 0, Math.PI*2);
      ctx.ellipse(cx+18*scale, cy+4*scale, 20*scale, 12*scale, 0, 0, Math.PI*2);
      ctx.ellipse(cx-18*scale, cy+6*scale, 18*scale, 10*scale, 0, 0, Math.PI*2);
      ctx.fill();
    }

    drawPipes();
    drawGround();
    drawBird();
    drawHUD();
  }

  requestAnimationFrame(loop);
})();