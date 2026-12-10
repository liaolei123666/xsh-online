'use strict';
/* 数科院 online — 零依赖 WebGL2 真实地形开放世界校园（南宁数字科技学院）
   模块：js/shaders.js + js/audio.js + js/terrain.js + js/world.js + js/ui.js + js/main.js
*/
(async function () {
  const S = t => { window.__stage = t; };
  S('boot');
  window.addEventListener('error', e => {
    const el = document.getElementById('err');
    if (!el) return;
    el.style.display = 'grid';
    el.textContent = '出错了 @' + window.__stage + '  ' + e.message + '  ' + ((e.error && e.error.stack) || '');
  });

  const canvas = document.getElementById('c');
  const errEl = document.getElementById('err');

  const gl = canvas.getContext('webgl2', {
    antialias: true,
    stencil: true,
    powerPreference: 'high-performance'
  });
  if (!gl) {
    errEl.style.display = 'grid';
    errEl.textContent = '这个浏览器没启用 WebGL2，换 Chrome / Edge 再试。';
    return;
  }
  let glLost = false;
  canvas.addEventListener('webglcontextlost', e => {
    e.preventDefault();
    glLost = true;
    if (errEl) {
      errEl.style.display = 'grid';
      errEl.textContent = '⚠️ 显卡显存暂时紧张，正在尝试自动恢复画面…（若未恢复请刷新页面）';
    }
  }, false);
  canvas.addEventListener('webglcontextrestored', () => {
    glLost = false;
    location.reload();
  }, false);

  let scene, hmData = null;
  try {
    const [sRes, hRes] = await Promise.all([
      fetch('data/scene.json?v=20261129bt'),
      fetch('data/heightmap.json').catch(() => null)
    ]);
    scene = await sRes.json();
    if (hRes && hRes.ok) hmData = await hRes.json();
  } catch (e) {
    errEl.style.display = 'grid';
    errEl.textContent = '读不到 data/scene.json（' + e.message + '）。要用本地服务打开，不能直接双击 html。';
    return;
  }
  S('scene-loaded');

  /* ---------------- 矩阵 ---------------- */
  function perspective(fovy, aspect, near, far) {
    const f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
    return new Float32Array([
      f / aspect, 0, 0, 0,
      0, f, 0, 0,
      0, 0, (far + near) * nf, -1,
      0, 0, 2 * far * near * nf, 0
    ]);
  }
  function ortho(l, r, b, t, n, f) {
    const lr = 1 / (l - r), bt = 1 / (b - t), nf = 1 / (n - f);
    return new Float32Array([
      -2 * lr, 0, 0, 0,
      0, -2 * bt, 0, 0,
      0, 0, 2 * nf, 0,
      (l + r) * lr, (t + b) * bt, (f + n) * nf, 1
    ]);
  }
  function lookAt(eye, center, up) {
    let zx = eye[0] - center[0], zy = eye[1] - center[1], zz = eye[2] - center[2];
    let l = Math.hypot(zx, zy, zz) || 1; zx /= l; zy /= l; zz /= l;
    let xx = up[1] * zz - up[2] * zy, xy = up[2] * zx - up[0] * zz, xz = up[0] * zy - up[1] * zx;
    l = Math.hypot(xx, xy, xz) || 1; xx /= l; xy /= l; xz /= l;
    const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
    return new Float32Array([
      xx, yx, zx, 0,
      xy, yy, zy, 0,
      xz, yz, zz, 0,
      -(xx * eye[0] + xy * eye[1] + xz * eye[2]),
      -(yx * eye[0] + yy * eye[1] + yz * eye[2]),
      -(zx * eye[0] + zy * eye[1] + zz * eye[2]), 1
    ]);
  }
  function mul(a, b) {
    const o = new Float32Array(16);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k];
      o[i * 4 + j] = s;
    }
    return o;
  }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function lerp3(a, b, t) { return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; }
  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

  /* ---------------- 编译着色器 ---------------- */
  const SH = window.XSH.SHADERS;
  function compileShader(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      console.error(gl.getShaderInfoLog(s), src);
      throw new Error('着色器编译失败: ' + gl.getShaderInfoLog(s));
    }
    return s;
  }
  function createProgram(vs, fs) {
    const p = gl.createProgram();
    gl.attachShader(p, compileShader(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, compileShader(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      console.error(gl.getProgramInfoLog(p));
      throw new Error('着色器链接失败');
    }
    return p;
  }

  const prog = createProgram(SH.VS, SH.FS);
  const U = {};
  [
    'uMVP', 'uLightVP', 'uCam', 'uTex', 'uDetailTex', 'uShadowMap', 'uShadowEnabled', 'uShadowStrength', 'uShadowTexel', 'uPostFx',
    'uUseTex', 'uLight', 'uSunCol', 'uSkyAmb', 'uGndAmb',
    'uFogCol', 'uFogNear', 'uFogFar', 'uExposure', 'uNight', 'uLateNight', 'uRain', 'uMist', 'uSuperSunset', 'uAssam', 'uDrone', 'uTime', 'uSeasonW', 'uHalfSize', 'uFlat'
  ].forEach(k => { U[k] = gl.getUniformLocation(prog, k); });

  const skyProg = createProgram(SH.SKY_VS, SH.SKY_FS);
  const SU = {};
  [
    'uCamFwd', 'uCamRight', 'uCamUp', 'uTanHalfFov', 'uAspect',
    'uSunDir', 'uZenith', 'uHorizon', 'uSunCol', 'uNight', 'uRain', 'uMist', 'uSuperSunset', 'uTime'
  ].forEach(k => { SU[k] = gl.getUniformLocation(skyProg, k); });

  const shadowProg = createProgram(SH.SHADOW_VS, SH.SHADOW_FS);
  const SHU = {
    uMVP: gl.getUniformLocation(shadowProg, 'uMVP'),
    uSunDir: gl.getUniformLocation(shadowProg, 'uSunDir'),
    uShadowCol: gl.getUniformLocation(shadowProg, 'uShadowCol'),
    uHeightTex: gl.getUniformLocation(shadowProg, 'uHeightTex'),
    uHalfSize: gl.getUniformLocation(shadowProg, 'uHalfSize'),
    uHeightRange: gl.getUniformLocation(shadowProg, 'uHeightRange'),
    uGridSize: gl.getUniformLocation(shadowProg, 'uGridSize')
  };

  const decalProg = createProgram(SH.DECAL_VS, SH.DECAL_FS);
  const DU = {
    uMVP: gl.getUniformLocation(decalProg, 'uMVP'),
    uAlphaScale: gl.getUniformLocation(decalProg, 'uAlphaScale')
  };

  const signProg = createProgram(SH.SIGN_VS, SH.SIGN_FS);
  const SGU = {};
  ['uMVP', 'uSignTex', 'uLight', 'uSunCol', 'uSkyAmb', 'uGndAmb', 'uFogCol', 'uFogNear', 'uFogFar', 'uNight', 'uPostFx', 'uCam']
    .forEach(k => { SGU[k] = gl.getUniformLocation(signProg, k); });

  // 真·深度阴影贴图 + 电影级 HDR Bloom / ACES 后处理着色器
  const smProg = createProgram(SH.SM_VS, SH.SM_FS);
  const SMU = {
    uLightMVP: gl.getUniformLocation(smProg, 'uLightMVP'),
    uDetailTex: gl.getUniformLocation(smProg, 'uDetailTex')
  };
  const brightProg = createProgram(SH.POST_VS, SH.BRIGHT_FS);
  const BRU = { uTex: gl.getUniformLocation(brightProg, 'uTex'), uThreshold: gl.getUniformLocation(brightProg, 'uThreshold') };
  const blurProg = createProgram(SH.POST_VS, SH.BLUR_FS);
  const BLU = { uTex: gl.getUniformLocation(blurProg, 'uTex'), uDir: gl.getUniformLocation(blurProg, 'uDir') };
  const ssaoProg = createProgram(SH.POST_VS, SH.SSAO_FS);
  const SSU = {
    uDepthTex: gl.getUniformLocation(ssaoProg, 'uDepthTex'),
    uTexel: gl.getUniformLocation(ssaoProg, 'uTexel'),
    uNear: gl.getUniformLocation(ssaoProg, 'uNear'),
    uFar: gl.getUniformLocation(ssaoProg, 'uFar')
  };
  const compProg = createProgram(SH.POST_VS, SH.COMP_FS);
  const CPU = {
    uScene: gl.getUniformLocation(compProg, 'uScene'),
    uBloom: gl.getUniformLocation(compProg, 'uBloom'),
    uSsao: gl.getUniformLocation(compProg, 'uSsao'),
    uTexel: gl.getUniformLocation(compProg, 'uTexel'),
    uBloomStrength: gl.getUniformLocation(compProg, 'uBloomStrength'),
    uSsaoStrength: gl.getUniformLocation(compProg, 'uSsaoStrength'),
    uFxaa: gl.getUniformLocation(compProg, 'uFxaa'),
    uNight: gl.getUniformLocation(compProg, 'uNight'),
    uSunset: gl.getUniformLocation(compProg, 'uSunset'),
    uSuperSunset: gl.getUniformLocation(compProg, 'uSuperSunset'),
    uMist: gl.getUniformLocation(compProg, 'uMist'),
    uSharpen: gl.getUniformLocation(compProg, 'uSharpen'),
    uSunScreen: gl.getUniformLocation(compProg, 'uSunScreen'),
    uGodRayAmt: gl.getUniformLocation(compProg, 'uGodRayAmt'),
    uGodRayCol: gl.getUniformLocation(compProg, 'uGodRayCol')
  };

  // 画质档位管理（cine: 电影级 / high: 高清 / std: 标准）
  const QUALITY_KEY = 'xsh_quality_v1';
  const isTouchNarrow = !!window.__isMobileBuild || (innerWidth < 820 && ('ontouchstart' in window));
  let qualityLevel = 'cine';
  try {
    const savedQ = localStorage.getItem(QUALITY_KEY);
    if (savedQ === 'cine' || savedQ === 'high' || savedQ === 'std') qualityLevel = savedQ;
    else if (isTouchNarrow) qualityLevel = 'high';
  } catch (_) {
    if (isTouchNarrow) qualityLevel = 'high';
  }

  // 全屏后处理四边形缓冲
  const postQuadBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, postQuadBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);

  // HDR 浮点帧缓冲支持检测（自动回退 RGBA8，保证 100% 显卡兼容）
  const extFloatBuf = gl.getExtension('EXT_color_buffer_float');
  gl.getExtension('OES_texture_float_linear');
  const useHalfFloat = !!extFloatBuf;
  const fboIntFmt = useHalfFloat ? gl.RGBA16F : gl.RGBA8;
  const fboType = useHalfFloat ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;

  // 实时软阴影 FBO（按画质动态 2048 / 1024）
  let smSize = 0, smFbo = null, smDepthTex = null;
  function ensureShadowFbo(size) {
    if (smSize === size && smFbo) return;
    if (smFbo) { gl.deleteFramebuffer(smFbo); gl.deleteTexture(smDepthTex); }
    smSize = size;
    smDepthTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, smDepthTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, size, size, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    smFbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, smFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, smDepthTex, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  // 离屏 HDR 场景 FBO（带 DEPTH24_STENCIL8 深度纹理供 SSAO 采样）+ 半分辨率 Bloom & SSAO FBO
  let fxW = 0, fxH = 0, fxReady = false;
  let sceneFbo = null, sceneTex = null, sceneDepthTex = null;
  let bloomFboA = null, bloomTexA = null, bloomFboB = null, bloomTexB = null;
  let ssaoFbo = null, ssaoTex = null;
  function makeColorTex(w, h, forceByte) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, forceByte ? gl.RGBA8 : fboIntFmt, w, h, 0, gl.RGBA, forceByte ? gl.UNSIGNED_BYTE : fboType, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }
  function ensurePostFbos(w, h) {
    if (w < 4 || h < 4) return;
    if (fxW === w && fxH === h && sceneFbo) return;
    if (sceneFbo) {
      gl.deleteFramebuffer(sceneFbo); gl.deleteTexture(sceneTex); gl.deleteTexture(sceneDepthTex);
      gl.deleteFramebuffer(bloomFboA); gl.deleteTexture(bloomTexA);
      gl.deleteFramebuffer(bloomFboB); gl.deleteTexture(bloomTexB);
      gl.deleteFramebuffer(ssaoFbo); gl.deleteTexture(ssaoTex);
    }
    fxW = w; fxH = h;
    sceneTex = makeColorTex(w, h, false);
    sceneDepthTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, sceneDepthTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH24_STENCIL8, w, h, 0, gl.DEPTH_STENCIL, gl.UNSIGNED_INT_24_8, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    sceneFbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, sceneFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, sceneTex, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT, gl.TEXTURE_2D, sceneDepthTex, 0);
    const st0 = gl.checkFramebufferStatus(gl.FRAMEBUFFER);

    const bw = Math.max(2, w >> 1), bh = Math.max(2, h >> 1);
    bloomTexA = makeColorTex(bw, bh, false);
    bloomFboA = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, bloomFboA);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, bloomTexA, 0);
    const st1 = gl.checkFramebufferStatus(gl.FRAMEBUFFER);

    bloomTexB = makeColorTex(bw, bh, false);
    bloomFboB = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, bloomFboB);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, bloomTexB, 0);
    const st2 = gl.checkFramebufferStatus(gl.FRAMEBUFFER);

    ssaoTex = makeColorTex(bw, bh, true);
    ssaoFbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, ssaoFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, ssaoTex, 0);
    const st3 = gl.checkFramebufferStatus(gl.FRAMEBUFFER);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    fxReady = (st0 === gl.FRAMEBUFFER_COMPLETE && st1 === gl.FRAMEBUFFER_COMPLETE && st2 === gl.FRAMEBUFFER_COMPLETE && st3 === gl.FRAMEBUFFER_COMPLETE);
  }
  const IDENT_MAT4 = new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]);
  S('progs-ok');

  /* ---------------- 真实 3D 地形 + 中文牌匾图集 + 世界几何 + 音效 ---------------- */
  const terrain = window.XSH.createTerrain(hmData, scene.meta.size_m);
  const signage = window.XSH.createSignage(gl);
  const world = window.XSH.buildWorld(scene, terrain, signage);
  const dorm416 = window.XSH.createDorm416EasterEgg(gl, scene, terrain, signage, world);
  const timeCapsule = window.XSH.createTimeCapsuleEasterEgg(gl, terrain, world);
  const classrooms = window.XSH.createClassrooms(gl, signage, world);
  const dormRooms = window.XSH.createDormRooms(gl, scene, terrain, signage, world);
  const player = window.XSH.createPlayer(world);
  const signMesh = signage.uploadBuffer();
  const audio = window.XSH.createAudio();
  const STRIDE = world.STRIDE;
  const [Wm, Hm] = scene.meta.size_m;
  const hw = Wm / 2, hh = Hm / 2;

  const STORAGE_KEY = 'xsh_online_checkins_v2';
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    for (const lm of world.landmarks) if (saved.includes(lm.id)) lm.checked = true;
  } catch (_) {}

  function saveCheckins() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(world.landmarks.filter(l => l.checked).map(l => l.id)));
    } catch (_) {}
  }

  /* ---------------- 相机与玩法状态 ---------------- */
  const spawnGroundY = world.walkHeightAt(world.spawn.x, world.spawn.z);
  const cam = {
    x: world.spawn.x, y: spawnGroundY + 1.72, z: world.spawn.z,
    yaw: world.spawn.yaw, pitch: world.spawn.pitch, roll: 0
  };
  let vy = 0, onGround = true, walkBob = 0;
  let mode = 'walk'; // 'walk' | 'bike' | 'bus' | 'drone'
  let inDorm416 = false;
  let preDorm416ViewMode = 'third';
  let inDormRooms = false;
  function enterDormRooms(portalObj) {
    if (inDorm416) exitDorm416(true);
    if (inTimeCapsule) exitTimeCapsule(true);
    if (classrooms.activeRoomId) exitClassroom(true);
    if (mode === 'bike') dismountBike();
    if (mode === 'bus') exitBus(true);
    if (mode === 'drone') { mode = 'walk'; droneOrbit = false; droneLerp = null; if (typeof syncDroneHudUI === 'function') syncDroneHudUI(); }
    if (player.state.personalScooterOn) player.state.personalScooterOn = false;
    if (player.state.sitting) player.standUp();
    const b = dormRooms.enter(portalObj);
    inDormRooms = true;
    cam.x = dormRooms.spawn.x;
    cam.z = dormRooms.spawn.z;
    cam.y = dormRooms.spawn.y + player.eyeHeight();
    cam.yaw = dormRooms.spawn.yaw;
    cam.pitch = dormRooms.spawn.pitch;
    cam.roll = 0;
    vy = 0; onGround = true;
    player.state.x = cam.x; player.state.y = dormRooms.spawn.y; player.state.z = cam.z;
    player.state.yaw = cam.yaw; player.state.bodyYaw = cam.yaw; player.state.moveYaw = cam.yaw;
    if (labelsEl) labelsEl.style.display = 'none';
    audio.playMount(true);
    const maxF = b.floors || 6;
    ui.showToast('🏠 已进入 ' + b.buildingName + ' 学生宿舍（1F~' + maxF + 'F · 每层均可走入 416 同款四人间，南端走楼梯上下楼）', 3.4);
  }
  function exitDormRooms(silent) {
    if (!inDormRooms) return;
    if (player.state.sitting) player.standUp();
    const prev = dormRooms.exit();
    inDormRooms = false;
    if (labelsEl) labelsEl.style.display = '';
    if (!silent && prev) {
      cam.x = prev.returnX;
      cam.z = prev.returnZ;
      cam.y = world.walkHeightAt(prev.returnX, prev.returnZ) + player.eyeHeight();
      cam.yaw = prev.returnYaw;
      cam.pitch = 0.0;
      cam.roll = 0;
      vy = 0; onGround = true;
      audio.playMount(false);
      ui.showToast('已走出 ' + prev.buildingName + ' 返回室外校园', 2.0);
    }
  }
  const labelsEl = document.getElementById('labels');
  function enterDorm416() {
    if (mode === 'bike') dismountBike();
    if (mode === 'bus') exitBus(true);
    if (mode === 'drone') mode = 'walk';
    inDorm416 = true;
    preDorm416ViewMode = player.state.viewMode;
    player.state.viewMode = 'first';
    player.state.viewBlend = 0.0;
    cam.x = dorm416.spawn.x;
    cam.y = dorm416.spawn.y;
    cam.z = dorm416.spawn.z;
    cam.yaw = dorm416.spawn.yaw;
    cam.pitch = dorm416.spawn.pitch;
    cam.roll = 0;
    vy = 0; onGround = true;
    if (labelsEl) labelsEl.style.display = 'none';
    audio.playMount(true);
    ui.showToast('✨ 已进入四岭十栋 4F 秘密走廊（第一人称沉浸模式）', 3.0);
  }
  function exitDorm416(silent) {
    inDorm416 = false;
    player.state.viewMode = preDorm416ViewMode || 'third';
    if (labelsEl) labelsEl.style.display = '';
    if (!silent) {
      const e = dorm416.entryInfo;
      cam.x = e.returnX;
      cam.z = e.returnZ;
      cam.y = world.walkHeightAt(e.returnX, e.returnZ) + player.eyeHeight();
      cam.yaw = e.returnYaw;
      cam.pitch = 0.0;
      cam.roll = 0;
      vy = 0; onGround = true;
      audio.playMount(false);
      ui.showToast('已返回四岭十栋后面（室外）', 2.0);
    }
  }
  function enterClassroom(roomId, portalObj) {
    if (inDorm416) exitDorm416(true);
    if (mode === 'bike') dismountBike();
    if (mode === 'bus') exitBus(true);
    if (mode === 'drone') { mode = 'walk'; droneOrbit = false; droneLerp = null; if (typeof syncDroneHudUI === 'function') syncDroneHudUI(); }
    if (player.state.personalScooterOn) player.state.personalScooterOn = false;
    const room = classrooms.enterRoom(roomId, portalObj);
    if (!room) return;
    const fy = room.floorHeightAt(room.spawn.x, room.spawn.z);
    cam.x = room.spawn.x;
    cam.z = room.spawn.z;
    cam.y = fy + player.eyeHeight();
    cam.yaw = room.spawn.yaw;
    cam.pitch = room.spawn.pitch;
    cam.roll = 0;
    vy = 0; onGround = true;
    player.state.x = cam.x;
    player.state.y = fy;
    player.state.z = cam.z;
    player.state.yaw = cam.yaw;
    player.state.bodyYaw = cam.yaw;
    player.state.moveYaw = cam.yaw;
    if (labelsEl) labelsEl.style.display = 'none';
    audio.playMount(true);
    ui.showToast('🏫 已进入 ' + room.name + '（按 E 互动 · 按 L 切换实验室 · 门口按 E 返回室外）', 3.2);
  }
  function exitClassroom(silent) {
    if (!classrooms.activeRoomId) return;
    const prev = classrooms.exitRoom();
    if (labelsEl) labelsEl.style.display = '';
    if (!silent && prev) {
      cam.x = prev.returnX;
      cam.z = prev.returnZ;
      cam.y = world.walkHeightAt(prev.returnX, prev.returnZ) + player.eyeHeight();
      cam.yaw = prev.returnYaw;
      cam.pitch = 0.0;
      cam.roll = 0;
      vy = 0; onGround = true;
      audio.playMount(false);
      ui.showToast('已返回室外校园 · ' + prev.title, 2.0);
    }
  }
  let inTimeCapsule = false;
  let preTimeCapsuleViewMode = 'third';
  function enterTimeCapsule() {
    if (inDorm416) exitDorm416(true);
    if (classrooms.activeRoomId) exitClassroom(true);
    if (mode === 'bike') dismountBike();
    if (mode === 'bus') exitBus(true);
    if (mode === 'drone') mode = 'walk';
    inTimeCapsule = true;
    if (timeCapsule.ensureLoaded) timeCapsule.ensureLoaded();
    preTimeCapsuleViewMode = player.state.viewMode;
    player.state.viewMode = 'first';
    player.state.viewBlend = 0.0;
    cam.x = timeCapsule.spawn.x;
    cam.y = timeCapsule.spawn.y;
    cam.z = timeCapsule.spawn.z;
    cam.yaw = timeCapsule.spawn.yaw;
    cam.pitch = timeCapsule.spawn.pitch;
    cam.roll = 0;
    vy = 0; onGround = true;
    if (labelsEl) labelsEl.style.display = 'none';
    audio.playEasterEgg();
    ui.showToast('✨ 穿越进【时光隧道】！沿星光长廊漫步浏览 44 张高清时光胶囊记忆集（两头按 E 返回）', 4.0);
  }
  function exitTimeCapsule(silent) {
    if (!inTimeCapsule) return;
    inTimeCapsule = false;
    player.state.viewMode = preTimeCapsuleViewMode || 'third';
    if (labelsEl) labelsEl.style.display = '';
    if (!silent) {
      const e = timeCapsule.entryInfo;
      cam.x = e.returnX;
      cam.z = e.returnZ;
      cam.y = world.walkHeightAt(e.returnX, e.returnZ) + player.eyeHeight();
      cam.yaw = e.returnYaw;
      cam.pitch = 0.0;
      cam.roll = 0;
      vy = 0; onGround = true;
      audio.playMount(false);
      ui.showToast('🌸 已回到紫荆树影下', 2.0);
    }
  }
  function exitAnyInterior() {
    if (inDorm416) exitDorm416(true);
    if (inTimeCapsule) exitTimeCapsule(true);
    if (classrooms.activeRoomId) exitClassroom(true);
  }
  function syncCamFromPlayer() {
    cam.x = player.state.x;
    cam.z = player.state.z;
    cam.y = player.state.y + player.eyeHeight();
    cam.yaw = player.state.yaw;
    cam.pitch = player.state.pitch;
    vy = 0; onGround = true;
  }
  let activeBike = null;
  let activeBus = null;
  let bikeSpeed = 0, slopePct = 0;
  let wheelie = false, wheelieTime = 0, bestWheelie = 0;
  let timeOfDay = 16.35; // 默认 16:21 温暖立体侧光午后（建筑立柱与山坡光影最有层次）
  let autoTime = false;
  let raining = false;
  let rainLevel = 0;
  let mistMode = false, mistLevel = 0;
  let superSunsetMode = false, superSunsetLevel = 0;
  // 四季状态：0=春(复苏) 1=夏(草地旺盛，默认) 2=秋(凋零) 3=冬(少许疏草)
  const SEASON_META = [
    { name: '春', toast: '🌸 春季 · 草木复苏，嫩芽萌发与洋紫荆绽放' },
    { name: '夏', toast: '🌿 夏季 · 绿茵旺盛，枝繁叶茂草木葱茏' },
    { name: '秋', toast: '🍂 秋季 · 秋意渐浓，草木金黄凋零' },
    { name: '冬', toast: '❄️ 冬季 · 寒风微凉，草地仅留少许残绿' }
  ];
  let seasonIdx = 0;
  const seasonW = new Float32Array([1, 0, 0, 0]);
  function setSeason(idx, silent) {
    seasonIdx = ((idx % 4) + 4) % 4;
    if (!silent) ui.showToast(SEASON_META[seasonIdx].toast, 2.2);
  }
  const keys = Object.create(null);

  const ui = window.XSH.createUI(world, terrain, scene.meta, {
    setTime(h, rainFlag, mood) {
      timeOfDay = h; autoTime = false;
      if (rainFlag === '1') raining = true;
      else if (rainFlag === '0') raining = false;
      mistMode = (mood === 'mist');
      superSunsetMode = (mood === 'supersunset');
      if (mistMode) {
        ui.showToast('🌫️ 切换至【清晨迷雾】06:24 · 山谷晨雾缭绕与柔金晨光束', 2.4);
      } else if (superSunsetMode) {
        ui.showToast('🔥 切换至【超级晚霞】17:53 · 漫天炽红紫金火烧云与丁达尔夕阳', 2.4);
      } else {
        const lbl = Math.floor(h) + ':' + String(Math.round((h % 1) * 60)).padStart(2, '0') + (raining ? ' 雨天' : '');
        ui.showToast('已切换至 ' + lbl, 1.8);
      }
    },
    setSeason(idx) { setSeason(idx, false); },
    toggleRain() {
      raining = !raining;
      ui.showToast(raining ? '🌧️ 细雨降临南宁数字科技学院校园' : '☀️ 雨过天晴', 2.2);
    },
    toggleDrone() { toggleDroneMode(); },
    summonBike() { summonOrToggleBike(); },
    boardBus() { toggleBusRide(); },
    toggleMute() { return audio.toggleMute(); },
    teleport(x, z, yaw) {
      exitAnyInterior();
      if (mode === 'bus') exitBus(true);
      if (mode === 'drone') { mode = 'walk'; droneOrbit = false; droneLerp = null; cam.roll = 0; vy = 0; onGround = true; if (typeof syncDroneHudUI === 'function') syncDroneHudUI(); }
      player.startLerpTeleport(x, z, yaw, 0.8);
      if (activeBike) { activeBike.x = x; activeBike.z = z; if (yaw !== undefined) activeBike.yaw = yaw; bikeSpeed = 0; }
    },
    onMapOpen() { ui.openMapWithCam(cam); }
  });

  // 阿萨姆场景已默认隐藏（仅保留底层能力与隐藏调试开关 window.__setAssam）
  let assamMode = false;
  const btnAssam = document.getElementById('btn-assam');
  if (btnAssam) {
    btnAssam.addEventListener('click', () => {
      audio.unlock();
      assamMode = !assamMode;
      if (assamMode) {
        raining = true;
        timeOfDay = 15.2;
        autoTime = false;
        exitAnyInterior();
        if (mode === 'bus') exitBus(true);
        if (world.assamSpot) {
          player.startLerpTeleport(world.assamSpot.x, world.assamSpot.z, world.assamSpot.yaw, 0.85, () => syncCamFromPlayer());
          if (activeBike) { activeBike.x = world.assamSpot.x; activeBike.z = world.assamSpot.z; activeBike.yaw = world.assamSpot.yaw; bikeSpeed = 0; }
        }
        btnAssam.classList.add('active');
      } else {
        raining = false;
        btnAssam.classList.remove('active');
      }
    });
  }
  window.__setAssam = on => { assamMode = !!on; if (assamMode) raining = true; };

  // 实验室快捷导览弹窗（综合楼吉美 4 间 + 六教实验楼吉芯 4 间，一键直达或室内互切！）
  const labsModal = document.getElementById('labs-modal');
  const labsBody = document.getElementById('labs-modal-body');
  const btnLabs = document.getElementById('btn-labs');
  const btnLabsClose = document.getElementById('btn-labs-close');
  function isLabsOpen() { return !!(labsModal && labsModal.style.display === 'flex'); }
  function closeLabsModal() { if (labsModal) labsModal.style.display = 'none'; }
  function openLabsModal() {
    if (!labsModal || !labsBody) return;
    if (document.pointerLockElement) document.exitPointerLock();
    if (ui.isMapOpen()) ui.toggleMap(false);
    labsBody.innerHTML = '';
    for (const grp of (classrooms.labDirectory || [])) {
      const h = document.createElement('div');
      h.className = 'labs-grp-title';
      h.textContent = grp.group;
      labsBody.appendChild(h);
      const grid = document.createElement('div');
      grid.className = 'labs-grid';
      for (const it of grp.items) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'lab-card-btn' + (classrooms.activeRoomId === it.roomId ? ' active' : '');
        b.innerHTML = '<div class="lc-name">' + it.label + '</div><div class="lc-sub">' + it.sub + '</div>';
        b.addEventListener('click', () => {
          closeLabsModal();
          if (inDorm416) exitDorm416(true);
          if (inTimeCapsule) exitTimeCapsule(true);
          if (classrooms.activeRoomId) classrooms.exitRoom();
          const pt = classrooms.portals.find(p => p.roomId === it.roomId);
          enterClassroom(it.roomId, pt);
        });
        grid.appendChild(b);
      }
      labsBody.appendChild(grid);
    }
    labsModal.style.display = 'flex';
  }
  if (btnLabs) btnLabs.addEventListener('click', e => { e.stopPropagation(); audio.unlock(); openLabsModal(); });
  if (btnLabsClose) btnLabsClose.addEventListener('click', closeLabsModal);
  if (labsModal) labsModal.addEventListener('click', e => { if (e.target === labsModal) closeLabsModal(); });

  // 独立玩法模块：核心任务与学分商店 + 完全独立的彩蛋系统 + 开局双模式与剧本状态机
  const gameplay = window.XSH.createGameplay(world, player, audio, ui, {
    exitInteriorIfAny: exitAnyInterior,
    syncCamFromPlayer,
    isFreeMode: () => modeManager && modeManager.mode === 'FREE',
    setAtmosphere(h, label) {
      timeOfDay = h; autoTime = false; raining = false;
      ui.showToast('🌤️ 已切换氛围：' + label, 1.8);
    },
    onAfterTeleport() { syncCamFromPlayer(); }
  });
  const easterEggs = window.XSH.createEasterEggSystem(world, audio);
  const modeManager = window.XSH.createGameModeManager(world, player, gameplay, audio, ui, {
    exitInteriorIfAny: exitAnyInterior,
    syncCamFromPlayer,
    getHour: () => timeOfDay,
    setHour: h => { timeOfDay = h; autoTime = false; },
    setRain: r => { raining = !!r; }
  });

  ui.setLoading('正在构建七坡林场真实 3D 山坡地形...');
  ui.refreshCheckins(cam);

  /* ---------------- 缓冲区（含 3D 地形网格 + 16-bit 高度贴图） ---------------- */
  let buildingBuf = gl.createBuffer();
  let grassBuf = gl.createBuffer();
  let aoBuf = gl.createBuffer();
  let lightBuf = gl.createBuffer();
  let groundBuf = gl.createBuffer();
  const skyBuf = gl.createBuffer();
  const dynBuf = gl.createBuffer();
  const assamBuf = gl.createBuffer();
  const beaconRingBuf = gl.createBuffer();
  let assamCount = 0;
  let dynScratch = new Float32Array(32768);
  let dynCap = 0;
  let ringScratch = new Float32Array(8192);
  let ringCap = 0;

  gl.bindBuffer(gl.ARRAY_BUFFER, skyBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);

  const terrainMesh = terrain.buildMeshVerts();
  const groundVertCount = terrainMesh.length / STRIDE;
  gl.deleteBuffer(groundBuf);
  groundBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, groundBuf);
  gl.bufferData(gl.ARRAY_BUFFER, terrainMesh, gl.STATIC_DRAW);

  const heightTex = terrain.uploadHeightTexture(gl);

  let buildingCount = 0, grassCount = 0, aoCount = 0, lightCount = 0;
  // 角色/电驴实时脚底接触阴影缓冲（彻底消除背阴面/斑马线上角色浮空感！）
  const playerShadowBuf = gl.createBuffer();
  const playerShadowData = new Float32Array(12 * 9 * 7); // 12段 × (中心1三角+外环2三角=9顶点) × 7浮点
  function buildPlayerContactShadow(px, py, pz, yaw, isRiding) {
    const gy = world.walkHeightAt(px, pz, py);
    const airH = Math.max(0, py - gy);
    const fade = clamp(1.0 - airH * 0.38, 0.12, 1.0);
    const rx = (isRiding ? 0.56 : 0.44) * (1.0 + airH * 0.18);
    const rz = (isRiding ? 1.08 : 0.44) * (1.0 + airH * 0.18);
    const rxIn = rx * 0.52, rzIn = rz * 0.52;
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    const a0 = (isRiding ? 0.58 : 0.54) * fade;
    const a1 = a0 * 0.42;
    const sr = 0.03, sg = 0.05, sb = 0.09;
    const yC = gy + 0.036;
    let k = 0;
    const segs = 12;
    const put = (x, y, z, a) => {
      playerShadowData[k++] = x; playerShadowData[k++] = y; playerShadowData[k++] = z;
      playerShadowData[k++] = sr; playerShadowData[k++] = sg; playerShadowData[k++] = sb; playerShadowData[k++] = a;
    };
    const pt = (lx, lz) => {
      const wx = px + lx * cy - lz * sy;
      const wz = pz + lx * sy + lz * cy;
      return [wx, world.walkHeightAt(wx, wz, py) + 0.036, wz];
    };
    for (let i = 0; i < segs; i++) {
      const t0 = (i / segs) * Math.PI * 2;
      const t1 = ((i + 1) / segs) * Math.PI * 2;
      const c0 = Math.cos(t0), s0 = Math.sin(t0);
      const c1 = Math.cos(t1), s1 = Math.sin(t1);
      const p0i = pt(c0 * rxIn, s0 * rzIn);
      const p1i = pt(c1 * rxIn, s1 * rzIn);
      const p0o = pt(c0 * rx, s0 * rz);
      const p1o = pt(c1 * rx, s1 * rz);
      // 内圈扇形
      put(px, yC, pz, a0); put(p0i[0], p0i[1], p0i[2], a1); put(p1i[0], p1i[1], p1i[2], a1);
      // 外圈柔和渐变环
      put(p0i[0], p0i[1], p0i[2], a1); put(p0o[0], p0o[1], p0o[2], 0.0); put(p1o[0], p1o[1], p1o[2], 0.0);
      put(p0i[0], p0i[1], p0i[2], a1); put(p1o[0], p1o[1], p1o[2], 0.0); put(p1i[0], p1i[1], p1i[2], a1);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, playerShadowBuf);
    gl.bufferData(gl.ARRAY_BUFFER, playerShadowData, gl.DYNAMIC_DRAW);
    return segs * 9;
  }

  function uploadStaticBuffers(releaseCpuArrays) {
    gl.deleteBuffer(buildingBuf);
    buildingBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buildingBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(world.verts), gl.STATIC_DRAW);
    buildingCount = world.verts.length / STRIDE;

    gl.deleteBuffer(grassBuf);
    grassBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, grassBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(world.grassVerts || []), gl.STATIC_DRAW);
    grassCount = (world.grassVerts ? world.grassVerts.length : 0) / STRIDE;

    gl.deleteBuffer(aoBuf);
    aoBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, aoBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(world.aoVerts), gl.STATIC_DRAW);
    aoCount = world.aoVerts.length / 7;

    gl.deleteBuffer(lightBuf);
    lightBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, lightBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(world.lightVerts), gl.STATIC_DRAW);
    lightCount = world.lightVerts.length / 7;

    if (world.assamStreamVerts && world.assamStreamVerts.length > 0) {
      gl.bindBuffer(gl.ARRAY_BUFFER, assamBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(world.assamStreamVerts), gl.STATIC_DRAW);
      assamCount = world.assamStreamVerts.length / STRIDE;
    }

    window.__stats = { floats: buildingCount * STRIDE, verts: buildingCount, grassVerts: grassCount, groundVerts: groundVertCount };
    window.__triCount = (buildingCount + grassCount + groundVertCount) / 3;

    // 最终上传到 GPU 后立即释放庞大的 CPU 临时顶点数组，立省 100MB+ 内存，彻底杜绝长时间游玩闪退！
    if (releaseCpuArrays) {
      world.verts.length = 0;
      if (world.grassVerts) world.grassVerts.length = 0;
      world.aoVerts.length = 0;
      world.lightVerts.length = 0;
      if (world.assamStreamVerts) world.assamStreamVerts.length = 0;
    }
  }
  uploadStaticBuffers();

  /* ---------------- 卫星纹理与山林撒树 ---------------- */
  // 方案B：256×256 无缝循环 PBR 微细节法线/肌理贴图（R=矿物/叶簇中高频颗粒, G=自然风化斑驳, B=细锐微孔与碎叶噪点）
  function createSeamlessDetailTex(size) {
    const hash2 = (ix, iy, seed) => {
      let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
      n = (n ^ (n >>> 13)) * 1274126177;
      return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
    };
    const tileNoise = (u, v, period, seed) => {
      const fx = u * period, fy = v * period;
      const x0 = Math.floor(fx), y0 = Math.floor(fy);
      const tx = fx - x0, ty = fy - y0;
      const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
      const ix0 = ((x0 % period) + period) % period;
      const iy0 = ((y0 % period) + period) % period;
      const ix1 = (ix0 + 1) % period;
      const iy1 = (iy0 + 1) % period;
      const a = hash2(ix0, iy0, seed), b = hash2(ix1, iy0, seed);
      const c = hash2(ix0, iy1, seed), d = hash2(ix1, iy1, seed);
      return (a + (b - a) * sx) + ((c + (d - c) * sx) - (a + (b - a) * sx)) * sy;
    };
    const data = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        // R: 叶簇/石材中频团块 + 细颗粒（兼顾树冠镂空斑驳与石面质感）
        const r = tileNoise(u, v, 8, 11) * 0.45 + tileNoise(u, v, 16, 23) * 0.35 + tileNoise(u, v, 32, 37) * 0.20;
        // G: 低中频自然风化/潮湿斑驳（墙面、路面、草坪色调起伏）
        const g = tileNoise(u, v, 4, 53) * 0.55 + tileNoise(u, v, 12, 71) * 0.30 + tileNoise(u, v, 24, 89) * 0.15;
        // B: 高频细锐微肌理（碎叶孔隙、柏油石子、细砂壁面）
        const b = tileNoise(u, v, 24, 101) * 0.40 + tileNoise(u, v, 48, 131) * 0.38 + tileNoise(u, v, 96, 157) * 0.22;
        const idx = (y * size + x) * 4;
        data[idx] = Math.max(0, Math.min(255, Math.round(r * 255)));
        data[idx + 1] = Math.max(0, Math.min(255, Math.round(g * 255)));
        data[idx + 2] = Math.max(0, Math.min(255, Math.round(b * 255)));
        data[idx + 3] = 255;
      }
    }
    const dt = gl.createTexture();
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, dt);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.activeTexture(gl.TEXTURE0);
    return dt;
  }
  const detailTex = createSeamlessDetailTex(256);

  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([88, 108, 78, 255]));

  const img = new Image();
  img.onload = () => {
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    if (aniso) {
      const maxA = gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT);
      gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(16, maxA));
      window.__aniso = maxA;
    }
    window.__texReady = true;
    ui.setGroundImage(img);
    ui.setLoading('正在生成七坡林场山林树木...');
    plantTrees();
    ui.setLoading('准备就绪', true);
  };
  img.onerror = () => {
    ui.setLoading('底图加载失败，以纯几何模式运行', true);
    S('uploaded');
  };
  img.src = 'data/ground.jpg';

  function plantTrees() {
    S('trees');
    const cv = document.createElement('canvas');
    const scale = 0.5;
    cv.width = Math.floor(img.naturalWidth * scale);
    cv.height = Math.floor(img.naturalHeight * scale);
    const ctx = cv.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, cv.width, cv.height);
    let data;
    try { data = ctx.getImageData(0, 0, cv.width, cv.height).data; }
    catch (e) { S('trees-nopixels'); return; }

    const iw = cv.width, ih = cv.height;
    function sampleRGB(x, z) {
      const u = clamp((x + hw) / Wm, 0, 0.9999);
      const v = clamp((z + hh) / Hm, 0, 0.9999);
      const ix = Math.floor(u * iw), iy = Math.floor(v * ih);
      const o = (iy * iw + ix) * 4;
      return [data[o], data[o + 1], data[o + 2]];
    }
    function greenAt(x, z) {
      const [r, g, b] = sampleRGB(x, z);
      const bright = (r + g + b) / 3;
      return g > r + 5 && g > b + 11 && bright < 120 && bright > 20;
    }
    // 识别校园及周边光秃秃的黄土/褐土/干草裸地（用于补种草丛、灌木与山坡绿化树）
    function bareEarthAt(x, z) {
      const [r, g, b] = sampleRGB(x, z);
      const bright = (r + g + b) / 3;
      const warm = 0.5 * (r + g) - b;
      return warm > 8 && (r - g) < 42 && bright > 36 && bright < 234;
    }
    function isBlockedForFoliage(x, z, bldgPad, roadPad2) {
      if (world.inAnyBuilding(x, z, bldgPad)) return true;
      if (Math.hypot(x - world.spawn.x, z - world.spawn.z) < 20) return true;
      // 避开田径场 + 东侧篮球场 + 观赛阶梯 + 后排羽毛球场
      const srx = x - 11.5, srz = z + 73.3;
      const slx = srx * 0.878 + srz * 0.478, slz = srx * (-0.478) + srz * 0.878;
      if (slx > -52 && slx < 104 && Math.abs(slz) < 88) return true;
      if (Math.hypot(x - 66, z + 42) < 42) return true;
      // 避开吉芯/吉思三联蓝绿球场、四岭羽毛球场、停车场、生态水塘
      if (Math.hypot(x + 127, z - 43) < 28) return true;
      if (Math.hypot(x - 602, z - 146) < 16 || Math.hypot(x - 537, z - 124) < 16) return true;
      if (Math.hypot(x + 136, z + 42) < 22 || Math.hypot(x - 54, z + 174) < 18 || Math.hypot(x + 494, z + 44) < 22) return true;
      if (Math.hypot(x + 420, z - 284) < 20 || Math.hypot(x - 278, z - 68) < 16) return true;
      // 避开图书馆左右两侧步行楼梯走廊与中轴礼仪走廊及一号校门外广场
      if (Math.hypot(x - 91, z + 159) < 16 || Math.hypot(x - 208, z + 216) < 18) return true;
      const axDx = x - 151.85, axDz = z + 179.20;
      const axD = axDx * (-0.494) + axDz * (-0.869);
      const axLat = Math.abs(axDx * 0.869 + axDz * (-0.494));
      if (axD > -10 && axD < 325 && axLat < 26) return true;
      if (Math.hypot(x - 7, z - 268) < 20) return true;
      const roads = world.allRoads || [];
      for (let ri = 0; ri < roads.length; ri++) {
        const rpts = roads[ri].pts;
        const pad2 = (roads[ri].type === 'redtrail' || roads[ri].type === 'footpath') ? Math.min(roadPad2, 18) : roadPad2;
        for (let pi = 0; pi < rpts.length - 1; pi++) {
          const ax = rpts[pi][0], az = rpts[pi][1];
          const ex = rpts[pi + 1][0] - ax, ez = rpts[pi + 1][1] - az;
          const L2 = ex * ex + ez * ez || 1;
          const t = clamp(((x - ax) * ex + (z - az) * ez) / L2, 0, 1);
          const dx = x - (ax + ex * t), dz = z - (az + ez * t);
          if (dx * dx + dz * dz < pad2) return true;
        }
      }
      for (const lm of world.landmarks) {
        if (Math.hypot(x - lm.x, z - lm.z) < 8) return true;
      }
      return false;
    }

    let seed = 20261128;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

    let tries = 0, planted = 0;
    const target = 1550;
    while (planted < target && tries < 52000) {
      tries++;
      const x = (rnd() * 2 - 1) * (hw - 16);
      const z = (rnd() * 2 - 1) * (hh - 16);
      if (!greenAt(x, z)) continue;
      if (isBlockedForFoliage(x, z, 4.2, 64)) continue;
      world.addTreeGeom(x, z, 0.80 + rnd() * 0.72, rnd);
      planted++;
    }

    // 2) 校园原裸土山坡与空地绿化补植：乔木 + 观赏灌木 + 3D 成簇草坪草丛
    const inCampus = (x, z) => world.campusBoundary && world.inPoly(x, z, world.campusBoundary);
    let extraTrees = 0, extraShrubs = 0, grassTufts = 0;
    for (let t = 0; t < 24000 && extraTrees < 300; t++) {
      const x = -610 + rnd() * 1500;
      const z = -560 + rnd() * 1020;
      if (!inCampus(x, z)) continue;
      if (!bareEarthAt(x, z)) continue;
      if (isBlockedForFoliage(x, z, 5.2, 64)) continue;
      world.addTreeGeom(x, z, 0.72 + rnd() * 0.58, rnd);
      extraTrees++;
    }
    for (let t = 0; t < 26000 && extraShrubs < 340; t++) {
      const x = -610 + rnd() * 1500;
      const z = -560 + rnd() * 1020;
      if (!inCampus(x, z)) continue;
      if (!bareEarthAt(x, z) && !greenAt(x, z)) continue;
      if (isBlockedForFoliage(x, z, 3.4, 28)) continue;
      world.addLawnShrub(x, z, 0.78 + rnd() * 0.55, rnd);
      extraShrubs++;
    }
    // 3D 草簇成片自然散播（每簇 3-4 小丛，覆盖裸土改绿坡地与校园草坪）
    for (let t = 0; t < 48000 && grassTufts < 3200; t++) {
      const cx = -610 + rnd() * 1500;
      const cz = -560 + rnd() * 1020;
      if (!inCampus(cx, cz)) continue;
      if (!bareEarthAt(cx, cz) && !greenAt(cx, cz)) continue;
      if (isBlockedForFoliage(cx, cz, 2.2, 22)) continue;
      const clusterN = 3 + Math.floor(rnd() * 3);
      for (let k = 0; k < clusterN && grassTufts < 3200; k++) {
        const ox = cx + (rnd() - 0.5) * 4.2;
        const oz = cz + (rnd() - 0.5) * 4.2;
        if (world.inAnyBuilding(ox, oz, 1.8)) continue;
        world.addGrassTuft(ox, oz, 0.90 + rnd() * 0.78, rnd);
        grassTufts++;
      }
    }
    S('trees:' + (planted + extraTrees) + ':grass:' + grassTufts);
    cv.width = 0; cv.height = 0; // 释放撒树临时离屏画布内存
    uploadStaticBuffers(true);
    S('uploaded');
  }

  /* ---------------- 圆形-多边形平滑防穿墙碰撞（建筑 + 校门门墩/围墙/景石/驿站全覆盖） ---------------- */
  function resolve(x, z, radius) {
    const R = radius || 0.65;
    const lists = [world.colliders, world.solidColliders || []];
    for (let iter = 0; iter < 5; iter++) {
      let moved = false;
      for (let li = 0; li < lists.length; li++) {
        const list = lists[li];
        for (let bi = 0; bi < list.length; bi++) {
          const b = list[bi];
          if (b.noBlock) continue;
          if (x < b.minx - R - 0.5 || x > b.maxx + R + 0.5 || z < b.minz - R - 0.5 || z > b.maxz + R + 0.5) continue;
          const inside = world.inPoly(x, z, b.ring);
          let bd2 = 1e12, bx = x, bz = z;
          for (let i = 0; i < b.ring.length; i++) {
            const a = b.ring[i], c = b.ring[(i + 1) % b.ring.length];
            const ex = c[0] - a[0], ez = c[1] - a[1];
            const L2 = ex * ex + ez * ez || 1;
            const t = clamp(((x - a[0]) * ex + (z - a[1]) * ez) / L2, 0, 1);
            const px = a[0] + ex * t, pz = a[1] + ez * t;
            const d2 = (px - x) * (px - x) + (pz - z) * (pz - z);
            if (d2 < bd2) { bd2 = d2; bx = px; bz = pz; }
          }
          const dist = Math.sqrt(bd2);
          if (inside) {
            let dx = bx - x, dz = bz - z;
            const dl = Math.hypot(dx, dz) || 1;
            x = bx + (dx / dl) * (R + 0.10);
            z = bz + (dz / dl) * (R + 0.10);
            moved = true;
          } else if (dist < R) {
            let dx = x - bx, dz = z - bz;
            const dl = Math.hypot(dx, dz) || 1;
            x = bx + (dx / dl) * R;
            z = bz + (dz / dl) * R;
            moved = true;
          }
        }
      }
      if (!moved) break;
    }
    x = clamp(x, -hw + 8, hw - 8);
    z = clamp(z, -hh + 2, hh - 8);
    return [x, z];
  }

  /* ---------------- 玩法切换：电单车 / 校园摆渡车 / 无人机 / 打卡 ---------------- */
  function findNearestBike(maxD) {
    let best = null, bd = maxD || 5.2;
    for (const bk of world.bikes) {
      const d = Math.hypot(bk.x - cam.x, bk.z - cam.z);
      if (d < bd) { bd = d; best = bk; }
    }
    return best;
  }

  function findNearestBus(maxD) {
    let best = null, bd = maxD || 8.0;
    for (const bus of world.buses) {
      const d = Math.hypot(bus.x - cam.x, bus.z - cam.z);
      if (d < bd) { bd = d; best = bus; }
    }
    return best;
  }

  function findNearestCat(maxD) {
    let best = null, bd = maxD || 4.8;
    for (const cat of world.cats) {
      const d = Math.hypot(cat.x - cam.x, cat.z - cam.z);
      if (d < bd) { bd = d; best = cat; }
    }
    return best;
  }

  let pendingScanBike = null;
  const bikeScanModal = document.getElementById('bike-scan-modal');
  const bikeScanTitle = document.getElementById('bike-scan-title');
  const bikeScanSub = document.getElementById('bike-scan-sub');
  const bikeScanFee = document.getElementById('bike-scan-fee');
  const btnBikeScanConfirm = document.getElementById('btn-bike-scan-confirm');
  const btnBikeScanClose = document.getElementById('btn-bike-scan-close');

  function isBikeScanOpen() {
    return !!(bikeScanModal && bikeScanModal.style.display === 'flex');
  }

  function closeBikeScanModal() {
    pendingScanBike = null;
    if (bikeScanModal) bikeScanModal.style.display = 'none';
  }

  function openBikeScanModal(bk) {
    if (!bikeScanModal) { mountBike(bk); return; }
    pendingScanBike = bk;
    if (document.pointerLockElement) document.exitPointerLock();
    const isStory = modeManager.mode === 'STORY';
    const cost = bk.scanCost || 1;
    const curCredits = gameplay.state.credits || 0;
    if (bikeScanTitle) bikeScanTitle.textContent = bk.label;
    if (bikeScanSub) bikeScanSub.textContent = (bk.ridge || '校园停车点') + ' · 车牌 ' + (bk.plateNo || 'XSH');
    if (bikeScanFee) {
      if (isStory) {
        if (curCredits >= cost) {
          bikeScanFee.innerHTML = '🎓 <b style="color:#fbbf24">剧情模式</b>：扫码解锁需消耗 <b style="color:#fbbf24">' + cost + ' 学分</b><br><span style="color:#94a3b8;font-size:12px">当前学分：' + curCredits + ' 学分（解锁后该车本次免重复扣分）</span>';
        } else {
          bikeScanFee.innerHTML = '⚠️ <b style="color:#f87171">剧情模式学分不足</b>：需要 <b style="color:#fbbf24">' + cost + ' 学分</b>（当前 ' + curCredits + ' 学分）<br><span style="color:#94a3b8;font-size:12px">先去光明顶早读、打卡光柱或完成任务赚学分吧！</span>';
        }
      } else {
        bikeScanFee.innerHTML = '✨ <b style="color:#34d399">自由探索模式</b>：校园共享车 <b style="color:#34d399">免费扫码骑行</b><br><span style="color:#94a3b8;font-size:12px">切换到「剧情模式」时扫码将消耗 1 学分</span>';
      }
    }
    if (btnBikeScanConfirm) {
      if (isStory && curCredits < cost) {
        btnBikeScanConfirm.textContent = '学分不足（需 ' + cost + ' 学分）';
        btnBikeScanConfirm.style.opacity = '0.55';
      } else if (isStory) {
        btnBikeScanConfirm.textContent = '📱 确认支付 ' + cost + ' 学分扫码开锁 (Enter)';
        btnBikeScanConfirm.style.opacity = '1';
      } else {
        btnBikeScanConfirm.textContent = '📱 确认免费扫码开锁 (Enter)';
        btnBikeScanConfirm.style.opacity = '1';
      }
    }
    bikeScanModal.style.display = 'flex';
  }

  function confirmBikeScan() {
    if (!pendingScanBike) return;
    const bk = pendingScanBike;
    const isStory = modeManager.mode === 'STORY';
    const cost = bk.scanCost || 1;
    if (isStory) {
      if (!gameplay.spendCredits(cost, '扫码解锁 ' + bk.label)) {
        audio.playFail();
        ui.showToast('🎓 剧情模式扫码需要 ' + cost + ' 学分！先去打卡/早读赚学分吧', 2.8);
        return;
      }
      bk.unlockedStory = true;
    } else {
      bk.unlockedFree = true;
    }
    closeBikeScanModal();
    mountBike(bk);
  }

  if (btnBikeScanClose) btnBikeScanClose.addEventListener('click', closeBikeScanModal);
  if (btnBikeScanConfirm) btnBikeScanConfirm.addEventListener('click', confirmBikeScan);
  if (bikeScanModal) bikeScanModal.addEventListener('click', e => { if (e.target === bikeScanModal) closeBikeScanModal(); });

  function isBikeUnlockedInCurrentMode(bk) {
    if (!bk || !bk.needScan) return true;
    return modeManager.mode === 'STORY' ? !!bk.unlockedStory : !!bk.unlockedFree;
  }

  function tryMountOrScanBike(bk) {
    if (!bk) return;
    if (!isBikeUnlockedInCurrentMode(bk)) {
      openBikeScanModal(bk);
    } else {
      mountBike(bk);
    }
  }

  function mountBike(bk) {
    if (mode === 'bus') exitBus(true);
    if (mode === 'drone') toggleDroneMode();
    player.cancelLerp();
    if (player.state.sitting) player.standUp();
    if (player.state.personalScooterOn) player.state.personalScooterOn = false;
    activeBike = bk;
    mode = 'bike';
    const gy = world.walkHeightAt(bk.x, bk.z);
    cam.x = bk.x; cam.z = bk.z;
    cam.y = gy + 1.48;
    cam.yaw = bk.yaw;
    player.state.x = bk.x; player.state.y = gy; player.state.z = bk.z;
    player.state.bodyYaw = bk.yaw;
    player.state.moveYaw = bk.yaw;
    player.state.rideYawOffset = 0;
    player.state.bikePitch = 0;
    cam.pitch = clamp(cam.pitch, -0.25, 0.35);
    bikeSpeed = 0; wheelie = false; wheelieTime = 0;
    audio.playMount(true);
    ui.showToast('🛵 扫码成功！已骑上 ' + bk.label + '（V 切换多视角 · 鼠标环绕 · 滚轮缩放 · Shift爬坡 · Space翘头）', 3.0);
  }

  function dismountBike() {
    if (!activeBike) return;
    const bk = activeBike;
    bk.pitch = 0; bk.roll = 0;
    bk._cachedY = undefined; // 重新采样停放位置真实地面高度，防浮空/沉地
    // 优先停在车身右侧 1.65m，若右侧有墙则自动落到左侧，避免下车卡进车身或墙体！
    let [nx, nz] = resolve(bk.x + Math.cos(cam.yaw) * 1.65, bk.z + Math.sin(cam.yaw) * 1.65, 0.7);
    if (Math.hypot(nx - bk.x, nz - bk.z) < 0.95) {
      [nx, nz] = resolve(bk.x - Math.cos(cam.yaw) * 1.65, bk.z - Math.sin(cam.yaw) * 1.65, 0.7);
    }
    const gy = world.walkHeightAt(nx, nz);
    activeBike = null;
    mode = 'walk';
    bikeSpeed = 0; wheelie = false; wheelieTime = 0;
    vy = 0; onGround = true;
    cam.x = nx; cam.z = nz; cam.y = gy + player.eyeHeight(); cam.roll = 0;
    player.state.x = nx; player.state.y = gy; player.state.z = nz;
    player.state.rideYawOffset = 0;
    player.state.bikePitch = 0;
    player.state.yaw = cam.yaw; player.state.bodyYaw = cam.yaw; player.state.moveYaw = cam.yaw;
    if (player.state.viewMode === 'cinematic') player.state.viewMode = 'third';
    audio.playMount(false);
    ui.showToast('已规范停放共享电单车', 1.8);
  }

  function summonOrToggleBike() {
    audio.unlock();
    if (inDorm416 || inTimeCapsule || classrooms.activeRoomId) { ui.showToast('室内不能骑电驴哦，先走出室外再骑吧', 2.0); return; }
    if (mode === 'bike') { dismountBike(); return; }
    if (mode === 'bus') exitBus(true);
    if (mode === 'drone') toggleDroneMode();
    let bk = findNearestBike(8);
    if (!bk) {
      bk = world.bikes[0];
      const [bx, bz] = resolve(cam.x + Math.sin(cam.yaw) * 2.2, cam.z - Math.cos(cam.yaw) * 2.2, 1.1);
      bk.x = bx; bk.z = bz; bk.yaw = cam.yaw;
    }
    tryMountOrScanBike(bk);
  }

  function boardBus(bus) {
    if (mode === 'bike') dismountBike();
    if (mode === 'drone') mode = 'walk';
    activeBus = bus;
    mode = 'bus';
    cam.yaw = bus.yaw;
    cam.pitch = 0.02;
    cam.roll = 0;
    audio.playBusBell();
    ui.showToast('🚌 已乘上 ' + bus.name + '（全校环线观光，按 E/G 随时下车）', 2.8);
  }

  function exitBus(silent) {
    if (!activeBus) return;
    const offX = Math.cos(activeBus.yaw) * 2.4;
    const offZ = Math.sin(activeBus.yaw) * 2.4;
    const [nx, nz] = resolve(activeBus.x + offX, activeBus.z + offZ, 0.7);
    cam.x = nx; cam.z = nz; cam.y = world.walkHeightAt(nx, nz) + player.eyeHeight();
    activeBus = null; mode = 'walk'; vy = 0; onGround = true;
    if (!silent) {
      audio.playBusBell();
      ui.showToast('已下校车摆渡车', 1.6);
    }
  }

  function toggleBusRide() {
    audio.unlock();
    if (inDorm416 || inTimeCapsule || classrooms.activeRoomId) { ui.showToast('在室内呢，先返回室外再乘摆渡车吧', 2.0); return; }
    if (mode === 'bus') { exitBus(false); return; }
    let best = world.buses[0], bd = 1e9;
    for (const b of world.buses) {
      const d = Math.hypot(b.x - cam.x, b.z - cam.z);
      if (d < bd) { bd = d; best = b; }
    }
    boardBus(best);
  }

  // 高清无人机航拍视角系统（5 大精选电影级机位 + 平滑阻尼飞行 + 滚轮变焦 + 环绕巡航！）
  const DRONE_PRESETS = [
    { name: '全景鸟瞰', px: -460, py: 148, pz: 360, tx: 40, ty: 12, tz: -110, fov: 60 },
    { name: '山脊蓄水塘', px: -595, py: 92, pz: 230, tx: -160, ty: 26, tz: 60, fov: 58 },
    { name: '中轴图书馆', px: 10, py: 82, pz: -430, tx: 148, ty: 16, tz: -182, fov: 56 },
    { name: '青春记忆馆', px: -55, py: 108, pz: 195, tx: 7, ty: 56, tz: 268, fov: 56 },
    { name: '田径场球场', px: -95, py: 104, pz: -155, tx: 35, ty: 6, tz: -55, fov: 62 }
  ];
  let droneTargetFov = 60;
  let droneVel = { x: 0, y: 0, z: 0 };
  let droneOrbit = false;
  let droneOrbitCenter = { x: 0, y: 18, z: -20, r: 340, h: 120, ang: 0 };
  let droneActivePreset = -1;
  let droneLerp = null;

  const droneHudEl = document.getElementById('drone-hud');
  const droneStatsEl = document.getElementById('drone-stats');
  const btnDroneOrbit = document.getElementById('btn-drone-orbit');
  const btnDroneExit = document.getElementById('btn-drone-exit');
  const dronePresetBtns = Array.from(document.querySelectorAll('[data-drone-preset]'));

  function syncDroneHudUI() {
    if (droneHudEl) droneHudEl.classList.toggle('show', mode === 'drone');
    if (btnDroneOrbit) btnDroneOrbit.classList.toggle('active', droneOrbit);
    dronePresetBtns.forEach(b => {
      b.classList.toggle('active', parseInt(b.dataset.dronePreset, 10) === droneActivePreset);
    });
  }

  function flyToDronePreset(idx, instant) {
    const p = DRONE_PRESETS[idx];
    if (!p) return;
    if (mode !== 'drone') toggleDroneMode();
    droneOrbit = false;
    droneActivePreset = idx;
    droneTargetFov = p.fov;
    const dx = p.tx - p.px, dy = p.ty - p.py, dz = p.tz - p.pz;
    const tyaw = Math.atan2(dx, -dz);
    const tpitch = Math.atan2(dy, Math.hypot(dx, dz));
    if (instant) {
      cam.x = p.px; cam.y = p.py; cam.z = p.pz;
      cam.yaw = tyaw; cam.pitch = tpitch;
      droneLerp = null;
    } else {
      droneLerp = {
        t: 0, dur: 0.95,
        sx: cam.x, sy: cam.y, sz: cam.z, syaw: cam.yaw, spitch: cam.pitch,
        ex: p.px, ey: p.py, ez: p.pz, eyaw: tyaw, epitch: tpitch
      };
    }
    droneVel.x = droneVel.y = droneVel.z = 0;
    syncDroneHudUI();
    ui.showToast('🛸 航拍机位：' + p.name + '（滚轮变焦 · WASD自由飞行）', 2.0);
  }
  dronePresetBtns.forEach(b => {
    b.addEventListener('click', e => {
      e.stopPropagation();
      audio.unlock();
      flyToDronePreset(parseInt(b.dataset.dronePreset, 10), false);
    });
  });
  if (btnDroneOrbit) {
    btnDroneOrbit.addEventListener('click', e => {
      e.stopPropagation();
      audio.unlock();
      if (mode !== 'drone') return;
      droneOrbit = !droneOrbit;
      droneLerp = null;
      if (droneOrbit) {
        const cx = 0, cz = -20;
        const r = clamp(Math.hypot(cam.x - cx, cam.z - cz), 90, 520);
        droneOrbitCenter = { x: cx, y: 14, z: cz, r, h: clamp(cam.y, 75, 220), ang: Math.atan2(cam.z - cz, cam.x - cx) };
        ui.showToast('🎥 已开启高清无人机全景环绕巡航', 1.8);
      } else {
        ui.showToast('🛸 已切回自由手动飞行', 1.5);
      }
      syncDroneHudUI();
    });
  }
  if (btnDroneExit) {
    btnDroneExit.addEventListener('click', e => { e.stopPropagation(); if (mode === 'drone') toggleDroneMode(); });
  }

  function toggleDroneMode() {
    audio.unlock();
    if (inDorm416 || inTimeCapsule || classrooms.activeRoomId) { ui.showToast('室内无法起飞无人机，先返回室外吧', 2.0); return; }
    player.cancelLerp();
    if (player.state.sitting) player.standUp();
    if (mode === 'bike') dismountBike();
    if (mode === 'bus') exitBus(true);
    if (mode === 'drone') {
      mode = 'walk';
      droneOrbit = false;
      droneLerp = null;
      droneActivePreset = -1;
      droneVel.x = droneVel.y = droneVel.z = 0;
      const [nx, nz] = resolve(clamp(cam.x, -900, 900), clamp(cam.z, -hh + 2, 520), 0.7);
      const gy = world.walkHeightAt(nx, nz);
      cam.x = nx; cam.z = nz; cam.y = gy + player.eyeHeight();
      cam.pitch = clamp(cam.pitch, -0.35, 0.35);
      cam.roll = 0;
      vy = 0; onGround = true;
      player.state.rideYawOffset = 0;
      if (player.state.viewMode === 'cinematic') player.state.viewMode = 'third';
      player.state.x = nx; player.state.y = gy; player.state.z = nz;
      player.state.yaw = cam.yaw; player.state.bodyYaw = cam.yaw; player.state.moveYaw = cam.yaw;
      syncDroneHudUI();
      ui.showToast('🚶 已退出航拍，返回地面人物视角', 1.6);
    } else {
      mode = 'drone';
      droneOrbit = false;
      droneLerp = null;
      droneActivePreset = -1;
      droneTargetFov = 60;
      droneVel.x = droneVel.y = droneVel.z = 0;
      player.state.rideYawOffset = 0;
      cam.y = Math.max(cam.y, world.walkHeightAt(cam.x, cam.z) + 68);
      cam.pitch = Math.min(cam.pitch, -0.36);
      cam.roll = 0;
      syncDroneHudUI();
      ui.showToast('🛸 高清无人机已起飞（滚轮变焦 · 1~5 精选航拍机位 · P/V 返航）', 2.8);
    }
  }

  function checkLandmarks() {
    for (const lm of world.landmarks) {
      if (lm.checked) continue;
      const gy = world.walkHeightAt(lm.x, lm.z);
      if (Math.hypot(cam.x - lm.x, cam.z - lm.z) < 12.5 && Math.abs(cam.y - gy) < 16) {
        lm.checked = true;
        saveCheckins();
        const done = world.landmarks.filter(l => l.checked).length;
        const all = done === world.landmarks.length;
        audio.playCheckin(all);
        ui.refreshCheckins(cam);
        ui.showPostcard(lm, done, world.landmarks.length);
        if (all) ui.showToast('🏆 恭喜达成南宁数字科技学院 ' + done + '/' + world.landmarks.length + ' 全地标打卡！', 4.5);
      }
    }
  }

  /* ---------------- 昼夜 + 雨天 + 晨雾 + 超级晚霞大气曲线 ---------------- */
  function computeSkyAndLight(hour, rainF, mistF, superSunF) {
    const mf = mistF || 0, sf = superSunF || 0;
    const phase = ((hour - 6.0) / 12.5) * Math.PI;
    const elev = Math.sin(phase) * 1.18;
    const azim = (hour - 12.0) * (Math.PI / 12.0) * 1.05;
    const rawSun = [Math.sin(azim) * Math.cos(elev), Math.sin(elev), Math.cos(azim) * Math.cos(elev) * 0.55 + 0.25];
    const sl = Math.hypot(rawSun[0], rawSun[1], rawSun[2]) || 1;
    const sunDir = [rawSun[0] / sl, rawSun[1] / sl, rawSun[2] / sl];

    const sy = sunDir[1];
    const dayF = clamp((sy + 0.06) / 0.36, 0, 1);
    const nightF = 1.0 - clamp((sy + 0.14) / 0.26, 0, 1);
    const sunsetF = Math.max(clamp(1.0 - Math.abs(sy - 0.08) / 0.24, 0, 1) * (1.0 - nightF * 0.85), sf);

    let zenith = lerp3([0.04, 0.07, 0.15], [0.22, 0.52, 0.90], dayF);
    zenith = lerp3(zenith, [0.20, 0.26, 0.52], sunsetF * 0.65);

    let horizon = lerp3([0.07, 0.11, 0.20], [0.74, 0.85, 0.95], dayF);
    horizon = lerp3(horizon, [0.96, 0.56, 0.34], sunsetF * 0.85);

    let sunCol = lerp3([0.10, 0.16, 0.30], [1.05, 0.99, 0.90], dayF);
    sunCol = lerp3(sunCol, [1.18, 0.62, 0.32], sunsetF * 0.9);

    let skyAmb = lerp3([0.15, 0.20, 0.34], [0.54, 0.65, 0.80], dayF);
    skyAmb = lerp3(skyAmb, [0.58, 0.42, 0.42], sunsetF * 0.6);

    let gndAmb = lerp3([0.09, 0.10, 0.15], [0.34, 0.36, 0.33], dayF);
    gndAmb = lerp3(gndAmb, [0.38, 0.28, 0.24], sunsetF * 0.5);

    // 超级晚霞：紫金天穹 + 炽红橙地平线 + 浓烈琥珀夕阳洗墙！
    if (sf > 0.01) {
      zenith = lerp3(zenith, [0.24, 0.13, 0.42], sf * 0.82);
      horizon = lerp3(horizon, [1.12, 0.42, 0.22], sf * 0.88);
      sunCol = lerp3(sunCol, [1.34, 0.54, 0.22], sf * 0.85);
      skyAmb = lerp3(skyAmb, [0.68, 0.36, 0.46], sf * 0.72);
      gndAmb = lerp3(gndAmb, [0.46, 0.26, 0.22], sf * 0.68);
    }
    // 清晨迷雾：柔蓝白山谷雾色 + 淡淡暖金穿透晨光
    if (mf > 0.01) {
      zenith = lerp3(zenith, [0.56, 0.69, 0.82], mf * 0.68);
      horizon = lerp3(horizon, [0.86, 0.90, 0.94], mf * 0.88);
      sunCol = lerp3(sunCol, [1.08, 0.92, 0.72], mf * 0.70);
      skyAmb = lerp3(skyAmb, [0.68, 0.73, 0.79], mf * 0.65);
      gndAmb = lerp3(gndAmb, [0.44, 0.47, 0.49], mf * 0.55);
    }

    // 雨天阴沉湿润氛围（白天下雨偏青灰，雨夜更有蓝调与金色灯光对比）
    if (rainF > 0.01) {
      const rainZen = lerp3([0.04, 0.06, 0.12], [0.34, 0.40, 0.48], dayF);
      const rainHor = lerp3([0.08, 0.11, 0.18], [0.54, 0.60, 0.66], dayF);
      zenith = lerp3(zenith, rainZen, rainF * 0.78);
      horizon = lerp3(horizon, rainHor, rainF * 0.78);
      sunCol = lerp3(sunCol, [sunCol[0] * 0.45, sunCol[1] * 0.48, sunCol[2] * 0.54], rainF * 0.85);
      skyAmb = lerp3(skyAmb, lerp3([0.16, 0.21, 0.33], [0.52, 0.57, 0.64], dayF), rainF * 0.6);
    }

    // 四季细微天色与阳光氛围调节（春清亮 / 夏蔚蓝 / 秋暖金 / 冬清冷）
    const sSp = seasonW[0], sAu = seasonW[2], sWi = seasonW[3];
    if (dayF > 0.05) {
      sunCol = [
        sunCol[0] * (1.0 + sAu * 0.08 - sWi * 0.06),
        sunCol[1] * (1.0 + sSp * 0.03 - sAu * 0.02 - sWi * 0.03),
        sunCol[2] * (1.0 + sSp * 0.04 - sAu * 0.14 + sWi * 0.08)
      ];
      horizon = [
        horizon[0] * (1.0 + sAu * 0.06 - sWi * 0.04),
        horizon[1] * (1.0 + sSp * 0.03 - sAu * 0.01 - sWi * 0.02),
        horizon[2] * (1.0 + sSp * 0.02 - sAu * 0.10 + sWi * 0.05)
      ];
    }

    const fogCol = lerp3(horizon, zenith, 0.14);
    const shadowAlpha = clamp((sy - 0.05) / 0.22, 0, 1) * 0.34 * (1.0 - rainF * 0.75);

    return {
      sunDir, sunCol, zenith, horizon, fogCol, skyAmb, gndAmb,
      nightF, shadowAlpha,
      exposure: lerp(0.96, 1.05, dayF)
    };
  }

  /* ---------------- 输入控制 ---------------- */
  let locked = false, dragging = false, lastMX = 0, lastMY = 0;

  function isOverlayBlocking() {
    return modeManager.mode === 'MENU' || modeManager.isPauseOpen() || ui.isMapOpen() || easterEggs.isModalOpen() || gameplay.isTmallOpen() || gameplay.isLuckinOpen() || gameplay.isCottiOpen() || isLabsOpen() || modeManager.isSubtitleVisible;
  }

  canvas.addEventListener('click', () => {
    audio.unlock();
    if (!isOverlayBlocking() && !locked) {
      try {
        const p = canvas.requestPointerLock();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      } catch (_) {}
    }
  });
  canvas.addEventListener('mousedown', e => {
    audio.unlock();
    if (!isOverlayBlocking() && !locked && e.button === 0) { dragging = true; lastMX = e.clientX; lastMY = e.clientY; }
  });
  canvas.addEventListener('wheel', e => {
    if (isOverlayBlocking()) return;
    if (mode === 'drone') {
      droneTargetFov = clamp(droneTargetFov + Math.sign(e.deltaY) * 3.0, 42, 84);
    } else if (mode === 'walk' || mode === 'bike' || mode === 'bus') {
      player.zoomThirdPerson(e.deltaY);
    }
  }, { passive: true });
  addEventListener('mouseup', () => { dragging = false; });
  document.addEventListener('pointerlockchange', () => { locked = document.pointerLockElement === canvas; });
  document.addEventListener('mousemove', e => {
    if (isOverlayBlocking()) return;
    const isVeh3rd = (mode === 'bike' || mode === 'bus') && player.state.viewMode !== 'first';
    if (locked) {
      if (isVeh3rd) player.state.rideYawOffset += e.movementX * 0.0024;
      else cam.yaw += e.movementX * 0.0021;
      cam.pitch = clamp(cam.pitch - e.movementY * 0.0021, -1.45, 1.45);
    } else if (dragging) {
      if (isVeh3rd) player.state.rideYawOffset += (e.clientX - lastMX) * 0.0046;
      else cam.yaw += (e.clientX - lastMX) * 0.0042;
      cam.pitch = clamp(cam.pitch - (e.clientY - lastMY) * 0.0042, -1.45, 1.45);
      lastMX = e.clientX; lastMY = e.clientY;
    }
  });

  addEventListener('keydown', e => {
    audio.unlock();
    keys[e.code] = true;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
    if (e.repeat) return;

    // 剧情字幕框按 Space 快速继续
    if (modeManager.isSubtitleVisible && (e.code === 'Space' || e.code === 'Enter')) {
      modeManager.advanceSubtitle();
      return;
    }
    // 独立彩蛋弹窗 / 天猫超市弹窗按 ESC 关闭
    if (easterEggs.isModalOpen()) {
      if (e.code === 'Escape' || e.code === 'Space') easterEggs.closeModal();
      return;
    }
    if (gameplay.isTmallOpen()) {
      if (e.code === 'Escape') gameplay.closeTmallModal();
      return;
    }
    if (gameplay.isLuckinOpen()) {
      if (e.code === 'Escape') gameplay.closeLuckinModal();
      return;
    }
    if (gameplay.isCottiOpen()) {
      if (e.code === 'Escape') gameplay.closeCottiModal();
      return;
    }
    if (isLabsOpen()) {
      if (e.code === 'Escape' || e.code === 'KeyL') closeLabsModal();
      return;
    }
    if (isBikeScanOpen()) {
      if (e.code === 'Escape') closeBikeScanModal();
      else if (e.code === 'Enter' || e.code === 'Space') confirmBikeScan();
      return;
    }
    // 开局主菜单屏蔽游戏快捷键
    if (modeManager.mode === 'MENU') return;

    if (e.code === 'Escape') {
      if (ui.isMapOpen()) { ui.toggleMap(false); return; }
      modeManager.togglePauseMenu();
      return;
    }
    if (modeManager.isPauseOpen()) return;
    if (e.code === 'KeyM' || e.code === 'Tab') { ui.toggleMap(); return; }
    if (ui.isMapOpen()) return;

    // Alt + 1~9 地标快捷平滑传送
    if (e.altKey && e.code.startsWith('Digit')) {
      const idx = parseInt(e.code.slice(5), 10) - 1;
      if (idx >= 0 && idx < gameplay.TELEPORT_LANDMARKS.length) {
        gameplay.teleportToLandmark(idx);
        return;
      }
    }

    if (e.code === 'Space' && !inDorm416 && !inTimeCapsule && !classrooms.activeRoomId && mode === 'walk' && keys['KeyE'] && dorm416.isNearOutdoorEntry(cam.x, cam.z)) {
      enterDorm416();
      return;
    }
    if ((e.code === 'ShiftLeft' || e.code === 'ShiftRight') && !inDorm416 && !inTimeCapsule && !classrooms.activeRoomId && mode === 'walk' && timeCapsule.isNearOutdoorCapsule(cam.x, cam.z)) {
      enterTimeCapsule();
      return;
    }

    if (e.code === 'KeyE') {
      if (inTimeCapsule) {
        const hit = timeCapsule.findInteriorInteract(cam.x, cam.z);
        if (hit && hit.type === 'exit') {
          exitTimeCapsule(false);
        } else if (hit && hit.type === 'photo') {
          ui.showToast(hit.prompt, 2.2);
        } else {
          ui.showToast('走到时光隧道入口或尽头按 [E] 返回校园', 2.0);
        }
        return;
      }
      if (inDorm416) {
        const hit = dorm416.findInteriorInteract(cam.x, cam.z);
        if (hit) {
          if (hit.type === 'exit') {
            exitDorm416(false);
          } else if (hit.type === 'door') {
            hit.door.isOpen = !hit.door.isOpen;
            audio.playMount(hit.door.isOpen);
            ui.showToast((hit.door.isOpen ? '🚪 已推开 ' : '🚪 已关上 ') + hit.door.name + ' 的门', 1.8);
          } else if (hit.type === 'easter') {
            audio.playCheckin(false);
            ui.showToast(hit.msg, 3.2);
          } else if (hit.type === 'locked') {
            audio.playLand();
            ui.showToast(hit.door.msg, 2.2);
          }
        } else {
          ui.showToast('靠近 416 / 41#-42# 房门、作者床位、合照或走廊出口按 E 互动', 2.0);
        }
        return;
      }
      if (inDormRooms) {
        if (player.state.sitting) {
          player.standUp();
          audio.playMount(false);
          ui.showToast('🚶 已起身离开书桌', 1.5);
          return;
        }
        const hit = dormRooms.interact(cam.x, cam.y - player.eyeHeight(), cam.z);
        if (hit) {
          if (hit.type === 'exit') {
            exitDormRooms(false);
          } else if (hit.type === 'floor') {
            if (dormRooms.setFloor) dormRooms.setFloor(hit.targetFloor);
            cam.x = 0.0; cam.z = -0.6;
            cam.y = hit.targetY + player.eyeHeight();
            vy = 0; onGround = true;
            audio.playMount(true);
            ui.showToast(hit.msg, 2.8);
          } else if (hit.type === 'door' && hit.door) {
            const msg = hit.msg;
            dormRooms.toggleDoor(hit.door);
            audio.playMount(hit.door.open);
            ui.showToast(msg, 2.0);
          } else if (hit.type === 'sit' && hit.seat) {
            player.sitDown(hit.seat.x, hit.seat.y, hit.seat.z, hit.seat.yaw, hit.sitMode);
            cam.x = hit.seat.x; cam.z = hit.seat.z; cam.y = hit.seat.y + player.eyeHeight();
            audio.playMount(true);
            ui.showToast(hit.msg, 2.8);
          } else if (hit.msg) {
            ui.showToast(hit.msg, 2.4);
          }
        } else {
          ui.showToast('可自由走入每层左右两间四人间，靠近书桌按 E 坐下，南端走楼梯直上 6F', 2.4);
        }
        return;
      }
      const activeRoom = classrooms.getActiveRoom();
      if (activeRoom) {
        if (player.state.sitting) {
          player.standUp();
          audio.playMount(false);
          ui.showToast('🚶 已起身离开座位', 1.5);
          return;
        }
        const hit = activeRoom.interact(cam.x, cam.z);
        if (hit) {
          if (hit.type === 'exit') {
            exitClassroom(false);
          } else if (hit.type === 'door' && hit.door) {
            const msg = hit.msg;
            dormRooms.toggleDoor(hit.door);
            audio.playMount(hit.door.open);
            ui.showToast(msg, 2.0);
          } else if (hit.type === 'sit' && hit.seat) {
            player.sitDown(hit.seat.x, hit.seat.y, hit.seat.z, hit.seat.yaw, hit.sitMode);
            cam.x = hit.seat.x;
            cam.z = hit.seat.z;
            cam.y = hit.seat.y + player.eyeHeight();
            audio.playMount(true);
            ui.showToast(hit.msg, 3.2);
          } else if (hit.type === 'podium' && gameplay.state.rushActive) {
            gameplay.completeRushQuest(true);
          } else {
            audio.playCheckin(false);
            ui.showToast(hit.msg, 2.8);
          }
        } else {
          ui.showToast('靠近出口门、书架、自习桌或讲台按 E 互动', 2.0);
        }
        return;
      }
      if (mode === 'bike') dismountBike();
      else if (mode === 'bus') exitBus(false);
      else if (mode === 'walk') {
        if (player.state.sitting) {
          player.standUp();
          audio.playMount(false);
          ui.showToast('🚶 已起身离开看台座位', 1.5);
          return;
        }
        // 1. 剧本模式专属剧情触发器
        if (modeManager.handleStoryInteractE(cam.x, cam.z)) return;
        // 2. 核心玩法：早八签到 / 呼吸光柱打卡 / 光明顶晨间早读
        if (gameplay.tryInteractE(cam.x, cam.z)) return;
        // 3. 独立校园彩蛋系统（与主线/学分完全隔离）
        if (easterEggs.tryInteractE(cam.x, cam.z)) return;
        // 4. 3 间实拍教室 + 1~4号食堂大厅入口 + 全校标准 6 层学生宿舍楼入口（与 416 隐藏彩蛋完全独立）
        const portal = classrooms.findNearOutdoorPortal(cam.x, cam.z);
        if (portal) { enterClassroom(portal.roomId, portal); return; }
        const dormPortal = dormRooms.findNearOutdoorPortal(cam.x, cam.z);
        if (dormPortal) { enterDormRooms(dormPortal); return; }
        // 5. 原有校园彩蛋暗门（纯隐藏彩蛋，无任何界面提示）、橘猫、摆渡车、共享电单车
        if (dorm416.isNearOutdoorEntry(cam.x, cam.z) && keys['Space']) {
          enterDorm416();
          return;
        }
        const cat = findNearestCat(4.8);
        if (cat) {
          cat.pets++;
          audio.playMeow();
          ui.showToast('🐱 喵~ ' + cat.name + ' 咕噜咕噜蹭了蹭你的裤脚！（好感度 +' + cat.pets + '）', 2.4);
          return;
        }
        const kickedBall = world.kickNearestBall && world.kickNearestBall(cam.x, cam.y - player.eyeHeight(), cam.z, Math.sin(cam.yaw), -Math.cos(cam.yaw), (keys['ShiftLeft'] || keys['ShiftRight']) ? 25.0 : 20.5);
        if (kickedBall) {
          audio.playLand();
          ui.showToast('⚽ 嘭！大力抽射！瞄准球门网踢进去！', 1.5);
          return;
        }
        const seat = world.findNearestOutdoorSeat && world.findNearestOutdoorSeat(cam.x, cam.y - player.eyeHeight(), cam.z, 2.4);
        if (seat) {
          if (player.state.personalScooterOn) player.state.personalScooterOn = false;
          player.sitDown(seat.x, seat.y, seat.z, seat.yaw, 'watch');
          cam.x = seat.x;
          cam.z = seat.z;
          cam.y = seat.y + player.eyeHeight();
          audio.playMount(true);
          ui.showToast('🏟️ 已落座 ' + seat.label + '（拖动鼠标 360° 观赛 · 按 E / WASD 起身）', 2.8);
          return;
        }
        const nb = findNearestBus(8.0);
        if (nb) { boardBus(nb); return; }
        const bk = findNearestBike(5.5);
        if (bk) tryMountOrScanBike(bk);
        else ui.showToast('附近暂无可互动目标，可走近光柱/教室门/彩蛋按 E，或按 B 召唤共享电驴', 2.2);
      }
    } else if (e.code === 'KeyV') {
      if (mode === 'drone') {
        toggleDroneMode();
        return;
      }
      const inVeh = (mode === 'bike' || mode === 'bus');
      const vm = player.toggleViewMode(inVeh);
      const label = vm === 'cinematic'
        ? '🎬 已切换至【侧面电影跟拍视角】（鼠标可继续 360° 环绕）'
        : (vm === 'third' ? '👁️ 已切换至【第三人称自由环绕视角】' : '👁️ 已切换至【第一人称沉浸视角】');
      ui.showToast(label, 1.8);
    } else if (e.code === 'KeyP') {
      toggleDroneMode();
    } else if (e.code === 'KeyL') {
      openLabsModal();
    } else if (e.code === 'KeyB') {
      summonOrToggleBike();
    } else if (e.code === 'KeyG') {
      const hidden = document.body.classList.toggle('ui-hidden');
      if (!hidden) ui.showToast('👁️ 已恢复界面面板（按 G 再次一键隐藏录制）', 1.8);
    } else if (e.code === 'KeyK') {
      const gmdDist = Math.hypot(cam.x - world.gmd.frontX, cam.z - world.gmd.frontZ);
      if (gmdDist <= 38 || gameplay.state.shop.fireworks) {
        if (!gameplay.triggerGuangmingdingFireworks(false) && gmdDist > 38) toggleBusRide();
      } else {
        toggleBusRide();
      }
    } else if (e.code === 'KeyR') {
      raining = !raining;
      ui.showToast(raining ? '🌧️ 细雨降临南宁数字科技学院校园' : '☀️ 雨过天晴', 1.8);
    } else if (e.code === 'KeyY') {
      setSeason((seasonIdx + 1) % 4, false);
    } else if (e.code === 'KeyF') {
      if (mode === 'bike') { audio.playHorn(); ui.showToast('📢 滴滴！让一下~', 1.1); }
      else if (mode === 'bus') { audio.playBusBell(); ui.showToast('🔔 摆渡车提示：下一站即将到达', 1.4); }
      else if (!inDorm416 && !classrooms.activeRoomId) { gameplay.togglePersonalScooter(); }
    } else if (e.code === 'KeyH') {
      if (mode === 'bike' || player.state.personalScooterOn) { audio.playHorn(); ui.showToast('📢 滴滴！让一下~', 1.1); }
      else if (mode === 'bus') { audio.playBusBell(); ui.showToast('🔔 摆渡车提示：下一站即将到达', 1.4); }
    } else if (e.code === 'KeyN') {
      ui.toggleLabels();
    } else if (e.code === 'KeyT') {
      autoTime = !autoTime;
      ui.showToast(autoTime ? '已开启昼夜自动流逝' : '已暂停时间流逝', 1.6);
    } else if (e.code === 'KeyU') {
      const m = audio.toggleMute();
      ui.showToast(m ? '已静音' : '已开启音效', 1.4);
    } else if (mode === 'drone' && e.code >= 'Digit1' && e.code <= 'Digit5') {
      flyToDronePreset(parseInt(e.code.slice(5), 10) - 1, false);
    } else if (e.code === 'Digit1') { timeOfDay = 6.5; raining = false; autoTime = false; ui.showToast('切换至 清晨 06:30', 1.5); }
    else if (e.code === 'Digit2') { timeOfDay = 14.5; raining = false; autoTime = false; ui.showToast('切换至 晴午 14:30', 1.5); }
    else if (e.code === 'Digit3') { timeOfDay = 17.70; raining = false; autoTime = false; ui.showToast('🌅 切换至 晚霞火烧云 17:42', 1.8); }
    else if (e.code === 'Digit4') { timeOfDay = 21.3; raining = false; autoTime = false; ui.showToast('切换至 夜景 21:18', 1.5); }
    else if (e.code === 'Digit5') { timeOfDay = 20.5; raining = true; autoTime = false; ui.showToast('🌧️ 切换至 雨天夜景 20:30', 2.0); }
    else if (e.code === 'Digit6') { timeOfDay = 1.0; raining = false; autoTime = false; ui.showToast('🌙 切换至 深夜 01:00（全校熄灯，仅路灯与零星熬夜宿舍亮着）', 2.4); }
  });
  addEventListener('keyup', e => { keys[e.code] = false; });
  addEventListener('blur', () => { for (const k in keys) keys[k] = false; dragging = false; });

  let renderScale = 1.0;
  function resize() {
    // PC 端上限 1.15x DPR；手机端自动上限 1.0x DPR + 动态缩放护航 60fps，省电防发烫！
    const maxDpr = isTouchNarrow ? 1.0 : 1.15;
    const baseDpr = Math.min(devicePixelRatio || 1, maxDpr);
    const dpr = Math.max(isTouchNarrow ? 0.68 : 0.75, baseDpr * renderScale);
    canvas.width = Math.floor(innerWidth * dpr);
    canvas.height = Math.floor(innerHeight * dpr);
  }
  window.__mobileKey = (code, down) => {
    audio.unlock();
    keys[code] = !!down;
    if (down && code === 'Space') {
      if (mode === 'walk' && onGround && !inDorm416 && !inDormRooms && !inTimeCapsule && !classrooms.activeRoomId) {
        vy = 7.4; onGround = false; audio.playJump();
      }
    }
    if (down && (code === 'ShiftLeft' || code === 'ShiftRight') && !inDorm416 && !inDormRooms && !inTimeCapsule && !classrooms.activeRoomId && mode === 'walk' && timeCapsule.isNearOutdoorCapsule(cam.x, cam.z)) {
      enterTimeCapsule();
    }
  };
  window.__mobileTapKey = code => {
    audio.unlock();
    window.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true }));
    setTimeout(() => window.dispatchEvent(new KeyboardEvent('keyup', { code, bubbles: true })), 60);
  };
  window.__mobileLook = (dx, dy) => {
    if (isOverlayBlocking()) return;
    audio.unlock();
    const isVeh3rd = (mode === 'bike' || mode === 'bus') && player.state.viewMode !== 'first';
    if (isVeh3rd) player.state.rideYawOffset += dx * 0.0062;
    else cam.yaw += dx * 0.0056;
    cam.pitch = clamp(cam.pitch - dy * 0.0052, -1.45, 1.45);
  };
  window.__mobileZoom = deltaY => {
    if (isOverlayBlocking()) return;
    if (mode === 'drone') {
      droneTargetFov = clamp(droneTargetFov + Math.sign(deltaY) * 3.0, 42, 84);
    } else if (mode === 'walk' || mode === 'bike' || mode === 'bus') {
      player.zoomThirdPerson(deltaY);
    }
  };
  resize();
  addEventListener('resize', resize);

  // 画质档位切换按钮绑定（电影级 / 高清 / 标准）
  const qualityBtn = document.getElementById('btn-quality-badge');
  const QUALITY_META = {
    cine: { label: '画质：电影级', toast: '✨ 已切换至【电影级】画质：2K 实时软阴影 + HDR Bloom + ACES 调色 + PBR 质感' },
    high: { label: '画质：高清', toast: '⚡ 已切换至【高清】画质：1K 实时软阴影 + 轻 Bloom + ACES 调色 + PBR 质感' },
    std:  { label: '画质：标准', toast: '🔋 已切换至【标准】画质：经典流畅模式（低显存/高续航）' }
  };
  function syncQualityBtn() {
    if (!qualityBtn) return;
    const m = QUALITY_META[qualityLevel] || QUALITY_META.cine;
    qualityBtn.innerHTML = '<span>🎞️</span><span>' + m.label + '</span>';
  }
  syncQualityBtn();
  if (qualityBtn) {
    qualityBtn.addEventListener('click', () => {
      qualityLevel = qualityLevel === 'cine' ? 'high' : (qualityLevel === 'high' ? 'std' : 'cine');
      try { localStorage.setItem(QUALITY_KEY, qualityLevel); } catch (_) {}
      syncQualityBtn();
      ui.showToast(QUALITY_META[qualityLevel].toast, 2.8);
    });
  }
  window.__setQuality = q => {
    if (q === 'cine' || q === 'high' || q === 'std') {
      qualityLevel = q;
      syncQualityBtn();
    }
  };

  /* ---------------- 调试钩子 ---------------- */
  window.__setCam = (x, y, z, yaw, pitch) => {
    cam.x = x; cam.y = y; cam.z = z;
    if (yaw !== undefined) cam.yaw = yaw;
    if (pitch !== undefined) cam.pitch = pitch;
    vy = 0;
  };
  window.__lookAt = (px, py, pz, tx, ty, tz) => {
    cam.x = px; cam.y = py; cam.z = pz;
    const dx = tx - px, dy = ty - py, dz = tz - pz;
    cam.yaw = Math.atan2(dx, -dz);
    cam.pitch = Math.atan2(dy, Math.hypot(dx, dz));
    vy = 0;
  };
  window.__getCam = () => ({ x: cam.x, y: cam.y, z: cam.z, yaw: cam.yaw, pitch: cam.pitch, mode, timeOfDay, raining, asl: terrain.aslAt(cam.x, cam.z) });
  window.__setTime = h => { timeOfDay = h; autoTime = false; };
  window.__setRain = on => { raining = !!on; };
  window.__setSeason = idx => setSeason(idx, true);
  window.__setDrone = on => { if ((mode === 'drone') !== !!on) toggleDroneMode(); };
  window.__dronePreset = (idx, inst) => flyToDronePreset(idx, !!inst);
  window.__toggleBike = () => summonOrToggleBike();
  window.__boardBus = () => toggleBusRide();
  window.__teleport = (x, z) => { exitAnyInterior(); const [cx, cz] = world.findClearSpot(x, z, 0, 1, 0); cam.x = cx; cam.z = cz; cam.y = world.walkHeightAt(cx, cz) + player.eyeHeight(); };
  window.__enterDorm416 = () => enterDorm416();
  window.__exitDorm416 = () => exitDorm416(false);
  window.__enterTimeCapsule = () => enterTimeCapsule();
  window.__exitTimeCapsule = () => exitTimeCapsule(false);
  window.__timeCapsule = timeCapsule;
  window.__enterClassroom = id => enterClassroom(id);
  window.__exitClassroom = () => exitClassroom(false);
  window.__dorm416 = dorm416;
  window.__heightAt = (x, z) => world.walkHeightAt(x, z);
  window.__game = { world, player, classrooms, gameplay, easterEggs, modeManager, enterClassroom, exitClassroom };

  function nearestName(x, z) {
    let best = null, bd = 72 * 72;
    for (const b of world.colliders) {
      const d = (b.cx - x) * (b.cx - x) + (b.cz - z) * (b.cz - z);
      if (d < bd) { bd = d; best = b.name; }
    }
    return best;
  }

  /* ---------------- 顶点布局绑定 ---------------- */
  function bindMainLayout() {
    for (const [loc, size, off] of [[0, 3, 0], [1, 3, 3], [2, 3, 6], [3, 2, 9], [4, 2, 11], [5, 2, 13]]) {
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, STRIDE * 4, off * 4);
    }
  }
  function bindDecalLayout() {
    for (let loc = 2; loc <= 5; loc++) gl.disableVertexAttribArray(loc);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 7 * 4, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 7 * 4, 3 * 4);
  }
  function bindPosOnlyLayout() {
    for (let loc = 1; loc <= 5; loc++) gl.disableVertexAttribArray(loc);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, STRIDE * 4, 0);
  }
  function bindShadowMapLayout() {
    for (let loc = 1; loc <= 4; loc++) gl.disableVertexAttribArray(loc);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, STRIDE * 4, 0);
    gl.enableVertexAttribArray(5);
    gl.vertexAttribPointer(5, 2, gl.FLOAT, false, STRIDE * 4, 13 * 4);
  }
  function bindSignLayout() {
    for (let loc = 4; loc <= 5; loc++) gl.disableVertexAttribArray(loc);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 9 * 4, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 9 * 4, 3 * 4);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 9 * 4, 6 * 4);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 1, gl.FLOAT, false, 9 * 4, 8 * 4);
  }

  /* ---------------- 主循环 ---------------- */
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  gl.clearStencil(0);

  let last = performance.now();
  let fpsAcc = 0, fpsN = 0, curFps = 60, uiTick = 0;
  let elapsed = 0;
  let fovDeg = 70;
  let bikeTerrainPitch = 0;
  let soccerGoals = 0;
  let lastResizeAt = 0, highFpsStreak = 0, autoResizeCount = 0;

  function frame(now) {
    if (glLost) return;
    window.__fc = (window.__fc || 0) + 1;
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
    last = now;
    elapsed += dt;

    if (keys['BracketLeft']) timeOfDay = (timeOfDay - dt * 2.2 + 24) % 24;
    if (keys['BracketRight']) timeOfDay = (timeOfDay + dt * 2.2) % 24;
    if (autoTime) timeOfDay = (timeOfDay + dt * 0.25) % 24;

    rainLevel = lerp(rainLevel, raining ? 1.0 : 0.0, Math.min(1, dt * 2.6));
    mistLevel = lerp(mistLevel, mistMode ? 1.0 : 0.0, Math.min(1, dt * 2.4));
    superSunsetLevel = lerp(superSunsetLevel, superSunsetMode ? 1.0 : 0.0, Math.min(1, dt * 2.4));
    audio.updateRain(rainLevel);
    // 平滑插值四季权重（0.5 秒丝滑过渡春/夏/秋/冬）
    const sLerp = Math.min(1, dt * 3.8);
    let swSum = 0;
    for (let i = 0; i < 4; i++) {
      seasonW[i] = lerp(seasonW[i], i === seasonIdx ? 1.0 : 0.0, sLerp);
      swSum += seasonW[i];
    }
    if (swSum > 0.0001) { for (let i = 0; i < 4; i++) seasonW[i] /= swSum; }

    // 4 辆「享坐车」校园摆渡车按 14 站真实路线巡游（乘车时到站自动语音提示）
    world.updateBuses(dt, (bus, stop) => {
      if (mode === 'bus' && activeBus && activeBus.id === bus.id) {
        audio.playBusBell();
        ui.showToast('🚌 享坐车到站：' + stop.name, 2.2);
      }
    });
    world.updateCats(elapsed);
    if (!inDorm416 && !inTimeCapsule && !classrooms.activeRoomId && world.updateSoccerBalls) {
      const pFeetY = cam.y - player.eyeHeight();
      const canDribble = (mode === 'walk' && modeManager.mode !== 'MENU');
      world.updateSoccerBalls(
        dt,
        canDribble ? cam.x : undefined,
        pFeetY,
        canDribble ? cam.z : undefined,
        canDribble ? (keys['ShiftLeft'] || keys['ShiftRight'] ? 7.8 : 4.6) : 0,
        Math.sin(cam.yaw),
        -Math.cos(cam.yaw),
        (endLabel) => {
          soccerGoals++;
          audio.playCheckin(true);
          ui.showToast('⚽ GOAL！！精彩破门（' + endLabel + '）！累计进球：' + soccerGoals + ' 球 🎉', 3.4);
        }
      );
    }

    const fwdX = Math.sin(cam.yaw), fwdZ = -Math.cos(cam.yaw);
    const rgtX = Math.cos(cam.yaw), rgtZ = Math.sin(cam.yaw);
    let turbo = !!(keys['ShiftLeft'] || keys['ShiftRight']);
    let moving = false;
    let curMoveSpd = 0;
    const activeRoom = classrooms.getActiveRoom();

    // 更新玩法任务、3D 烟花、剧本模式光照过渡与角色插值/运镜
    gameplay.update(dt);
    modeManager.update(dt);
    player.update(dt, elapsed);

    if (player.state.lerpActive) {
      syncCamFromPlayer();
    } else if (!isOverlayBlocking()) {
      if (inTimeCapsule) {
        let mx = 0, mz = 0;
        if (keys['KeyW'] || keys['ArrowUp']) { mx += fwdX; mz += fwdZ; }
        if (keys['KeyS'] || keys['ArrowDown']) { mx -= fwdX; mz -= fwdZ; }
        if (keys['KeyD'] || keys['ArrowRight']) { mx += rgtX; mz += rgtZ; }
        if (keys['KeyA'] || keys['ArrowLeft']) { mx -= rgtX; mz -= rgtZ; }
        const ml = Math.hypot(mx, mz);
        const spd = turbo ? 6.2 : 3.6;
        if (ml > 0) {
          moving = true; curMoveSpd = spd;
          const [rx, rz] = timeCapsule.resolveInterior(cam.x + (mx / ml) * spd * dt, cam.z + (mz / ml) * spd * dt, 0.36);
          cam.x = rx; cam.z = rz;
          walkBob += dt * (turbo ? 11.0 : 7.5);
        } else {
          walkBob = 0;
        }
        const groundEye = player.eyeHeight();
        if (keys['Space'] && onGround) { vy = 5.4; onGround = false; audio.playJump(); }
        const wasAir = !onGround;
        vy -= 20.0 * dt;
        cam.y += vy * dt;
        if (cam.y <= groundEye) {
          cam.y = groundEye; vy = 0; onGround = true;
          if (wasAir) audio.playLand();
        }
        cam.roll = lerp(cam.roll, 0, Math.min(1, dt * 8));
        audio.updateMotor(0, false, false);
        audio.updateSteps(moving, turbo, onGround, dt);
      } else if (inDorm416) {
        // 四岭十栋 4F 秘密走廊与房间室内步行（平地碰撞 + 丝滑开关门）
        dorm416.updateDoors(dt);
        let mx = 0, mz = 0;
        if (keys['KeyW'] || keys['ArrowUp']) { mx += fwdX; mz += fwdZ; }
        if (keys['KeyS'] || keys['ArrowDown']) { mx -= fwdX; mz -= fwdZ; }
        if (keys['KeyD'] || keys['ArrowRight']) { mx += rgtX; mz += rgtZ; }
        if (keys['KeyA'] || keys['ArrowLeft']) { mx -= rgtX; mz -= rgtZ; }
        const ml = Math.hypot(mx, mz);
        const spd = turbo ? 5.6 : 3.1;
        if (ml > 0) {
          moving = true; curMoveSpd = spd;
          player.state.moveYaw = Math.atan2(mx, -mz);
          const [rx, rz] = dorm416.resolveInterior(cam.x + (mx / ml) * spd * dt, cam.z + (mz / ml) * spd * dt, 0.36);
          cam.x = rx; cam.z = rz;
          walkBob += dt * (turbo ? 12 : 8.0);
        } else {
          walkBob = 0;
        }
        const groundEye = player.eyeHeight();
        if (keys['Space'] && onGround) { vy = 5.4; onGround = false; audio.playJump(); }
        const wasAir = !onGround;
        vy -= 20.0 * dt;
        cam.y += vy * dt;
        if (cam.y <= groundEye) {
          cam.y = groundEye;
          vy = 0; onGround = true;
          if (wasAir) audio.playLand();
        }
        cam.roll = lerp(cam.roll, 0, Math.min(1, dt * 8));
        audio.updateMotor(0, false, false);
        audio.updateSteps(moving, turbo, onGround, dt);
      } else if (inDormRooms) {
        dormRooms.updateDoors(dt);
        // 标准 6 层学生宿舍楼步行（支持 1F~6F 真实走楼梯上下楼 + 416 同款四人间书桌坐下自习！）
        let mx = 0, mz = 0;
        if (keys['KeyW'] || keys['ArrowUp']) { mx += fwdX; mz += fwdZ; }
        if (keys['KeyS'] || keys['ArrowDown']) { mx -= fwdX; mz -= fwdZ; }
        if (keys['KeyD'] || keys['ArrowRight']) { mx += rgtX; mz += rgtZ; }
        if (keys['KeyA'] || keys['ArrowLeft']) { mx -= rgtX; mz -= rgtZ; }
        const ml = Math.hypot(mx, mz);
        if (player.state.sitting && (ml > 0 || keys['Space'])) {
          player.standUp();
        }
        if (player.state.sitting) {
          walkBob = 0;
          cam.x = player.state.sitAnchorX;
          cam.z = player.state.sitAnchorZ;
          cam.y = player.state.sitAnchorY + player.eyeHeight();
          vy = 0; onGround = true;
          audio.updateMotor(0, false, false);
          audio.updateSteps(false, false, true, dt);
        } else {
          const eh = player.eyeHeight();
          const curFootY = cam.y - eh;
          const spd = turbo ? 5.2 : 3.2;
          if (ml > 0) {
            moving = true; curMoveSpd = spd;
            player.state.moveYaw = Math.atan2(mx, -mz);
            const [rx, rz] = dormRooms.resolve(cam.x + (mx / ml) * spd * dt, cam.z + (mz / ml) * spd * dt, 0.34, curFootY);
            cam.x = rx; cam.z = rz;
            walkBob += dt * (turbo ? 11.5 : 8.0);
          } else {
            walkBob = 0;
          }
          const groundEye = dormRooms.floorHeightAt(cam.x, cam.z, curFootY) + eh;
          if (keys['Space'] && onGround) { vy = 5.0; onGround = false; audio.playJump(); }
          const wasAir = !onGround;
          vy -= 20.0 * dt;
          cam.y += vy * dt;
          if (cam.y <= groundEye) {
            cam.y = (onGround && groundEye - cam.y < 1.0) ? lerp(cam.y, groundEye, Math.min(1, dt * 18)) : groundEye;
            vy = 0; onGround = true;
            if (wasAir) audio.playLand();
          }
          cam.roll = lerp(cam.roll, 0, Math.min(1, dt * 8));
          audio.updateMotor(0, false, false);
          audio.updateSteps(moving, turbo, onGround, dt);
        }
      } else if (activeRoom) {
        // 3 间实拍教室 / 食堂 / 图书馆室内步行（坐下学习时按 WASD/Space 自动起身！）
        let mx = 0, mz = 0;
        if (keys['KeyW'] || keys['ArrowUp']) { mx += fwdX; mz += fwdZ; }
        if (keys['KeyS'] || keys['ArrowDown']) { mx -= fwdX; mz -= fwdZ; }
        if (keys['KeyD'] || keys['ArrowRight']) { mx += rgtX; mz += rgtZ; }
        if (keys['KeyA'] || keys['ArrowLeft']) { mx -= rgtX; mz -= rgtZ; }
        const ml = Math.hypot(mx, mz);
        if (player.state.sitting && (ml > 0 || keys['Space'])) {
          player.standUp();
        }
        if (player.state.sitting) {
          walkBob = 0;
          cam.x = player.state.sitAnchorX;
          cam.z = player.state.sitAnchorZ;
          cam.y = player.state.sitAnchorY + player.eyeHeight();
          vy = 0; onGround = true;
          audio.updateMotor(0, false, false);
          audio.updateSteps(false, false, true, dt);
        } else {
          const spd = turbo ? 5.2 : 3.2;
          if (ml > 0) {
            moving = true; curMoveSpd = spd;
            player.state.moveYaw = Math.atan2(mx, -mz);
            const [rx, rz] = activeRoom.resolve(cam.x + (mx / ml) * spd * dt, cam.z + (mz / ml) * spd * dt, 0.34);
            cam.x = rx; cam.z = rz;
            walkBob += dt * (turbo ? 11.5 : 8.0);
          } else {
            walkBob = 0;
          }
          const groundEye = activeRoom.floorHeightAt(cam.x, cam.z) + player.eyeHeight();
          if (keys['Space'] && onGround) { vy = 5.2; onGround = false; audio.playJump(); }
          const wasAir = !onGround;
          vy -= 20.0 * dt;
          cam.y += vy * dt;
          if (cam.y <= groundEye) {
            cam.y = (onGround && groundEye - cam.y < 0.8) ? lerp(cam.y, groundEye, Math.min(1, dt * 18)) : groundEye;
            vy = 0; onGround = true;
            if (wasAir) audio.playLand();
          }
          cam.roll = lerp(cam.roll, 0, Math.min(1, dt * 8));
          audio.updateMotor(0, false, false);
          audio.updateSteps(moving, turbo, onGround, dt);
        }
      } else if (mode === 'bus' && activeBus) {
        // 乘坐校园观光摆渡车（沿真实山坡起伏巡航，视角可自由环顾）
        const seatFwdX = Math.sin(activeBus.yaw), seatFwdZ = -Math.cos(activeBus.yaw);
        cam.x = activeBus.x + seatFwdX * 0.35;
        cam.z = activeBus.z + seatFwdZ * 0.35;
        cam.y = activeBus.y + 1.82 + Math.sin(elapsed * 9) * 0.015;
        cam.roll = lerp(cam.roll, 0, Math.min(1, dt * 8));
        audio.updateMotor(activeBus.speed * 0.45, false, true);
        audio.updateSteps(false, false, true, dt);
      } else if (mode === 'bike' && activeBike && !window.__free) {
        // 共享电单车：真实上下坡重力 + 爬坡运动档 + 翘头
        const hAhead = world.walkHeightAt(cam.x + fwdX * 1.8, cam.z + fwdZ * 1.8);
        const hBehind = world.walkHeightAt(cam.x - fwdX * 1.8, cam.z - fwdZ * 1.8);
        const slope = (hAhead - hBehind) / 3.6; // tan(坡角)
        slopePct = slope * 100;

        const accel = turbo ? 19.0 : 13.5;
        const maxSpd = turbo ? 18.5 : 13.5;
        if (keys['KeyW'] || keys['ArrowUp']) bikeSpeed += accel * dt;
        else if (keys['KeyS'] || keys['ArrowDown']) bikeSpeed -= 21.0 * dt;
        else bikeSpeed *= Math.pow(0.24, dt);

        // 坡度重力影响（上坡微降速、下坡更丝滑）
        bikeSpeed -= slope * 11.5 * dt;
        bikeSpeed = clamp(bikeSpeed, -3.5, maxSpd + Math.max(0, -slope * 8));

        let steer = 0;
        if (keys['KeyA'] || keys['ArrowLeft']) steer -= 1;
        if (keys['KeyD'] || keys['ArrowRight']) steer += 1;
        const turnRate = (1.65 - Math.min(0.68, Math.abs(bikeSpeed) * 0.032)) * (bikeSpeed >= -0.1 ? 1 : -1);
        if (Math.abs(bikeSpeed) > 0.25) cam.yaw += steer * turnRate * dt;

        const targetRoll = steer * clamp(Math.abs(bikeSpeed) / 12, 0, 1) * 0.075;
        cam.roll = lerp(cam.roll, targetRoll, Math.min(1, dt * 8));

        const wantWheelie = !!keys['Space'] && (bikeSpeed > 0.6 || keys['KeyW'] || keys['ArrowUp']);
        wheelie = wantWheelie;
        if (wheelie) {
          if (bikeSpeed < 3.6) bikeSpeed = lerp(bikeSpeed, 4.2, Math.min(1, dt * 6));
          wheelieTime += dt;
          if (wheelieTime > bestWheelie) bestWheelie = wheelieTime;
          bikeSpeed = Math.min(maxSpd + 2.4, bikeSpeed + 3.0 * dt);
        } else {
          wheelieTime = 0;
        }
        bikeTerrainPitch = lerp(bikeTerrainPitch, clamp(Math.atan(slope), -0.32, 0.32), Math.min(1, dt * 8));
        const targetWhPitch = wheelie ? (0.50 + Math.sin(elapsed * 7.2) * 0.028) : 0;
        activeBike.pitch = lerp(activeBike.pitch, targetWhPitch, Math.min(1, dt * (wheelie ? 9.5 : 7.5)));
        activeBike.roll = cam.roll;
        player.state.bikePitch = activeBike.pitch;

        const bFwdX = Math.sin(cam.yaw), bFwdZ = -Math.cos(cam.yaw);
        const nx = cam.x + bFwdX * bikeSpeed * dt;
        const nz = cam.z + bFwdZ * bikeSpeed * dt;
        const [rx, rz] = resolve(nx, nz, 1.05);
        if (Math.hypot(rx - nx, rz - nz) > 0.05) bikeSpeed *= 0.35;
        cam.x = clamp(rx, -920, 920); cam.z = clamp(rz, -hh + 2, 520);
        const gy = world.walkHeightAt(cam.x, cam.z);
        cam.y = lerp(cam.y, gy + 1.48 + activeBike.pitch * 0.45, Math.min(1, dt * 16)) + Math.sin(elapsed * 18) * Math.min(0.014, Math.abs(bikeSpeed) * 0.001);
        if (!Number.isFinite(cam.y) || cam.y < gy + 1.28) cam.y = gy + 1.48;
        activeBike.x = rx; activeBike.z = rz; activeBike.yaw = cam.yaw;
        moving = Math.abs(bikeSpeed) > 0.3;
        audio.updateMotor(bikeSpeed, wheelie, true);
        audio.updateSteps(false, false, true, dt);
      } else if (mode === 'drone' || window.__free) {
        if (droneLerp && mode === 'drone') {
          droneLerp.t += dt;
          const u = clamp(droneLerp.t / droneLerp.dur, 0, 1);
          const s = u * u * (3 - 2 * u);
          cam.x = lerp(droneLerp.sx, droneLerp.ex, s);
          cam.y = lerp(droneLerp.sy, droneLerp.ey, s);
          cam.z = lerp(droneLerp.sz, droneLerp.ez, s);
          let dyaw = droneLerp.eyaw - droneLerp.syaw;
          while (dyaw > Math.PI) dyaw -= Math.PI * 2;
          while (dyaw < -Math.PI) dyaw += Math.PI * 2;
          cam.yaw = droneLerp.syaw + dyaw * s;
          cam.pitch = lerp(droneLerp.spitch, droneLerp.epitch, s);
          if (u >= 1) droneLerp = null;
        } else if (droneOrbit && mode === 'drone') {
          droneOrbitCenter.ang += dt * 0.14;
          cam.x = droneOrbitCenter.x + Math.cos(droneOrbitCenter.ang) * droneOrbitCenter.r;
          cam.z = droneOrbitCenter.z + Math.sin(droneOrbitCenter.ang) * droneOrbitCenter.r;
          cam.y = droneOrbitCenter.h;
          const dx = droneOrbitCenter.x - cam.x, dy = droneOrbitCenter.y - cam.y, dz = droneOrbitCenter.z - cam.z;
          cam.yaw = Math.atan2(dx, -dz);
          cam.pitch = Math.atan2(dy, Math.hypot(dx, dz));
        } else {
          const spd = turbo ? 82 : 34;
          const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
          let vx = 0, vyD = 0, vz = 0;
          if (keys['KeyW'] || keys['ArrowUp']) { vx += fwdX * cp; vyD += sp; vz += fwdZ * cp; }
          if (keys['KeyS'] || keys['ArrowDown']) { vx -= fwdX * cp; vyD -= sp; vz -= fwdZ * cp; }
          if (keys['KeyD'] || keys['ArrowRight']) { vx += rgtX; vz += rgtZ; }
          if (keys['KeyA'] || keys['ArrowLeft']) { vx -= rgtX; vz -= rgtZ; }
          if (keys['Space']) vyD += 1;
          if (keys['KeyC'] || keys['ControlLeft']) vyD -= 1;
          const vl = Math.hypot(vx, vyD, vz);
          const tvx = vl > 0 ? (vx / vl) * spd : 0;
          const tvy = vl > 0 ? (vyD / vl) * spd : 0;
          const tvz = vl > 0 ? (vz / vl) * spd : 0;
          const damp = Math.min(1, dt * 7.5);
          droneVel.x = lerp(droneVel.x, tvx, damp);
          droneVel.y = lerp(droneVel.y, tvy, damp);
          droneVel.z = lerp(droneVel.z, tvz, damp);
          cam.x += droneVel.x * dt;
          cam.y += droneVel.y * dt;
          cam.z += droneVel.z * dt;
          if (!window.__free) {
            cam.x = clamp(cam.x, -980, 980);
            cam.z = clamp(cam.z, -620, 620);
            const minH = terrain.heightAt(cam.x, cam.z) + 3.0;
            cam.y = clamp(cam.y, minH, 520);
          }
          if (vl > 0) { droneActivePreset = -1; }
        }
        if (droneStatsEl && mode === 'drone') {
          const asl = Math.round(terrain.aslAt(cam.x, cam.z) + (cam.y - terrain.heightAt(cam.x, cam.z)));
          const agl = Math.max(0, Math.round(cam.y - terrain.heightAt(cam.x, cam.z)));
          droneStatsEl.textContent = '海拔 ' + asl + 'm · 距地 ' + agl + 'm · 焦段 ' + Math.round(fovDeg) + '°';
        }
        cam.roll = lerp(cam.roll, 0, Math.min(1, dt * 8));
        audio.updateMotor(0, false, false);
        audio.updateSteps(false, false, true, dt);
      } else {
        // 步行 / 个人校园小电驴（精确贴合山坡高度，看台落座时按 WASD/Space 自动起身！）
        let mx = 0, mz = 0;
        if (keys['KeyW'] || keys['ArrowUp']) { mx += fwdX; mz += fwdZ; }
        if (keys['KeyS'] || keys['ArrowDown']) { mx -= fwdX; mz -= fwdZ; }
        if (keys['KeyD'] || keys['ArrowRight']) { mx += rgtX; mz += rgtZ; }
        if (keys['KeyA'] || keys['ArrowLeft']) { mx -= rgtX; mz -= rgtZ; }
        const ml = Math.hypot(mx, mz);
        if (player.state.sitting && (ml > 0 || keys['Space'])) {
          player.standUp();
        }
        if (player.state.sitting) {
          walkBob = 0;
          cam.x = player.state.sitAnchorX;
          cam.z = player.state.sitAnchorZ;
          cam.y = player.state.sitAnchorY + player.eyeHeight();
          vy = 0; onGround = true;
          cam.roll = lerp(cam.roll, 0, Math.min(1, dt * 8));
          bikeTerrainPitch = lerp(bikeTerrainPitch, 0, Math.min(1, dt * 8));
          audio.updateMotor(0, false, false);
          audio.updateSteps(false, false, true, dt);
        } else {
        const scooterMult = player.state.personalScooterOn ? 2.0 : 1.0;
        const spd = (turbo ? 10.0 : 5.0) * scooterMult * gameplay.getSpeedBuffMult();
        if (ml > 0) {
          moving = true; curMoveSpd = spd;
          player.state.moveYaw = Math.atan2(mx, -mz);
          const [rx, rz] = resolve(cam.x + (mx / ml) * spd * dt, cam.z + (mz / ml) * spd * dt, 0.65);
          cam.x = rx; cam.z = rz;
          walkBob += dt * (turbo ? 13 : 8.5);
        } else {
          walkBob = 0;
        }
        cam.x = clamp(cam.x, -920, 920);
        cam.z = clamp(cam.z, -hh + 2, 520);
        const eh = player.eyeHeight();
        const groundEye = world.walkHeightAt(cam.x, cam.z, cam.y - eh) + eh;
        if (keys['Space'] && onGround) { vy = 6.8; onGround = false; audio.playJump(); }
        const wasAir = !onGround;
        vy -= 22.0 * dt;
        cam.y += vy * dt;
        if (!Number.isFinite(cam.y) || cam.y <= groundEye) {
          cam.y = (onGround && Number.isFinite(cam.y) && groundEye - cam.y < 1.2) ? lerp(cam.y, groundEye, Math.min(1, dt * 22)) : groundEye;
          if (!Number.isFinite(cam.y) || cam.y < groundEye - 0.15) cam.y = groundEye;
          vy = 0; onGround = true;
          if (wasAir) audio.playLand();
        }
        cam.roll = lerp(cam.roll, 0, Math.min(1, dt * 8));
        bikeTerrainPitch = lerp(bikeTerrainPitch, 0, Math.min(1, dt * 8));
        audio.updateMotor(player.state.personalScooterOn && moving ? spd * 0.7 : 0, false, player.state.personalScooterOn);
        audio.updateSteps(moving && !player.state.personalScooterOn, turbo, onGround, dt);
        }
      }
    }

    // 同步 3D 角色状态（脚底坐标、朝向、动画相位；骑共享车/乘摆渡车时人物严格绑定车身朝向！）
    if (!player.state.lerpActive) {
      player.state.x = cam.x;
      player.state.z = cam.z;
      player.state.y = cam.y - (mode === 'bike' ? 1.48 : (mode === 'bus' ? 1.45 : player.eyeHeight()));
      player.state.yaw = cam.yaw;
      if (mode === 'bike' && activeBike) {
        player.state.bodyYaw = activeBike.yaw;
        player.state.moveYaw = activeBike.yaw;
        player.state.bikePitch = activeBike.pitch || 0;
      } else if (mode === 'bus' && activeBus) {
        player.state.bodyYaw = activeBus.yaw;
        player.state.moveYaw = activeBus.yaw;
        player.state.bikePitch = 0;
      } else {
        player.state.bikePitch = 0;
      }
      player.state.pitch = cam.pitch;
      player.state.onGround = onGround;
      player.state.moving = moving;
      player.state.speed = curMoveSpd;
      player.state.walkPhase = walkBob;
    }

    if (!inDorm416 && !inDormRooms && !activeRoom && modeManager.mode !== 'MENU') checkLandmarks();

    const targetFov = mode === 'drone' ? droneTargetFov : (mode === 'bike' ? (70 + clamp(Math.abs(bikeSpeed) * 0.55, 0, 10)) : 70);
    fovDeg = lerp(fovDeg, targetFov, Math.min(1, dt * 6));
    const fovRad = fovDeg * Math.PI / 180;
    const aspect = canvas.width / Math.max(1, canvas.height);

    const pitchEff = clamp(cam.pitch + (mode === 'bike' && activeBike ? activeBike.pitch * 0.55 + bikeTerrainPitch * 0.45 : 0), -1.48, 1.48);
    const eyeYFirst = cam.y + (mode === 'walk' && !player.state.personalScooterOn && onGround && moving && player.state.viewBlend < 0.2 ? Math.sin(walkBob) * 0.045 : 0);
    const camPose = player.computeCamera(
      { x: cam.x, y: eyeYFirst, z: cam.z, yaw: cam.yaw, pitch: pitchEff, roll: cam.roll },
      inDorm416 || inDormRooms || inTimeCapsule || !!activeRoom,
      mode,
      activeRoom ? activeRoom.bounds : null
    );
    const eyePos = camPose.eye;
    const eyeY = eyePos[1];
    const cr = Math.cos(camPose.roll), sr = Math.sin(camPose.roll);
    const worldUp = [Math.cos(camPose.yaw) * sr, cr, Math.sin(camPose.yaw) * sr];
    const proj = perspective(fovRad, aspect, 0.14, 5800);
    const view = lookAt(eyePos, camPose.target, worldUp);
    const mvp = mul(proj, view);
    window.__mvp = mvp;

    const camRight = [view[0], view[4], view[8]];
    const camUp = [view[1], view[5], view[9]];
    const camFwd = [-view[2], -view[6], -view[10]];

    const skyState = computeSkyAndLight(timeOfDay, rainLevel, mistLevel, superSunsetLevel);

    const dynVerts = world.buildDynamicVerts(
      elapsed,
      (activeBike && !camPose.showAvatar) ? activeBike.id : -1,
      activeBus ? activeBus.id : -1,
      dyn => {
        if (!inDorm416 && !activeRoom) {
          if (camPose.showAvatar) player.appendAvatarMesh(dyn, elapsed, (mode === 'bike' && !!activeBike) || (mode === 'bus' && !!activeBus));
          gameplay.appendFireworkVerts(dyn);
          easterEggs.appendEggVerts(dyn, elapsed);
        }
      },
      (inDorm416 || activeRoom) ? 0 : rainLevel,
      assamMode
    );
    const dynCount = dynVerts.length / STRIDE;
    if (dynVerts.length > dynScratch.length) dynScratch = new Float32Array(Math.ceil(dynVerts.length * 1.35));
    dynScratch.set(dynVerts);
    gl.bindBuffer(gl.ARRAY_BUFFER, dynBuf);
    if (dynVerts.length > dynCap) {
      dynCap = dynScratch.length;
      gl.bufferData(gl.ARRAY_BUFFER, dynScratch, gl.DYNAMIC_DRAW);
    } else if (dynVerts.length > 0) {
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, dynScratch.subarray(0, dynVerts.length));
    }

    const ringVerts = world.buildBeaconRings(elapsed, arr => {
      if (!inDorm416 && !activeRoom) {
        player.appendAuraDecals(arr, elapsed);
        gameplay.appendPillarDecals(arr, elapsed);
        easterEggs.appendEggDecals(arr, elapsed);
      }
    });
    const ringCount = ringVerts.length / 7;
    if (ringVerts.length > ringScratch.length) ringScratch = new Float32Array(Math.ceil(ringVerts.length * 1.35));
    ringScratch.set(ringVerts);
    gl.bindBuffer(gl.ARRAY_BUFFER, beaconRingBuf);
    if (ringVerts.length > ringCap) {
      ringCap = ringScratch.length;
      gl.bufferData(gl.ARRAY_BUFFER, ringScratch, gl.DYNAMIC_DRAW);
    } else if (ringVerts.length > 0) {
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, ringScratch.subarray(0, ringVerts.length));
    }

    /* ---------------- 渲染管线 ---------------- */
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);

    if (inTimeCapsule) {
      // 独立 3D「时光隧道」高清记忆展馆渲染管线（深邃星空蓝金氛围 + 高清无模糊实拍画廊）
      const tcLight = [0.20, 0.92, 0.34];
      const tcSunCol = [0.86, 0.88, 0.94];
      const tcSkyAmb = [0.58, 0.62, 0.72];
      const tcGndAmb = [0.30, 0.34, 0.42];
      const tcFogCol = [0.03, 0.05, 0.10];
      gl.clearColor(tcFogCol[0], tcFogCol[1], tcFogCol[2], 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
      gl.useProgram(prog);
      gl.activeTexture(gl.TEXTURE4);
      gl.bindTexture(gl.TEXTURE_2D, detailTex);
      gl.uniform1i(U.uDetailTex, 4);
      gl.uniformMatrix4fv(U.uMVP, false, mvp);
      gl.uniformMatrix4fv(U.uLightVP, false, IDENT_MAT4);
      gl.uniform1f(U.uShadowEnabled, 0);
      gl.uniform1f(U.uShadowStrength, 0);
      gl.uniform1f(U.uPostFx, 0);
      gl.uniform3f(U.uCam, eyePos[0], eyePos[1], eyePos[2]);
      gl.uniform3fv(U.uLight, tcLight);
      gl.uniform3fv(U.uSunCol, tcSunCol);
      gl.uniform3fv(U.uSkyAmb, tcSkyAmb);
      gl.uniform3fv(U.uGndAmb, tcGndAmb);
      gl.uniform3fv(U.uFogCol, tcFogCol);
      gl.uniform1f(U.uFogNear, 28.0);
      gl.uniform1f(U.uFogFar, 96.0);
      gl.uniform1f(U.uExposure, 1.08);
      gl.uniform1f(U.uNight, 0.35);
      gl.uniform1f(U.uLateNight, 0.0);
      gl.uniform1f(U.uRain, 0.0);
      gl.uniform1f(U.uTime, elapsed);
      gl.uniform4fv(U.uSeasonW, seasonW);
      gl.uniform2f(U.uHalfSize, hw, hh);
      gl.uniform1f(U.uFlat, 0);
      gl.uniform1f(U.uUseTex, 0);
      const rm = timeCapsule.getRoomMesh();
      if (rm.count > 0) {
        gl.bindBuffer(gl.ARRAY_BUFFER, rm.buf);
        bindMainLayout();
        gl.drawArrays(gl.TRIANGLES, 0, rm.count);
      }
      const pm = timeCapsule.getPhotoMesh();
      if (pm.count > 0) {
        gl.useProgram(signProg);
        gl.uniformMatrix4fv(SGU.uMVP, false, mvp);
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, pm.tex);
        gl.uniform1i(SGU.uSignTex, 2);
        gl.uniform3fv(SGU.uLight, tcLight);
        gl.uniform3fv(SGU.uSunCol, [0.95, 0.95, 0.96]);
        gl.uniform3fv(SGU.uSkyAmb, [0.78, 0.78, 0.80]);
        gl.uniform3fv(SGU.uGndAmb, [0.52, 0.52, 0.54]);
        gl.uniform3fv(SGU.uFogCol, tcFogCol);
        gl.uniform1f(SGU.uFogNear, 34.0);
        gl.uniform1f(SGU.uFogFar, 110.0);
        gl.uniform1f(SGU.uNight, 0.12);
        gl.uniform3f(SGU.uCam, eyePos[0], eyePos[1], eyePos[2]);
        gl.bindBuffer(gl.ARRAY_BUFFER, pm.buf);
        bindSignLayout();
        gl.drawArrays(gl.TRIANGLES, 0, pm.count);
      }
    } else if (inDorm416) {
      // 四岭十栋 4F 独立室内渲染管线（真实宿舍走廊微暗冷白荧光+绿光应急氛围）
      const inLight = [0.22, 0.90, 0.38];
      const inSunCol = [0.66, 0.70, 0.74];
      const inSkyAmb = [0.46, 0.50, 0.52];
      const inGndAmb = [0.24, 0.27, 0.28];
      const inFogCol = [0.03, 0.06, 0.055];
      gl.clearColor(inFogCol[0], inFogCol[1], inFogCol[2], 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);

      const inDynCount = dorm416.buildDynamicBuffer();

      gl.useProgram(prog);
      gl.activeTexture(gl.TEXTURE4);
      gl.bindTexture(gl.TEXTURE_2D, detailTex);
      gl.uniform1i(U.uDetailTex, 4);
      gl.uniformMatrix4fv(U.uMVP, false, mvp);
      gl.uniformMatrix4fv(U.uLightVP, false, IDENT_MAT4);
      gl.uniform1f(U.uShadowEnabled, 0);
      gl.uniform1f(U.uShadowStrength, 0);
      gl.uniform1f(U.uPostFx, 0);
      gl.uniform3f(U.uCam, eyePos[0], eyePos[1], eyePos[2]);
      gl.uniform3fv(U.uLight, inLight);
      gl.uniform3fv(U.uSunCol, inSunCol);
      gl.uniform3fv(U.uSkyAmb, inSkyAmb);
      gl.uniform3fv(U.uGndAmb, inGndAmb);
      gl.uniform3fv(U.uFogCol, inFogCol);
      gl.uniform1f(U.uFogNear, 12.0);
      gl.uniform1f(U.uFogFar, 36.0);
      gl.uniform1f(U.uExposure, 1.06);
      gl.uniform1f(U.uNight, 0.28);
      gl.uniform1f(U.uRain, 0.0);
      gl.uniform1f(U.uTime, elapsed);
      gl.uniform4fv(U.uSeasonW, seasonW);
      gl.uniform2f(U.uHalfSize, hw, hh);
      gl.uniform1f(U.uFlat, 0);
      gl.uniform1f(U.uUseTex, 0);

      gl.bindBuffer(gl.ARRAY_BUFFER, dorm416.staticBuf);
      bindMainLayout();
      gl.drawArrays(gl.TRIANGLES, 0, dorm416.staticCount);

      if (inDynCount > 0) {
        gl.bindBuffer(gl.ARRAY_BUFFER, dorm416.dynBuf);
        bindMainLayout();
        gl.drawArrays(gl.TRIANGLES, 0, inDynCount);
      }

      if (dorm416.signCount > 0) {
        gl.useProgram(signProg);
        gl.uniformMatrix4fv(SGU.uMVP, false, mvp);
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, signage.tex);
        gl.uniform1i(SGU.uSignTex, 2);
        gl.uniform3fv(SGU.uLight, inLight);
        gl.uniform3fv(SGU.uSunCol, inSunCol);
        gl.uniform3fv(SGU.uSkyAmb, inSkyAmb);
        gl.uniform3fv(SGU.uGndAmb, inGndAmb);
        gl.uniform3fv(SGU.uFogCol, inFogCol);
        gl.uniform1f(SGU.uFogNear, 12.0);
        gl.uniform1f(SGU.uFogFar, 36.0);
        gl.uniform1f(SGU.uNight, 0.28);
        gl.uniform3f(SGU.uCam, eyePos[0], eyePos[1], eyePos[2]);
        gl.bindBuffer(gl.ARRAY_BUFFER, dorm416.signBuf);
        bindSignLayout();
        gl.drawArrays(gl.TRIANGLES, 0, dorm416.signCount);

        // 416 像素画合照独立锐利渲染（NEAREST 采样）
        if (dorm416.photoCount > 0) {
          gl.bindTexture(gl.TEXTURE_2D, dorm416.photoTex);
          gl.bindBuffer(gl.ARRAY_BUFFER, dorm416.photoBuf);
          bindSignLayout();
          gl.drawArrays(gl.TRIANGLES, 0, dorm416.photoCount);
        }
        // 41#-42# 大房间像素画廊（单张图集 18 幅像素画一次绘制）
        if (dorm416.galleryCount > 0) {
          gl.bindTexture(gl.TEXTURE_2D, dorm416.galleryTex);
          gl.bindBuffer(gl.ARRAY_BUFFER, dorm416.galleryBuf);
          bindSignLayout();
          gl.drawArrays(gl.TRIANGLES, 0, dorm416.galleryCount);
        }
        // 41#-42# 中央镇馆大表框
        if (dorm416.heroCount > 0) {
          gl.bindTexture(gl.TEXTURE_2D, dorm416.heroTex);
          gl.bindBuffer(gl.ARRAY_BUFFER, dorm416.heroBuf);
          bindSignLayout();
          gl.drawArrays(gl.TRIANGLES, 0, dorm416.heroCount);
        }
      }
      window.__drawInfo = { inDorm416: true, staticCount: dorm416.staticCount, signCount: dorm416.signCount, err: gl.getError() };
    } else if (inDormRooms) {
      // 标准 6 层学生宿舍楼独立室内渲染管线（明亮温暖宿舍光照，与 416 彩蛋完全隔离！）
      const dl = dormRooms.light;
      gl.clearColor(dl.fog[0], dl.fog[1], dl.fog[2], 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
      gl.useProgram(prog);
      gl.activeTexture(gl.TEXTURE4);
      gl.bindTexture(gl.TEXTURE_2D, detailTex);
      gl.uniform1i(U.uDetailTex, 4);
      gl.uniformMatrix4fv(U.uMVP, false, mvp);
      gl.uniformMatrix4fv(U.uLightVP, false, IDENT_MAT4);
      gl.uniform1f(U.uShadowEnabled, 0);
      gl.uniform1f(U.uShadowStrength, 0);
      gl.uniform1f(U.uPostFx, 0);
      gl.uniform3f(U.uCam, eyePos[0], eyePos[1], eyePos[2]);
      gl.uniform3fv(U.uLight, dl.dir);
      gl.uniform3fv(U.uSunCol, dl.sun);
      gl.uniform3fv(U.uSkyAmb, dl.sky);
      gl.uniform3fv(U.uGndAmb, dl.gnd);
      gl.uniform3fv(U.uFogCol, dl.fog);
      gl.uniform1f(U.uFogNear, 18.0);
      gl.uniform1f(U.uFogFar, 52.0);
      gl.uniform1f(U.uExposure, 1.08);
      gl.uniform1f(U.uNight, 0.12);
      gl.uniform1f(U.uLateNight, 0.0);
      gl.uniform1f(U.uRain, 0.0);
      gl.uniform1f(U.uAssam, 0.0);
      gl.uniform1f(U.uDrone, 0.0);
      gl.uniform1f(U.uTime, elapsed);
      gl.uniform4fv(U.uSeasonW, seasonW);
      gl.uniform2f(U.uHalfSize, hw, hh);
      gl.uniform1f(U.uFlat, 0);
      gl.uniform1f(U.uUseTex, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, dormRooms.staticBuf);
      bindMainLayout();
      gl.drawArrays(gl.TRIANGLES, 0, dormRooms.staticCount);
      const dormDynCount = dormRooms.buildDynamicBuffer(cam.y - player.eyeHeight());
      if (dormDynCount > 0) {
        gl.bindBuffer(gl.ARRAY_BUFFER, dormRooms.dynBuf);
        bindMainLayout();
        gl.drawArrays(gl.TRIANGLES, 0, dormDynCount);
      }
      if (camPose.showAvatar) {
        const avVerts = [];
        player.appendAvatarMesh(avVerts, elapsed, false);
        if (avVerts.length > 0) {
          if (avVerts.length > dynScratch.length) dynScratch = new Float32Array(Math.ceil(avVerts.length * 1.35));
          dynScratch.set(avVerts);
          gl.bindBuffer(gl.ARRAY_BUFFER, dynBuf);
          if (avVerts.length > dynCap) { dynCap = dynScratch.length; gl.bufferData(gl.ARRAY_BUFFER, dynScratch, gl.DYNAMIC_DRAW); }
          else { gl.bufferSubData(gl.ARRAY_BUFFER, 0, dynScratch.subarray(0, avVerts.length)); }
          bindMainLayout();
          gl.drawArrays(gl.TRIANGLES, 0, avVerts.length / STRIDE);
        }
      }
      window.__drawInfo = { inDormRooms: true, floor: dormRooms.currentFloorFromY(cam.y - player.eyeHeight()) + 1 };
    } else if (activeRoom) {
      // 3 间实拍教室独立室内渲染管线（专业课机房 / 阶梯合堂大教室 / 智慧多媒体小教室）
      const rl = activeRoom.light;
      gl.clearColor(rl.fog[0], rl.fog[1], rl.fog[2], 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);

      gl.useProgram(prog);
      gl.activeTexture(gl.TEXTURE4);
      gl.bindTexture(gl.TEXTURE_2D, detailTex);
      gl.uniform1i(U.uDetailTex, 4);
      gl.uniformMatrix4fv(U.uMVP, false, mvp);
      gl.uniformMatrix4fv(U.uLightVP, false, IDENT_MAT4);
      gl.uniform1f(U.uShadowEnabled, 0);
      gl.uniform1f(U.uShadowStrength, 0);
      gl.uniform1f(U.uPostFx, 0);
      gl.uniform3f(U.uCam, eyePos[0], eyePos[1], eyePos[2]);
      gl.uniform3fv(U.uLight, rl.dir);
      gl.uniform3fv(U.uSunCol, rl.sun);
      gl.uniform3fv(U.uSkyAmb, rl.sky);
      gl.uniform3fv(U.uGndAmb, rl.gnd);
      gl.uniform3fv(U.uFogCol, rl.fog);
      gl.uniform1f(U.uFogNear, 18.0);
      gl.uniform1f(U.uFogFar, 55.0);
      gl.uniform1f(U.uExposure, 1.08);
      gl.uniform1f(U.uNight, 0.20);
      gl.uniform1f(U.uRain, 0.0);
      gl.uniform1f(U.uAssam, 0.0);
      gl.uniform1f(U.uDrone, 0.0);
      gl.uniform1f(U.uTime, elapsed);
      gl.uniform4fv(U.uSeasonW, seasonW);
      gl.uniform2f(U.uHalfSize, hw, hh);
      gl.uniform1f(U.uFlat, 0);
      gl.uniform1f(U.uUseTex, 0);

      gl.bindBuffer(gl.ARRAY_BUFFER, activeRoom.staticBuf);
      bindMainLayout();
      gl.drawArrays(gl.TRIANGLES, 0, activeRoom.staticCount);

      // 室内第三人称也渲染 3D 学生角色（复用 dynScratch + bufferSubData 避免每帧重分配显存！）
      if (camPose.showAvatar) {
        const avVerts = [];
        player.appendAvatarMesh(avVerts, elapsed, false);
        if (avVerts.length > 0) {
          if (avVerts.length > dynScratch.length) dynScratch = new Float32Array(Math.ceil(avVerts.length * 1.35));
          dynScratch.set(avVerts);
          gl.bindBuffer(gl.ARRAY_BUFFER, dynBuf);
          if (avVerts.length > dynCap) {
            dynCap = dynScratch.length;
            gl.bufferData(gl.ARRAY_BUFFER, dynScratch, gl.DYNAMIC_DRAW);
          } else {
            gl.bufferSubData(gl.ARRAY_BUFFER, 0, dynScratch.subarray(0, avVerts.length));
          }
          bindMainLayout();
          gl.drawArrays(gl.TRIANGLES, 0, avVerts.length / STRIDE);
        }
      }

      if (activeRoom.signCount > 0) {
        gl.useProgram(signProg);
        gl.uniformMatrix4fv(SGU.uMVP, false, mvp);
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, signage.tex);
        gl.uniform1i(SGU.uSignTex, 2);
        gl.uniform3fv(SGU.uLight, rl.dir);
        gl.uniform3fv(SGU.uSunCol, rl.sun);
        gl.uniform3fv(SGU.uSkyAmb, rl.sky);
        gl.uniform3fv(SGU.uGndAmb, rl.gnd);
        gl.uniform3fv(SGU.uFogCol, rl.fog);
        gl.uniform1f(SGU.uFogNear, 18.0);
        gl.uniform1f(SGU.uFogFar, 55.0);
        gl.uniform1f(SGU.uNight, 0.20);
        gl.uniform3f(SGU.uCam, eyePos[0], eyePos[1], eyePos[2]);
        gl.bindBuffer(gl.ARRAY_BUFFER, activeRoom.signBuf);
        bindSignLayout();
        gl.drawArrays(gl.TRIANGLES, 0, activeRoom.signCount);
      }
      window.__drawInfo = { inClassroom: activeRoom.id, staticCount: activeRoom.staticCount, signCount: activeRoom.signCount, err: gl.getError() };
    } else {
    const wantShadowMap = (qualityLevel !== 'std') && skyState.shadowAlpha > 0.01 && !window.__skipBuild && !window.__skipShadows;
    let lightVP = IDENT_MAT4;
    let curSmSize = qualityLevel === 'cine' ? 2048 : 1024;
    if (wantShadowMap) {
      // Pass 0: 真·深度阴影贴图（围绕相机前方区域自动聚焦 + 纹素对齐防抖动）
      ensureShadowFbo(curSmSize);
      const smRadius = (mode === 'drone') ? 260.0 : 125.0;
      const focusDist = smRadius * 0.36;
      const fx = eyePos[0] + camFwd[0] * focusDist;
      const fy = Math.max(-10, Math.min(80, eyePos[1] - 4.0));
      const fz = eyePos[2] + camFwd[2] * focusDist;
      const sdx = skyState.sunDir[0], sdy = Math.max(0.18, skyState.sunDir[1]), sdz = skyState.sunDir[2];
      const slen = Math.hypot(sdx, sdy, sdz) || 1;
      const lx = sdx / slen, ly = sdy / slen, lz = sdz / slen;
      const lEye = [fx + lx * 210.0, fy + ly * 210.0, fz + lz * 210.0];
      const lUp = Math.abs(ly) > 0.96 ? [0, 0, 1] : [0, 1, 0];
      const lView = lookAt(lEye, [fx, fy, fz], lUp);
      // 纹素对齐消除移动时的阴影边缘锯齿闪烁
      const texelWorld = (smRadius * 2.0) / curSmSize;
      const sxSnap = Math.round(lView[12] / texelWorld) * texelWorld;
      const sySnap = Math.round(lView[13] / texelWorld) * texelWorld;
      lView[12] = sxSnap;
      lView[13] = sySnap;
      const lProj = ortho(-smRadius, smRadius, -smRadius, smRadius, 12.0, 460.0);
      lightVP = mul(lProj, lView);

      gl.bindFramebuffer(gl.FRAMEBUFFER, smFbo);
      gl.viewport(0, 0, curSmSize, curSmSize);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(1.8, 3.0);
      gl.useProgram(smProg);
      gl.uniformMatrix4fv(SMU.uLightMVP, false, lightVP);
      gl.activeTexture(gl.TEXTURE4);
      gl.bindTexture(gl.TEXTURE_2D, detailTex);
      gl.uniform1i(SMU.uDetailTex, 4);

      gl.bindBuffer(gl.ARRAY_BUFFER, buildingBuf);
      bindShadowMapLayout();
      const smDrawN = window.__buildCount ? Math.min(window.__buildCount, buildingCount) : buildingCount;
      gl.drawArrays(gl.TRIANGLES, 0, smDrawN);
      if (dynCount > 0) {
        gl.bindBuffer(gl.ARRAY_BUFFER, dynBuf);
        bindShadowMapLayout();
        gl.drawArrays(gl.TRIANGLES, 0, dynCount);
      }
      gl.disable(gl.POLYGON_OFFSET_FILL);
    }

    const wantPostFx = (qualityLevel !== 'std');
    if (wantPostFx) ensurePostFbos(canvas.width, canvas.height);
    const usePostFx = wantPostFx && fxReady;

    gl.bindFramebuffer(gl.FRAMEBUFFER, usePostFx ? sceneFbo : null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(skyState.fogCol[0], skyState.fogCol[1], skyState.fogCol[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);

    // Pass 1: 动态天穹
    if (!window.__skipSky) {
      gl.useProgram(skyProg);
      gl.disable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.uniform3fv(SU.uCamFwd, camFwd);
      gl.uniform3fv(SU.uCamRight, camRight);
      gl.uniform3fv(SU.uCamUp, camUp);
      gl.uniform1f(SU.uTanHalfFov, Math.tan(fovRad * 0.5));
      gl.uniform1f(SU.uAspect, aspect);
      gl.uniform3fv(SU.uSunDir, skyState.sunDir);
      gl.uniform3fv(SU.uZenith, skyState.zenith);
      gl.uniform3fv(SU.uHorizon, skyState.horizon);
      gl.uniform3fv(SU.uSunCol, skyState.sunCol);
      gl.uniform1f(SU.uNight, skyState.nightF);
      gl.uniform1f(SU.uRain, rainLevel);
      gl.uniform1f(SU.uMist, mistLevel);
      gl.uniform1f(SU.uSuperSunset, superSunsetLevel);
      gl.uniform1f(SU.uTime, elapsed);
      gl.bindBuffer(gl.ARRAY_BUFFER, skyBuf);
      for (let loc = 1; loc <= 5; loc++) gl.disableVertexAttribArray(loc);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.depthMask(true);
      gl.enable(gl.DEPTH_TEST);
    }

    // Pass 2: 真实 3D 山体坡度地形 + 远山裙边
    gl.useProgram(prog);
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, detailTex);
    gl.uniform1i(U.uDetailTex, 4);
    gl.uniformMatrix4fv(U.uMVP, false, mvp);
    gl.uniformMatrix4fv(U.uLightVP, false, lightVP);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, smDepthTex || tex);
    gl.uniform1i(U.uShadowMap, 3);
    gl.uniform1f(U.uShadowEnabled, wantShadowMap ? 1.0 : 0.0);
    gl.uniform1f(U.uShadowStrength, wantShadowMap ? Math.min(0.74, skyState.shadowAlpha * 2.15) : 0.0);
    gl.uniform1f(U.uShadowTexel, 1.0 / Math.max(512, curSmSize));
    gl.uniform1f(U.uPostFx, usePostFx ? 1.0 : 0.0);
    gl.uniform3f(U.uCam, eyePos[0], eyePos[1], eyePos[2]);
    gl.uniform3fv(U.uLight, skyState.sunDir);
    gl.uniform3fv(U.uSunCol, skyState.sunCol);
    gl.uniform3fv(U.uSkyAmb, skyState.skyAmb);
    gl.uniform3fv(U.uGndAmb, skyState.gndAmb);
    gl.uniform3fv(U.uFogCol, skyState.fogCol);
    gl.uniform1f(U.uFogNear, (mode === 'drone' ? 1350 : 560) * (1.0 - rainLevel * 0.35));
    gl.uniform1f(U.uFogFar, (mode === 'drone' ? 5200 : 2300) * (1.0 - rainLevel * 0.30));
    gl.uniform1f(U.uExposure, skyState.exposure);
    const hMod = ((timeOfDay % 24) + 24) % 24;
    const lateNightF = (hMod < 5.3) ? 1.0 : (hMod >= 23.75 ? clamp((hMod - 23.75) / 0.25, 0, 1) : 0.0);
    gl.uniform1f(U.uNight, skyState.nightF);
    gl.uniform1f(U.uLateNight, lateNightF);
    gl.uniform1f(U.uRain, rainLevel);
    gl.uniform1f(U.uMist, mistLevel);
    gl.uniform1f(U.uSuperSunset, superSunsetLevel);
    gl.uniform1f(U.uAssam, assamMode ? 1.0 : 0.0);
    gl.uniform1f(U.uDrone, mode === 'drone' ? 1.0 : 0.0);
    gl.uniform1f(U.uTime, elapsed);
    gl.uniform4fv(U.uSeasonW, seasonW);
    gl.uniform2f(U.uHalfSize, hw, hh);
    gl.uniform1f(U.uFlat, window.__flat ? 1 : 0);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1i(U.uTex, 0);
    gl.uniform1f(U.uUseTex, 1);
    gl.bindBuffer(gl.ARRAY_BUFFER, groundBuf);
    bindMainLayout();
    if (!window.__skipGround) {
      // 底层地形做轻微深度偏移，同时写入模板值 1（限定 Pass 4 阴影只画在地表，绝不画到天空！）
      gl.enable(gl.STENCIL_TEST);
      gl.stencilMask(0xFF);
      gl.stencilFunc(gl.ALWAYS, 1, 0xFF);
      gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(2.0, 4.0);
      gl.drawArrays(gl.TRIANGLES, 0, groundVertCount);
      gl.disable(gl.POLYGON_OFFSET_FILL);
      gl.disable(gl.STENCIL_TEST);
    }

    // Pass 3: 贴合山坡的地面接触 AO
    if (aoCount > 0 && !window.__skipGround) {
      gl.useProgram(decalProg);
      gl.uniformMatrix4fv(DU.uMVP, false, mvp);
      gl.uniform1f(DU.uAlphaScale, 1.0 - skyState.nightF * 0.45);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      gl.bindBuffer(gl.ARRAY_BUFFER, aoBuf);
      bindDecalLayout();
      gl.drawArrays(gl.TRIANGLES, 0, aoCount);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }

    // Pass 4: 贴合 3D 山体坡度的实时投影阴影（仅在标准画质未启用深度 Shadow Map 时作为回退）
    if (!wantShadowMap && skyState.shadowAlpha > 0.01 && !window.__skipBuild && !window.__skipShadows) {
      gl.useProgram(shadowProg);
      gl.uniformMatrix4fv(SHU.uMVP, false, mvp);
      gl.uniform3fv(SHU.uSunDir, skyState.sunDir);
      gl.uniform4f(SHU.uShadowCol, 0.04, 0.07, 0.14, skyState.shadowAlpha);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, heightTex);
      gl.uniform1i(SHU.uHeightTex, 1);
      gl.uniform2f(SHU.uHalfSize, hw, hh);
      gl.uniform2f(SHU.uHeightRange, terrain.minM, terrain.maxM);
      gl.uniform2f(SHU.uGridSize, terrain.cols, terrain.rows);

      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.enable(gl.STENCIL_TEST);
      gl.stencilMask(0xFF);
      gl.stencilFunc(gl.EQUAL, 1, 0xFF);
      gl.stencilOp(gl.KEEP, gl.KEEP, gl.INCR);
      gl.depthMask(false);

      gl.bindBuffer(gl.ARRAY_BUFFER, buildingBuf);
      bindPosOnlyLayout();
      gl.drawArrays(gl.TRIANGLES, 0, buildingCount);
      if (dynCount > 0) {
        gl.bindBuffer(gl.ARRAY_BUFFER, dynBuf);
        bindPosOnlyLayout();
        gl.drawArrays(gl.TRIANGLES, 0, dynCount);
      }

      gl.depthMask(true);
      gl.disable(gl.STENCIL_TEST);
      gl.disable(gl.BLEND);
    }

    // Pass 5: 夜间路灯光晕 + 打卡点光环
    if (!window.__skipGround) {
      gl.useProgram(decalProg);
      gl.uniformMatrix4fv(DU.uMVP, false, mvp);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.depthMask(false);
      if (lightCount > 0 && skyState.nightF > 0.04) {
        gl.uniform1f(DU.uAlphaScale, skyState.nightF * (2.05 + rainLevel * 0.65));
        gl.bindBuffer(gl.ARRAY_BUFFER, lightBuf);
        bindDecalLayout();
        gl.drawArrays(gl.TRIANGLES, 0, lightCount);
      }
      if (ringCount > 0) {
        gl.uniform1f(DU.uAlphaScale, 0.95);
        gl.bindBuffer(gl.ARRAY_BUFFER, beaconRingBuf);
        bindDecalLayout();
        gl.drawArrays(gl.TRIANGLES, 0, ringCount);
      }
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }

    // Pass 6: 建筑、光明顶、金色灯带、树木、路灯、电单车、摆渡车与信标
    gl.useProgram(prog);
    gl.uniform1f(U.uUseTex, 0);
    if (window.__noDepth) gl.disable(gl.DEPTH_TEST);
    if (!window.__skipBuild) {
      gl.bindBuffer(gl.ARRAY_BUFFER, buildingBuf);
      bindMainLayout();
      const drawN = window.__buildCount ? Math.min(window.__buildCount, buildingCount) : buildingCount;
      gl.drawArrays(gl.TRIANGLES, 0, drawN);

      if (grassCount > 0) {
        gl.bindBuffer(gl.ARRAY_BUFFER, grassBuf);
        bindMainLayout();
        gl.drawArrays(gl.TRIANGLES, 0, grassCount);
      }

      if (assamMode && assamCount > 0 && rainLevel > 0.08) {
        gl.bindBuffer(gl.ARRAY_BUFFER, assamBuf);
        bindMainLayout();
        gl.drawArrays(gl.TRIANGLES, 0, assamCount);
      }

      // 角色脚底实时贴地接触阴影（画在马路/斑马线之上、角色鞋底之下，彻底告别背阴面浮空感！）
      if (camPose.showAvatar && mode !== 'drone' && mode !== 'bus') {
        const psCount = buildPlayerContactShadow(
          player.state.x, player.state.y, player.state.z,
          player.state.bodyYaw,
          mode === 'bike' || player.state.personalScooterOn
        );
        gl.useProgram(decalProg);
        gl.uniformMatrix4fv(DU.uMVP, false, mvp);
        gl.uniform1f(DU.uAlphaScale, 1.0 - skyState.nightF * 0.32);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
        gl.bindBuffer(gl.ARRAY_BUFFER, playerShadowBuf);
        bindDecalLayout();
        gl.drawArrays(gl.TRIANGLES, 0, psCount);
        gl.depthMask(true);
        gl.disable(gl.BLEND);
        gl.useProgram(prog);
      }

      if (dynCount > 0) {
        gl.bindBuffer(gl.ARRAY_BUFFER, dynBuf);
        bindMainLayout();
        gl.drawArrays(gl.TRIANGLES, 0, dynCount);
      }

      // Pass 7: 3D 实体中文楼牌、校门金匾、图书馆LED屏、吉海景石与宣传栏
      if (signMesh.count > 0) {
        gl.useProgram(signProg);
        gl.uniformMatrix4fv(SGU.uMVP, false, mvp);
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, signage.tex);
        gl.uniform1i(SGU.uSignTex, 2);
        gl.uniform3fv(SGU.uLight, skyState.sunDir);
        gl.uniform3fv(SGU.uSunCol, skyState.sunCol);
        gl.uniform3fv(SGU.uSkyAmb, skyState.skyAmb);
        gl.uniform3fv(SGU.uGndAmb, skyState.gndAmb);
        gl.uniform3fv(SGU.uFogCol, skyState.fogCol);
        gl.uniform1f(SGU.uFogNear, (mode === 'drone' ? 1350 : 560) * (1.0 - rainLevel * 0.35));
        gl.uniform1f(SGU.uFogFar, (mode === 'drone' ? 5200 : 2300) * (1.0 - rainLevel * 0.30));
        gl.uniform1f(SGU.uNight, skyState.nightF);
        gl.uniform1f(SGU.uPostFx, usePostFx ? 1.0 : 0.0);
        gl.uniform3f(SGU.uCam, eyePos[0], eyePos[1], eyePos[2]);
        gl.bindBuffer(gl.ARRAY_BUFFER, signMesh.buf);
        bindSignLayout();
        gl.drawArrays(gl.TRIANGLES, 0, signMesh.count);
      }
    }
    if (window.__noDepth) gl.enable(gl.DEPTH_TEST);

    // Pass 8: 半分辨率 SSAO + HDR Bloom 辉光 + 体积光(God Rays) + FXAA 抗锯齿 + ACES 电影调色
    if (usePostFx) {
      const bw = Math.max(2, fxW >> 1), bh = Math.max(2, fxH >> 1);
      const sunsetF = Math.max(clamp(1.0 - Math.abs(skyState.sunDir[1] - 0.08) / 0.36, 0, 1) * (1.0 - skyState.nightF), superSunsetLevel);
      const bloomThresh = lerp(1.04, 0.50, Math.max(skyState.nightF, sunsetF * 0.78, superSunsetLevel * 0.85, mistLevel * 0.45));
      const baseBloomStr = lerp(0.28, 0.62, Math.max(skyState.nightF, sunsetF * 0.88, superSunsetLevel)) + rainLevel * 0.12 + mistLevel * 0.14;
      const bloomStr = (qualityLevel === 'cine' ? baseBloomStr : baseBloomStr * 0.68);
      const drawPostQuad = () => {
        gl.bindBuffer(gl.ARRAY_BUFFER, postQuadBuf);
        for (let loc = 1; loc <= 5; loc++) gl.disableVertexAttribArray(loc);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
      };

      gl.disable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.disable(gl.BLEND);

      // 8-SSAO: 半分辨率屏幕空间环境光遮蔽（电影级开启，为墙角/柱脚/台阶阴角带来真实接触阴影！）
      const useSsao = (qualityLevel === 'cine');
      if (useSsao) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, ssaoFbo);
        gl.viewport(0, 0, bw, bh);
        gl.useProgram(ssaoProg);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, sceneDepthTex);
        gl.uniform1i(SSU.uDepthTex, 0);
        gl.uniform2f(SSU.uTexel, 1.0 / bw, 1.0 / bh);
        gl.uniform1f(SSU.uNear, 0.14);
        gl.uniform1f(SSU.uFar, 5800.0);
        drawPostQuad();
      }

      // 8a. 高光提取 -> bloomFboA
      gl.bindFramebuffer(gl.FRAMEBUFFER, bloomFboA);
      gl.viewport(0, 0, bw, bh);
      gl.useProgram(brightProg);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, sceneTex);
      gl.uniform1i(BRU.uTex, 0);
      gl.uniform1f(BRU.uThreshold, bloomThresh);
      drawPostQuad();

      // 8b. 高斯可分离模糊（电影级做 2 轮宽半径柔和泛光，高清做 1 轮）
      gl.useProgram(blurProg);
      const blurIters = (qualityLevel === 'cine') ? 2 : 1;
      for (let bi = 0; bi < blurIters; bi++) {
        const sp = 1.0 + bi * 0.85;
        gl.bindFramebuffer(gl.FRAMEBUFFER, bloomFboB);
        gl.bindTexture(gl.TEXTURE_2D, bloomTexA);
        gl.uniform1i(BLU.uTex, 0);
        gl.uniform2f(BLU.uDir, sp / bw, 0.0);
        drawPostQuad();

        gl.bindFramebuffer(gl.FRAMEBUFFER, bloomFboA);
        gl.bindTexture(gl.TEXTURE_2D, bloomTexB);
        gl.uniform1i(BLU.uTex, 0);
        gl.uniform2f(BLU.uDir, 0.0, sp / bh);
        drawPostQuad();
      }

      // 计算太阳屏幕空间 UV，用于在清晨迷雾 / 晚霞 / 超级晚霞时发射柔和丁达尔体积光束
      const sunFarX = eyePos[0] + skyState.sunDir[0] * 1000.0;
      const sunFarY = eyePos[1] + skyState.sunDir[1] * 1000.0;
      const sunFarZ = eyePos[2] + skyState.sunDir[2] * 1000.0;
      const scX = mvp[0] * sunFarX + mvp[4] * sunFarY + mvp[8]  * sunFarZ + mvp[12];
      const scY = mvp[1] * sunFarX + mvp[5] * sunFarY + mvp[9]  * sunFarZ + mvp[13];
      const scW = mvp[3] * sunFarX + mvp[7] * sunFarY + mvp[11] * sunFarZ + mvp[15];
      const sunInFront = (scW > 0.01) ? 1.0 : 0.0;
      const sunU = sunInFront ? (scX / scW) * 0.5 + 0.5 : 0.5;
      const sunV = sunInFront ? (scY / scW) * 0.5 + 0.5 : 0.5;
      const sunOnScreen = sunInFront * clamp(1.0 - Math.hypot(sunU - 0.5, sunV - 0.5) * 0.85, 0, 1);
      const godRayBase = Math.max(sunsetF * 0.55, superSunsetLevel * 0.95, mistLevel * 0.85) * (1.0 - skyState.nightF) * (1.0 - rainLevel * 0.7);
      const godRayAmt = (qualityLevel === 'cine' ? 1.0 : 0.55) * godRayBase * sunOnScreen;
      const grCol = mistLevel > 0.35
        ? [1.05, 0.96, 0.82]
        : (superSunsetLevel > 0.35 ? [1.22, 0.56, 0.26] : [1.08, 0.74, 0.42]);

      // 8c. 最终合成到默认屏幕：FXAA 抗锯齿 + SSAO 接触暗角 + HDR Bloom + 体积光 + ACES 电影调色
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.useProgram(compProg);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, sceneTex);
      gl.uniform1i(CPU.uScene, 0);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, bloomTexA);
      gl.uniform1i(CPU.uBloom, 1);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, ssaoTex);
      gl.uniform1i(CPU.uSsao, 2);
      gl.uniform2f(CPU.uTexel, 1.0 / fxW, 1.0 / fxH);
      gl.uniform1f(CPU.uBloomStrength, bloomStr);
      gl.uniform1f(CPU.uSsaoStrength, useSsao ? 0.56 : 0.0);
      gl.uniform1f(CPU.uFxaa, 1.0);
      gl.uniform1f(CPU.uNight, skyState.nightF);
      gl.uniform1f(CPU.uSunset, sunsetF);
      gl.uniform1f(CPU.uSuperSunset, superSunsetLevel);
      gl.uniform1f(CPU.uMist, mistLevel);
      gl.uniform1f(CPU.uSharpen, qualityLevel === 'cine' ? 0.16 : 0.0);
      gl.uniform2f(CPU.uSunScreen, sunU, sunV);
      gl.uniform1f(CPU.uGodRayAmt, godRayAmt);
      gl.uniform3f(CPU.uGodRayCol, grCol[0], grCol[1], grCol[2]);
      drawPostQuad();

      gl.depthMask(true);
      gl.enable(gl.DEPTH_TEST);
    }

    window.__drawInfo = { buildingCount, groundVertCount, dynCount, qualityLevel, wantShadowMap, usePostFx };
    }

    // 2D 雨丝层每帧流畅绘制（室内自动清空）
    ui.drawRain((inDorm416 || inDormRooms || inTimeCapsule || activeRoom) ? 0 : rainLevel, dt, (inDorm416 || inDormRooms || inTimeCapsule || activeRoom) ? 0 : skyState.nightF);

    if (window.__wantSnap) {
      window.__wantSnap = false;
      try {
        const w = canvas.width, h = canvas.height;
        const px = new Uint8Array(w * h * 4);
        gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
        const cv = document.createElement('canvas');
        cv.width = w; cv.height = h;
        const ctx = cv.getContext('2d');
        const id = ctx.createImageData(w, h);
        for (let y = 0; y < h; y++) {
          const src = (h - 1 - y) * w * 4;
          id.data.set(px.subarray(src, src + w * 4), y * w * 4);
        }
        ctx.putImageData(id, 0, 0);
        window.__snapData = cv.toDataURL('image/png');
      } catch (err) {
        window.__snapData = 'ERR ' + err.message;
      }
    }

    let promptText = '';
    if (modeManager.mode !== 'MENU' && !modeManager.isSubtitleVisible) {
      if (inTimeCapsule) {
        const hit = timeCapsule.findInteriorInteract(cam.x, cam.z);
        if (hit) promptText = hit.prompt;
      } else if (inDorm416) {
        const hit = dorm416.findInteriorInteract(cam.x, cam.z);
        if (hit) promptText = hit.prompt;
      } else if (inDormRooms) {
        const fl = dormRooms.currentFloorFromY(cam.y - player.eyeHeight()) + 1;
        const maxF = (dormRooms.activeBuilding && dormRooms.activeBuilding.floors) ? dormRooms.activeBuilding.floors : 6;
        const bName = dormRooms.activeBuilding ? dormRooms.activeBuilding.buildingName : '学生宿舍';
        if (player.state.sitting) {
          promptText = '📖 [' + bName + ' ' + fl + 'F/' + maxF + 'F] 正在寝室书桌自习中… 按 [E] 或 [WASD] 起身';
        } else {
          const hit = dormRooms.interact(cam.x, cam.y - player.eyeHeight(), cam.z);
          promptText = hit ? hit.prompt : ('🏠 ' + bName + ' · 当前 ' + fl + 'F/' + maxF + 'F（' + fl + '01~' + fl + '28 共 28 间 · 走近门口按 [E] 开门进屋 · 南端楼梯换层）');
        }
      } else if (activeRoom) {
        if (player.state.sitting) {
          promptText = '✍️ 正在认真学习中… 按 [E] 或 [WASD] 起身（拖动鼠标可 360° 观看）';
        } else {
          const hit = activeRoom.interact(cam.x, cam.z);
          if (hit) promptText = hit.prompt;
        }
      } else if (mode === 'walk') {
        if (player.state.sitting) {
          promptText = '🏟️ 正在看台观赛中… 按 [E] 或 [WASD] 起身（拖动鼠标可 360° 环顾球场）';
        } else {
        promptText = modeManager.getStoryPrompt(cam.x, cam.z)
          || gameplay.getInteractPrompt(cam.x, cam.z)
          || easterEggs.getPrompt(cam.x, cam.z);
        if (!promptText) {
          const portal = classrooms.findNearOutdoorPortal(cam.x, cam.z);
          if (portal) promptText = '🏫 按 [E] 进入 ' + portal.title;
          else {
            const dp = dormRooms.findNearOutdoorPortal(cam.x, cam.z);
            if (dp) promptText = '🏠 按 [E] 进入 ' + dp.title;
          }
        }
        if (!promptText) {
          const cat = findNearestCat(4.8);
          const sball = world.findNearestSoccerBall && world.findNearestSoccerBall(cam.x, cam.y - player.eyeHeight(), cam.z, 2.85);
          const seat = world.findNearestOutdoorSeat && world.findNearestOutdoorSeat(cam.x, cam.y - player.eyeHeight(), cam.z, 2.4);
          const nb = findNearestBus(8.0);
          const bk = findNearestBike(5.5);
          if (cat) promptText = '按 [E] 撸一撸 ' + cat.name + ' 🐱';
          else if (sball) promptText = '⚽ 按 [E] 大力抽射（或直接跑过去带球踢进门网！累计进球 ' + soccerGoals + '）';
          else if (seat) promptText = '💺 按 [E] 坐下观赛 · ' + seat.label;
          else if (nb) promptText = '按 [E] 乘上 ' + nb.name;
          else if (bk) {
            if (!isBikeUnlockedInCurrentMode(bk)) {
              const costTag = modeManager.mode === 'STORY' ? ('剧情模式需 ' + (bk.scanCost || 1) + ' 学分') : '自由模式免费扫码';
              promptText = '📱 按 [E] 扫码骑行 · ' + bk.label + '（' + costTag + '）';
            } else {
              promptText = '🛵 按 [E] 骑上 ' + bk.label + '（已扫码解锁）';
            }
          }
        }
        }
      }
    }

    fpsAcc += dt; fpsN++; uiTick += dt;
    if (fpsAcc >= 0.8) {
      curFps = Math.round(fpsN / fpsAcc);
      fpsAcc = 0; fpsN = 0;
      // 稳定型动态分辨率（防频繁 resize 导致显存碎片与闪退：冷却 3.5 秒 + 最多微调 4 次）
      if (autoResizeCount < 4 && (elapsed - lastResizeAt) > 3.5) {
        if (curFps > 5 && curFps < 38 && renderScale > 0.78) {
          renderScale = Math.max(0.78, renderScale - 0.08);
          highFpsStreak = 0; lastResizeAt = elapsed; autoResizeCount++;
          resize();
        } else if (curFps >= 58 && renderScale < 1.0) {
          highFpsStreak++;
          if (highFpsStreak >= 3) {
            renderScale = Math.min(1.0, renderScale + 0.06);
            highFpsStreak = 0; lastResizeAt = elapsed; autoResizeCount++;
            resize();
          }
        } else {
          highFpsStreak = 0;
        }
      }
    }
    if (uiTick >= 0.065) {
      uiTick = 0;
      ui.update({
        cam, mvp, dt: 0.065, time: elapsed, hour: timeOfDay, fps: curFps,
        locked, nearBuilding: inTimeCapsule ? timeCapsule.getZoneName() : (inDorm416 ? dorm416.getZoneName(cam.x, cam.z) : (activeRoom ? activeRoom.name : nearestName(cam.x, cam.z))),
        mode: (mode === 'bike' && player.state.viewMode !== 'first') ? 'walk' : mode,
        bike: activeBike, bus: activeBus, speed: bikeSpeed, turbo,
        wheelie, wheelieTime, bestWheelie, promptText, rainLevel: (inDorm416 || inTimeCapsule || activeRoom) ? 0 : rainLevel, slopePct, seasonIdx
      });
    }

    requestAnimationFrame(frame);
  }

  // 启动即进入开局模式二选一主菜单（3D 光明顶实景环绕背景，绝不黑屏！）
  modeManager.enterMenu();
  S('frame-1');
  requestAnimationFrame(frame);
})();
