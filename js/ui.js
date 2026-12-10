'use strict';
/* UI 系统：卫星小地图（含摆渡车/电单车/打卡点）、全景大地图（卫星/官方图切换+实拍卡片）、
   3D山坡楼名门牌、雨滴画布、实景打卡明信片、小电驴仪表盘 */
window.XSH = window.XSH || {};

window.XSH.createUI = function (world, terrain, meta, callbacks) {
  const [Wm, Hm] = meta.size_m;
  const hw = Wm / 2, hh = Hm / 2;

  const posEl = document.getElementById('pos');
  const fpsEl = document.getElementById('fps');
  const timeEl = document.getElementById('time-val');
  const modeEl = document.getElementById('mode-badge');
  const checkinCountEl = document.getElementById('checkin-count');
  const promptEl = document.getElementById('prompt');
  const toastEl = document.getElementById('toast');
  const postcardEl = document.getElementById('postcard');
  const pcImg = document.getElementById('pc-img');
  const pcTitle = document.getElementById('pc-title');
  const pcDesc = document.getElementById('pc-desc');
  const hintEl = document.getElementById('hint');
  const labelsEl = document.getElementById('labels');
  const bikeHudEl = document.getElementById('bike-hud');
  const bikeSpdEl = document.getElementById('bike-spd');
  const bikeNameEl = document.getElementById('bike-name');
  const bikeBarEl = document.getElementById('bike-bar');
  const wheelieEl = document.getElementById('wheelie-badge');
  const minimapCanvas = document.getElementById('minimap');
  const mmCtx = minimapCanvas.getContext('2d');
  const mapModal = document.getElementById('map-modal');
  const fullMapCanvas = document.getElementById('fullmap-canvas');
  const fmCtx = fullMapCanvas.getContext('2d');
  const officialMapImg = document.getElementById('official-map-img');
  const btnMapSwitch = document.getElementById('btn-map-switch');
  const landmarkListEl = document.getElementById('landmark-list');
  const loadingEl = document.getElementById('loading');
  const loadingMsg = document.getElementById('loading-msg');
  const rainCanvas = document.getElementById('rain-cv');
  const rainCtx = rainCanvas.getContext('2d');

  let groundImg = null;
  let showLabels = true;
  let mapOpen = false;
  let showOfficialMap = false;
  let toastTimer = 0;
  let postcardTimer = 0;

  // 雨滴粒子池
  const RAIN_N = 260;
  const drops = [];
  for (let i = 0; i < RAIN_N; i++) {
    drops.push({
      x: Math.random(),
      y: Math.random(),
      len: 14 + Math.random() * 18,
      spd: 1.45 + Math.random() * 0.9,
      a: 0.22 + Math.random() * 0.34
    });
  }

  function resizeRain() {
    rainCanvas.width = innerWidth;
    rainCanvas.height = innerHeight;
  }
  resizeRain();
  addEventListener('resize', resizeRain);

  // 预创建 3D 楼名悬浮牌 DOM 池
  const LABEL_POOL = 12;
  const labelNodes = [];
  for (let i = 0; i < LABEL_POOL; i++) {
    const d = document.createElement('div');
    d.className = 'b-label';
    d.style.display = 'none';
    labelsEl.appendChild(d);
    labelNodes.push(d);
  }

  // 快捷按钮事件
  document.querySelectorAll('[data-time]').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      callbacks.setTime(parseFloat(btn.dataset.time), btn.dataset.rain, btn.dataset.mood);
    });
  });
  const seasonBtns = Array.from(document.querySelectorAll('[data-season]'));
  seasonBtns.forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      if (callbacks.setSeason) callbacks.setSeason(parseInt(btn.dataset.season, 10));
    });
  });
  const btnRain = document.getElementById('btn-rain');
  if (btnRain) btnRain.addEventListener('click', e => { e.stopPropagation(); callbacks.toggleRain(); });
  const btnBus = document.getElementById('btn-bus');
  if (btnBus) btnBus.addEventListener('click', e => { e.stopPropagation(); callbacks.boardBus(); });
  const btnBike = document.getElementById('btn-bike');
  if (btnBike) btnBike.addEventListener('click', e => { e.stopPropagation(); callbacks.summonBike(); });
  const btnDrone = document.getElementById('btn-drone');
  if (btnDrone) btnDrone.addEventListener('click', e => { e.stopPropagation(); callbacks.toggleDrone(); });
  const btnGmd = document.getElementById('btn-gmd');
  if (btnGmd) btnGmd.addEventListener('click', e => {
    e.stopPropagation();
    const gmd = world.landmarks.find(l => l.id === 'guangmingding');
    if (gmd) {
      callbacks.teleport(gmd.x, gmd.z, Math.atan2(gmd.bx - gmd.x, -(gmd.bz - gmd.z)));
      showToast('已直达光明顶 · 青春记忆馆（+51m 山巅白色尖拱地标）', 2.4);
    }
  });
  const btnMute = document.getElementById('btn-mute');
  if (btnMute) btnMute.addEventListener('click', e => {
    e.stopPropagation();
    const m = callbacks.toggleMute();
    btnMute.textContent = m ? '静音' : '音效';
  });

  const btnMap = document.getElementById('btn-open-map');
  if (btnMap) btnMap.addEventListener('click', e => { e.stopPropagation(); toggleMap(true); });
  const btnCloseMap = document.getElementById('btn-close-map');
  if (btnCloseMap) btnCloseMap.addEventListener('click', () => toggleMap(false));
  const btnMinimap = document.getElementById('minimap-wrap');
  if (btnMinimap) btnMinimap.addEventListener('click', e => { e.stopPropagation(); toggleMap(true); });

  if (btnMapSwitch) {
    btnMapSwitch.addEventListener('click', () => {
      showOfficialMap = !showOfficialMap;
      fullMapCanvas.style.display = showOfficialMap ? 'none' : 'block';
      officialMapImg.style.display = showOfficialMap ? 'block' : 'none';
      btnMapSwitch.textContent = showOfficialMap ? '切回交互卫星图' : '看官方校园分布图';
    });
  }

  fullMapCanvas.addEventListener('click', e => {
    const rect = fullMapCanvas.getBoundingClientRect();
    const u = (e.clientX - rect.left) / rect.width;
    const v = (e.clientY - rect.top) / rect.height;
    const wx = u * Wm - hw;
    const wz = v * Hm - hh;
    const [cx, cz] = world.findClearSpot(wx, wz, 0, 1, 0);
    callbacks.teleport(cx, cz);
    toggleMap(false);
    showToast('已传送至地图选点 · 海拔 ' + Math.round(terrain.aslAt(cx, cz)) + 'm');
  });

  function showToast(text, duration) {
    toastEl.textContent = text;
    toastEl.classList.add('show');
    toastTimer = duration || 3.0;
  }

  function showPostcard(lm, done, total) {
    if (!postcardEl || !lm.photo) return;
    pcImg.src = lm.photo;
    pcTitle.textContent = '✨ 已打卡 · ' + lm.name + ' (' + done + '/' + total + ')';
    pcDesc.textContent = lm.desc;
    postcardEl.classList.add('show');
    postcardTimer = 4.6;
  }

  function formatTime(hour, raining) {
    const h = Math.floor(((hour % 24) + 24) % 24);
    const m = Math.floor((hour - Math.floor(hour)) * 60);
    const period = h < 6 ? '深夜' : h < 8 ? '清晨' : h < 11 ? '上午' : h < 14 ? '正午' : h < 17 ? '午后' : h < 19 ? '黄昏' : '夜景';
    return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0') + ' · ' + (raining ? '雨' + period : period);
  }

  function renderLandmarkList(cam) {
    landmarkListEl.innerHTML = '';
    const doneCount = world.landmarks.filter(l => l.checked).length;
    checkinCountEl.textContent = '打卡 ' + doneCount + '/' + world.landmarks.length;
    for (const lm of world.landmarks) {
      const dist = Math.round(Math.hypot(lm.x - cam.x, lm.z - cam.z));
      const asl = Math.round(terrain.aslAt(lm.x, lm.z));
      const item = document.createElement('div');
      item.className = 'lm-item' + (lm.checked ? ' done' : '');
      item.innerHTML =
        (lm.photo ? '<img class="lm-thumb" src="' + lm.photo + '" alt="">' : '') +
        '<div class="lm-body">' +
          '<div class="lm-head">' +
            '<span class="lm-title">' + (lm.checked ? '✓ ' : '◎ ') + lm.name + '</span>' +
            '<span class="lm-dist">' + dist + 'm · ' + asl + 'm</span>' +
          '</div>' +
          '<div class="lm-desc">' + lm.desc + '</div>' +
          '<button class="lm-go" type="button">传送到此</button>' +
        '</div>';
      item.querySelector('.lm-go').addEventListener('click', () => {
        callbacks.teleport(lm.x, lm.z, Math.atan2(lm.bx - lm.x, -(lm.bz - lm.z)));
        toggleMap(false);
        showToast('已抵达 · ' + lm.name + '（海拔 ' + asl + 'm）');
      });
      landmarkListEl.appendChild(item);
    }
  }

  function drawFullMap(cam) {
    if (showOfficialMap) return;
    const W = fullMapCanvas.width, H = fullMapCanvas.height;
    fmCtx.clearRect(0, 0, W, H);
    if (groundImg) {
      fmCtx.drawImage(groundImg, 0, 0, W, H);
      fmCtx.fillStyle = 'rgba(8,14,22,0.20)';
      fmCtx.fillRect(0, 0, W, H);
    } else {
      fmCtx.fillStyle = '#18242e';
      fmCtx.fillRect(0, 0, W, H);
    }
    const toX = x => ((x + hw) / Wm) * W;
    const toY = z => ((z + hh) / Hm) * H;

    // 高德地图实测「广西民族大学相思湖学院 / 南宁数字科技学院」完整红线范围
    if (world.campusBoundary && world.campusBoundary.length > 2) {
      fmCtx.save();
      fmCtx.fillStyle = 'rgba(56, 232, 160, 0.08)';
      fmCtx.strokeStyle = 'rgba(56, 232, 160, 0.85)';
      fmCtx.lineWidth = 2.2;
      fmCtx.setLineDash([8, 5]);
      fmCtx.beginPath();
      world.campusBoundary.forEach((p, idx) => {
        if (idx === 0) fmCtx.moveTo(toX(p[0]), toY(p[1]));
        else fmCtx.lineTo(toX(p[0]), toY(p[1]));
      });
      fmCtx.closePath();
      fmCtx.fill();
      fmCtx.stroke();
      fmCtx.setLineDash([]);
      fmCtx.font = 'bold 11px "Microsoft YaHei", sans-serif';
      fmCtx.fillStyle = '#7bf5c4';
      fmCtx.fillText('高德地图实测 · 学院完整边界范围', toX(180), toY(425));
      fmCtx.restore();
    }

    fmCtx.fillStyle = 'rgba(255,255,255,0.22)';
    fmCtx.strokeStyle = 'rgba(170,220,255,0.55)';
    fmCtx.lineWidth = 1;
    for (const b of world.colliders) {
      fmCtx.beginPath();
      b.ring.forEach((p, idx) => {
        if (idx === 0) fmCtx.moveTo(toX(p[0]), toY(p[1]));
        else fmCtx.lineTo(toX(p[0]), toY(p[1]));
      });
      fmCtx.closePath();
      fmCtx.fill();
      fmCtx.stroke();
    }

    // 全校完整路网（沥青主干道 / 山坡水泥路 / 环山红道 / 低调可步行虚影小径）
    if (world.allRoads && world.allRoads.length) {
      fmCtx.save();
      fmCtx.lineJoin = 'round';
      fmCtx.lineCap = 'round';
      for (const rd of world.allRoads) {
        if (!rd.pts || rd.pts.length < 2) continue;
        if (rd.type === 'footpath') {
          fmCtx.strokeStyle = 'rgba(235, 228, 206, 0.58)';
          fmCtx.lineWidth = 1.4;
          fmCtx.setLineDash([4, 3]);
        } else {
          fmCtx.setLineDash([]);
          fmCtx.strokeStyle = rd.type === 'redtrail'
            ? 'rgba(255, 138, 101, 0.85)'
            : (rd.type === 'concrete' ? 'rgba(232, 236, 240, 0.78)' : 'rgba(170, 198, 224, 0.82)');
          fmCtx.lineWidth = rd.type === 'asphalt' ? 2.8 : 2.1;
        }
        fmCtx.beginPath();
        rd.pts.forEach((p, idx) => {
          if (idx === 0) fmCtx.moveTo(toX(p[0]), toY(p[1]));
          else fmCtx.lineTo(toX(p[0]), toY(p[1]));
        });
        if (rd.closed) fmCtx.closePath();
        fmCtx.stroke();
      }
      fmCtx.setLineDash([]);
      fmCtx.restore();
    }

    // 「享坐车」红色真实摆渡车路线 + 14 个站点白圈标记（复刻享坐车地图！）
    if (world.shuttlePathPts && world.shuttlePathPts.length > 1) {
      fmCtx.save();
      fmCtx.strokeStyle = 'rgba(229, 57, 53, 0.92)';
      fmCtx.lineWidth = 3.2;
      fmCtx.lineJoin = 'round';
      fmCtx.lineCap = 'round';
      fmCtx.beginPath();
      world.shuttlePathPts.forEach((p, idx) => {
        if (idx === 0) fmCtx.moveTo(toX(p[0]), toY(p[1]));
        else fmCtx.lineTo(toX(p[0]), toY(p[1]));
      });
      fmCtx.stroke();
      // 绘制「享坐车」14个站点红框白底标签（还原享坐车App界面）
      fmCtx.font = 'bold 10px "Microsoft YaHei", sans-serif';
      fmCtx.textAlign = 'center';
      fmCtx.textBaseline = 'middle';
      for (const st of (world.shuttleStops || [])) {
        const x = toX(st.x), y = toY(st.z);
        fmCtx.fillStyle = '#ffffff';
        fmCtx.strokeStyle = '#d32f2f';
        fmCtx.lineWidth = 2;
        fmCtx.beginPath();
        fmCtx.arc(x, y, 4.0, 0, Math.PI * 2);
        fmCtx.fill();
        fmCtx.stroke();
        const tw = fmCtx.measureText(st.name).width + 8;
        const ly = y - 13;
        fmCtx.fillStyle = 'rgba(255, 255, 255, 0.92)';
        fmCtx.strokeStyle = '#e53935';
        fmCtx.lineWidth = 1.2;
        fmCtx.fillRect(x - tw * 0.5, ly - 7, tw, 14);
        fmCtx.strokeRect(x - tw * 0.5, ly - 7, tw, 14);
        fmCtx.fillStyle = '#b71c1c';
        fmCtx.fillText(st.name, x, ly + 0.5);
      }
      fmCtx.restore();
    }

    // 电单车点位（薄荷青）
    for (const bk of world.bikes) {
      fmCtx.fillStyle = '#58ecec';
      fmCtx.beginPath();
      fmCtx.arc(toX(bk.x), toY(bk.z), 3.4, 0, Math.PI * 2);
      fmCtx.fill();
    }

    // 实时巡游校车摆渡车（蓝白大方块）
    for (const bus of world.buses) {
      const bx = toX(bus.x), by = toY(bus.z);
      fmCtx.fillStyle = '#ffffff';
      fmCtx.strokeStyle = '#38a8ff';
      fmCtx.lineWidth = 2;
      fmCtx.fillRect(bx - 5, by - 3.5, 10, 7);
      fmCtx.strokeRect(bx - 5, by - 3.5, 10, 7);
    }

    // 打卡地标
    fmCtx.font = 'bold 12px "Microsoft YaHei", sans-serif';
    fmCtx.textAlign = 'center';
    for (const lm of world.landmarks) {
      const px = toX(lm.x), py = toY(lm.z);
      fmCtx.fillStyle = lm.checked ? '#38e890' : '#ffd54f';
      fmCtx.beginPath();
      fmCtx.arc(px, py, 6.5, 0, Math.PI * 2);
      fmCtx.fill();
      fmCtx.strokeStyle = '#07131e';
      fmCtx.lineWidth = 2;
      fmCtx.stroke();
      fmCtx.fillStyle = '#ffffff';
      fmCtx.strokeStyle = 'rgba(0,0,0,0.85)';
      fmCtx.lineWidth = 3;
      const shortName = lm.name.split(' ')[0];
      fmCtx.strokeText(shortName, px, py - 11);
      fmCtx.fillText(shortName, px, py - 11);
    }

    // 玩家箭头
    const px = toX(cam.x), py = toY(cam.z);
    fmCtx.save();
    fmCtx.translate(px, py);
    fmCtx.rotate(cam.yaw);
    fmCtx.fillStyle = '#ff5252';
    fmCtx.strokeStyle = '#ffffff';
    fmCtx.lineWidth = 2;
    fmCtx.beginPath();
    fmCtx.moveTo(0, -10);
    fmCtx.lineTo(7, 8);
    fmCtx.lineTo(0, 4);
    fmCtx.lineTo(-7, 8);
    fmCtx.closePath();
    fmCtx.fill();
    fmCtx.stroke();
    fmCtx.restore();
  }

  function drawMinimap(cam, isDrone, time) {
    const S = minimapCanvas.width;
    mmCtx.clearRect(0, 0, S, S);
    const span = isDrone ? 640 : 320;
    const scale = S / span;

    mmCtx.save();
    mmCtx.fillStyle = '#121b22';
    mmCtx.fillRect(0, 0, S, S);

    if (groundImg) {
      const imgW = Wm * scale, imgH = Hm * scale;
      const ox = S * 0.5 - (cam.x + hw) * scale;
      const oy = S * 0.5 - (cam.z + hh) * scale;
      mmCtx.drawImage(groundImg, ox, oy, imgW, imgH);
      mmCtx.fillStyle = 'rgba(6, 12, 20, 0.18)';
      mmCtx.fillRect(0, 0, S, S);
    }

    const sx = x => S * 0.5 + (x - cam.x) * scale;
    const sy = z => S * 0.5 + (z - cam.z) * scale;

    mmCtx.fillStyle = 'rgba(235, 245, 255, 0.24)';
    mmCtx.strokeStyle = 'rgba(130, 210, 255, 0.5)';
    mmCtx.lineWidth = 1;
    for (const b of world.colliders) {
      if (Math.abs(b.cx - cam.x) > span * 0.7 || Math.abs(b.cz - cam.z) > span * 0.7) continue;
      mmCtx.beginPath();
      b.ring.forEach((p, idx) => {
        if (idx === 0) mmCtx.moveTo(sx(p[0]), sy(p[1]));
        else mmCtx.lineTo(sx(p[0]), sy(p[1]));
      });
      mmCtx.closePath();
      mmCtx.fill();
      mmCtx.stroke();
    }

    // 小地图同步绘制「享坐车」红色摆渡路线与站牌点
    if (world.shuttlePathPts && world.shuttlePathPts.length > 1) {
      mmCtx.save();
      mmCtx.strokeStyle = 'rgba(235, 64, 52, 0.88)';
      mmCtx.lineWidth = 3.0;
      mmCtx.lineJoin = 'round';
      mmCtx.beginPath();
      world.shuttlePathPts.forEach((p, idx) => {
        if (idx === 0) mmCtx.moveTo(sx(p[0]), sy(p[1]));
        else mmCtx.lineTo(sx(p[0]), sy(p[1]));
      });
      mmCtx.stroke();
      for (const st of (world.shuttleStops || [])) {
        const x = sx(st.x), y = sy(st.z);
        if (x < -10 || x > S + 10 || y < -10 || y > S + 10) continue;
        mmCtx.fillStyle = '#ffffff';
        mmCtx.strokeStyle = '#d32f2f';
        mmCtx.lineWidth = 2;
        mmCtx.beginPath();
        mmCtx.arc(x, y, 4.2, 0, Math.PI * 2);
        mmCtx.fill();
        mmCtx.stroke();
      }
      mmCtx.restore();
    }

    // 电单车
    for (const bk of world.bikes) {
      const x = sx(bk.x), y = sy(bk.z);
      if (x < -8 || x > S + 8 || y < -8 || y > S + 8) continue;
      mmCtx.fillStyle = '#58ecec';
      mmCtx.beginPath();
      mmCtx.arc(x, y, 4.0, 0, Math.PI * 2);
      mmCtx.fill();
    }

    // 实时校园摆渡车
    for (const bus of world.buses) {
      const x = sx(bus.x), y = sy(bus.z);
      if (x < -10 || x > S + 10 || y < -10 || y > S + 10) continue;
      mmCtx.fillStyle = '#ffffff';
      mmCtx.strokeStyle = '#38a8ff';
      mmCtx.lineWidth = 2.2;
      mmCtx.fillRect(x - 5.5, y - 3.5, 11, 7);
      mmCtx.strokeRect(x - 5.5, y - 3.5, 11, 7);
    }

    // 打卡点
    const pulse = 0.5 + 0.5 * Math.sin(time * 4.0);
    for (const lm of world.landmarks) {
      let x = sx(lm.x), y = sy(lm.z);
      const dx = x - S * 0.5, dy = y - S * 0.5;
      const maxR = S * 0.45;
      const dist = Math.hypot(dx, dy);
      const clamped = dist > maxR;
      if (clamped) {
        x = S * 0.5 + (dx / dist) * maxR;
        y = S * 0.5 + (dy / dist) * maxR;
      }
      mmCtx.fillStyle = lm.checked ? '#38e890' : '#ffd54f';
      mmCtx.beginPath();
      mmCtx.arc(x, y, clamped ? 4.2 : 6.0 + pulse * 1.4, 0, Math.PI * 2);
      mmCtx.fill();
      if (!clamped) {
        mmCtx.strokeStyle = 'rgba(0,0,0,0.75)';
        mmCtx.lineWidth = 2;
        mmCtx.stroke();
      }
    }

    // 玩家视线锥 + 方向三角
    mmCtx.translate(S * 0.5, S * 0.5);
    mmCtx.rotate(cam.yaw);
    const grad = mmCtx.createRadialGradient(0, 0, 2, 0, -28, 42);
    grad.addColorStop(0, 'rgba(120, 225, 255, 0.42)');
    grad.addColorStop(1, 'rgba(120, 225, 255, 0.0)');
    mmCtx.fillStyle = grad;
    mmCtx.beginPath();
    mmCtx.moveTo(0, 0);
    mmCtx.arc(0, 0, 44, -Math.PI * 0.5 - 0.55, -Math.PI * 0.5 + 0.55);
    mmCtx.closePath();
    mmCtx.fill();

    mmCtx.fillStyle = '#ff5252';
    mmCtx.strokeStyle = '#ffffff';
    mmCtx.lineWidth = 2.4;
    mmCtx.beginPath();
    mmCtx.moveTo(0, -11);
    mmCtx.lineTo(8, 8);
    mmCtx.lineTo(0, 4);
    mmCtx.lineTo(-8, 8);
    mmCtx.closePath();
    mmCtx.fill();
    mmCtx.stroke();
    mmCtx.restore();
  }

  function drawRain(rainLevel, dt, nightF) {
    const W = rainCanvas.width, H = rainCanvas.height;
    rainCtx.clearRect(0, 0, W, H);
    if (rainLevel <= 0.02) return;
    rainCtx.save();
    rainCtx.lineWidth = 1.25;
    const windX = -3.8;
    for (const d of drops) {
      d.y += d.spd * dt * (0.75 + 0.5 * rainLevel);
      d.x -= 0.14 * dt;
      if (d.y > 1.05) { d.y = -0.05; d.x = Math.random(); }
      if (d.x < -0.05) d.x += 1.1;
      const px = d.x * W, py = d.y * H;
      const alpha = d.a * rainLevel * (0.7 + 0.45 * nightF);
      rainCtx.strokeStyle = nightF > 0.4
        ? 'rgba(215, 232, 255, ' + alpha.toFixed(3) + ')'
        : 'rgba(225, 240, 255, ' + (alpha * 0.85).toFixed(3) + ')';
      rainCtx.beginPath();
      rainCtx.moveTo(px, py);
      rainCtx.lineTo(px + windX, py + d.len);
      rainCtx.stroke();
    }
    rainCtx.restore();
  }

  function updateLabels(cam, mvp, isDrone, viewW, viewH) {
    if (!showLabels || mapOpen) {
      for (const n of labelNodes) n.style.display = 'none';
      return;
    }
    const maxDist = isDrone ? 520 : 250;
    const cands = [];
    for (const b of world.colliders) {
      const dx = b.cx - cam.x, dz = b.cz - cam.z;
      const dist = Math.hypot(dx, dz);
      if (dist > maxDist || dist < 11) continue;
      const y = (b.topY !== undefined ? b.topY : b.height) + 3.4;
      const w = mvp[3] * b.cx + mvp[7] * y + mvp[11] * b.cz + mvp[15];
      if (w <= 0.5) continue;
      const ndcX = (mvp[0] * b.cx + mvp[4] * y + mvp[8] * b.cz + mvp[12]) / w;
      const ndcY = (mvp[1] * b.cx + mvp[5] * y + mvp[9] * b.cz + mvp[13]) / w;
      if (ndcX < -0.82 || ndcX > 0.82 || ndcY < -0.76 || ndcY > 0.84) continue;
      const sx = (ndcX * 0.5 + 0.5) * viewW;
      const sy = (-ndcY * 0.5 + 0.5) * viewH;
      const lm = world.landmarks.find(l => l.building === b.name);
      cands.push({ b, dist, sx, sy, lm });
    }
    cands.sort((a, b) => (a.lm ? -50 : 0) + a.dist - ((b.lm ? -50 : 0) + b.dist));

    const placed = [];
    let used = 0;
    for (const c of cands) {
      if (used >= LABEL_POOL) break;
      let overlap = false;
      for (const p of placed) {
        if (Math.abs(p.sx - c.sx) < 116 && Math.abs(p.sy - c.sy) < 28) { overlap = true; break; }
      }
      if (overlap) continue;
      placed.push(c);
      const el = labelNodes[used++];
      const op = Math.max(0.30, Math.min(0.95, 1.15 - c.dist / maxDist));
      el.style.display = 'block';
      el.style.transform = 'translate(' + Math.round(c.sx) + 'px,' + Math.round(c.sy) + 'px) translate(-50%,-100%)';
      el.style.opacity = op.toFixed(2);
      el.className = 'b-label' + (c.lm ? (c.lm.checked ? ' is-done' : ' is-lm') : '');
      el.textContent = (c.lm ? (c.lm.checked ? '✓ ' : '★ ') : '') + c.b.name + ' · ' + Math.round(c.dist) + 'm';
    }
    for (let i = used; i < LABEL_POOL; i++) labelNodes[i].style.display = 'none';
  }

  function toggleMap(force) {
    mapOpen = (force !== undefined) ? force : !mapOpen;
    mapModal.classList.toggle('open', mapOpen);
    if (mapOpen && document.pointerLockElement) document.exitPointerLock();
    if (mapOpen) callbacks.onMapOpen();
    return mapOpen;
  }

  return {
    setGroundImage(img) { groundImg = img; },
    setLoading(msg, done) {
      if (loadingMsg && msg) loadingMsg.textContent = msg;
      if (done && loadingEl) loadingEl.classList.add('hide');
    },
    isMapOpen() { return mapOpen; },
    toggleMap,
    toggleLabels() { showLabels = !showLabels; showToast(showLabels ? '已开启 3D 楼名门牌' : '已隐藏 3D 楼名门牌', 1.8); },
    showToast,
    showPostcard,
    refreshCheckins(cam) {
      const doneCount = world.landmarks.filter(l => l.checked).length;
      checkinCountEl.textContent = '打卡 ' + doneCount + '/' + world.landmarks.length;
      if (mapOpen && cam) renderLandmarkList(cam);
    },
    openMapWithCam(cam) {
      renderLandmarkList(cam);
      drawFullMap(cam);
    },
    drawRain,
    update(state) {
      const { cam, mvp, dt, time, hour, fps, locked, nearBuilding, mode, bike, bus, speed, wheelie, wheelieTime, bestWheelie, promptText, rainLevel, slopePct } = state;

      if (toastTimer > 0) {
        toastTimer -= dt;
        if (toastTimer <= 0) toastEl.classList.remove('show');
      }
      if (postcardTimer > 0) {
        postcardTimer -= dt;
        if (postcardTimer <= 0 && postcardEl) postcardEl.classList.remove('show');
      }

      const asl = Math.round(terrain.aslAt(cam.x, cam.z));
      posEl.textContent = '海拔 ' + asl + 'm  ·  x ' + cam.x.toFixed(0) + ' z ' + cam.z.toFixed(0) +
        (nearBuilding ? '  ·  ' + nearBuilding : '') + (locked ? '' : '  （点击/拖动看）');
      timeEl.textContent = formatTime(hour, rainLevel > 0.3);
      fpsEl.textContent = fps + ' fps';

      if (btnRain) btnRain.classList.toggle('active', rainLevel > 0.3);
      if (state.seasonIdx !== undefined && seasonBtns.length) {
        seasonBtns.forEach(b => b.classList.toggle('active', parseInt(b.dataset.season, 10) === state.seasonIdx));
      }

      if (mode === 'bike') {
        modeEl.textContent = '🛵 ' + bike.label;
        modeEl.className = 'badge bike';
        bikeHudEl.classList.add('show');
        const kmh = Math.round(Math.abs(speed) * 3.6);
        bikeSpdEl.textContent = kmh;
        const slopeTxt = Math.abs(slopePct) >= 2 ? (' · ' + (slopePct > 0 ? '上坡 ' : '下坡 ') + Math.abs(slopePct).toFixed(0) + '%') : '';
        bikeNameEl.textContent = bike.label + (state.turbo ? ' · SPORT' : '') + slopeTxt;
        const lift = Math.min(44, (bike.pitch || 0) * 105);
        const tilt = (bike.roll || 0) * 85;
        bikeBarEl.style.transform = 'translateY(' + (-lift).toFixed(1) + 'px) rotate(' + tilt.toFixed(1) + 'deg)';
        if (wheelie) {
          wheelieEl.classList.add('show');
          wheelieEl.textContent = '🔥 翘头中 ' + wheelieTime.toFixed(1) + 's' + (bestWheelie > 0.5 ? ' (纪录 ' + bestWheelie.toFixed(1) + 's)' : '');
        } else {
          wheelieEl.classList.remove('show');
        }
        hintEl.textContent = 'W/S 爬坡加速刹车 · A/D 转向 · Shift 运动档爬坡 · Space 翘头 · F 滴滴喇叭 · E 下车 · R 下雨 · M 大地图';
      } else if (mode === 'bus') {
        modeEl.textContent = '🚌 ' + (bus ? bus.name : '校园摆渡车');
        modeEl.className = 'badge bus';
        bikeHudEl.classList.remove('show');
        hintEl.textContent = '正在乘坐校园环线观光摆渡车 · 鼠标环顾山景 · E / G 随时下车 · R 开关雨天 · 1-5 昼夜雨夜';
      } else if (mode === 'drone') {
        modeEl.textContent = '🛸 无人机航拍';
        modeEl.className = 'badge drone';
        bikeHudEl.classList.remove('show');
        hintEl.textContent = 'WASD 飞行 · Space 上升 · C 下降 · Shift 加速 · 滚轮调焦段 · 1~5 机位 · G 隐藏界面(录制) · P/V 返航';
      } else {
        modeEl.textContent = '🚶 校园漫步';
        modeEl.className = 'badge walk';
        bikeHudEl.classList.remove('show');
        hintEl.textContent = 'WASD 走 · Shift 跑 · Space 跳 · E 互动/进实验室 · L 实验室 · B 电驴 · P 航拍 · G 隐藏界面(录制) · M 大地图';
      }

      if (promptText && !mapOpen) {
        promptEl.textContent = promptText;
        promptEl.classList.add('show');
      } else {
        promptEl.classList.remove('show');
      }

      drawMinimap(cam, mode === 'drone', time);
      if (mapOpen) drawFullMap(cam);
      updateLabels(cam, mvp, mode === 'drone', innerWidth, innerHeight);
    }
  };
};
