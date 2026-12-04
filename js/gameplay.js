'use strict';
/* 核心校园玩法系统（完全模块化，不耦合独立彩蛋）：
   1. 可折叠半透明地标快捷传送栏（【光明顶】置顶高亮，0.8s 平滑插值传送 + 最佳视角对齐）
   2. 以光明顶为核心的 3D 呼吸打卡光柱（金色主打卡点+5学分+环绕运镜 / 蓝色关联点 / 全亮成就）
   3. 今日任务面板（任务A: 45s早八极限赶课 +3学分；任务B: 光明顶5s晨间早读 +2学分）
   4. 学分与学生称号 + 兑换商店（5分校园小电驴F键 / 10分学士帽与学霸光环 / 15分光明顶G键3D彩色粒子烟花与昼夜氛围自由切换） */
window.XSH = window.XSH || {};

window.XSH.createGameplay = function (world, player, audio, ui, hooks) {
  const SAVE_KEY = 'xsh_gameplay_v1';

  const gmdX = world.gmd.frontX, gmdZ = world.gmd.frontZ;
  const libLm = world.landmarks.find(l => l.id === 'library') || { x: 135.05, z: -208.75, bx: 151.85, bz: -179.20 };
  const stadLm = world.landmarks.find(l => l.id === 'stadium') || { x: 11.46, z: -73.32, bx: 11.46, bz: -73.32 };
  const cantLm = world.landmarks.find(l => l.id === 'canteen1') || { x: -292, z: 22, bx: -275, bz: 15 };
  const gateLm = world.landmarks.find(l => l.id === 'gate') || { x: 23.41, z: -405.14, bx: 36.75, bz: -359.83 };
  const jimeiLm = world.landmarks.find(l => l.id === 'jimei') || { x: -375, z: -60, bx: -357, bz: -23 };

  // 可折叠地标传送栏清单（【光明顶】置顶高亮！新增相思湖小吃街与天猫校园超市！）
  const fux = 0.8575, fuz = -0.5145, frx = 0.5145, frz = 0.8575;
  const snackPt = (s, lat) => [fux * s + frx * lat, -460 + fuz * s + frz * lat];
  const [snArchX, snArchZ] = snackPt(48, 13.8);
  const [snLookX, snLookZ] = snackPt(125, 13.8);
  const tmallYiling = world.colliders.find(b => b.name === '天猫校园超市(一岭)') || { cx: -253.0, cz: 103.5 };
  const luckinShop = world.colliders.find(b => b.name === '瑞幸咖啡') || { cx: 156.0, cz: -147.0 };
  const bakeryShop = world.colliders.find(b => b.name === '甜品蛋糕店') || { cx: 181.5, cz: -161.0 };
  const cottiShop = world.colliders.find(b => b.name === '库迪咖啡(二食堂)') || { cx: -18.5, cz: 103.8 };

  const TELEPORT_LANDMARKS = [
    { id: 'guangmingding', name: '★ 光明顶 · 青春记忆馆', sub: '制高点 · 青春记忆馆打卡', x: gmdX, z: gmdZ, lookX: world.gmd.x, lookZ: world.gmd.z, highlight: true },
    { id: 'jimei', name: '🔬 吉美 · 综合楼（4实验室）', sub: '超算/VR动捕/语言/人机交互', x: -346.0, z: 22.0, lookX: -357.0, lookZ: -22.0 },
    { id: 'jixin', name: '🧪 吉芯 · 六教（4实验室）', sub: '机房/智驾仿真/工业机器人/碳中和', x: -156.0, z: -22.0, lookX: -163.8, lookZ: -3.0 },
    { id: 'snack_street', name: '🍢 相思湖小吃街', sub: '夜市美食 · 打卡任务', x: snArchX, z: snArchZ, lookX: snLookX, lookZ: snLookZ },
    { id: 'tmall_shop', name: '🛒 天猫校园超市', sub: '校园补给 · 货架售卖', x: tmallYiling.cx - 4.2, z: tmallYiling.cz - 7.8, lookX: tmallYiling.cx, lookZ: tmallYiling.cz },
    { id: 'luckin_coffee', name: '☕ 图书馆瑞幸咖啡', sub: '后门咖啡 · 生椰拿铁', x: luckinShop.cx + 3.2, z: luckinShop.cz + 5.8, lookX: luckinShop.cx, lookZ: luckinShop.cz },
    { id: 'cotti_coffee', name: '☕ 二食堂库迪咖啡', sub: '侧门门面 · 8.8元咖啡', x: cottiShop.cx + 7.2, z: cottiShop.cz - 1.6, lookX: cottiShop.cx, lookZ: cottiShop.cz },
    { id: 'jixian', name: '吉贤 2教 · 大教室', sub: '早八点 / 101阶梯教室', x: 72.23, z: -282.84, lookX: 64.93, lookZ: -278.69 },
    { id: 'jizhi', name: '吉智 3教 · 小教室', sub: '202智慧多媒体教室', x: 106.24, z: -299.88, lookX: 117.28, lookZ: -306.10 },
    { id: 'library', name: '吉星 · 图书馆', sub: '自习打卡点', x: libLm.x, z: libLm.z, lookX: libLm.bx, lookZ: libLm.bz },
    { id: 'stadium', name: '数科院田径场', sub: '运动补给点', x: stadLm.x, z: stadLm.z, lookX: stadLm.bx, lookZ: stadLm.bz },
    { id: 'canteen1', name: '1号食堂', sub: '干饭补给点', x: cantLm.x, z: cantLm.z, lookX: cantLm.bx, lookZ: cantLm.bz },
    { id: 'gate', name: '一号校门', sub: '南宁数字科技学院正门', x: 36.75, z: -359.83, lookX: 72.23, lookZ: -282.84 }
  ];

  // 相思湖小吃街 7 大可交互实景美食摊位（按 E 品尝打卡 + 饱腹移速 Buff！）
  const SNACK_STALLS = [
    { id: 'st_guoba', name: '锅巴土豆', pos: snackPt(56, 11.8), msg: '🥔 刚出锅的锅巴土豆！外酥里嫩撒满辣椒面与折耳根，香迷糊了！（移速 +30% 20s）' },
    { id: 'st_tea', name: '蜜雪冰城 · 茶瀑布', pos: snackPt(61, 16.5), msg: '🧋 一杯冰鲜柠檬水 + 芋泥波波，相思湖夜市的快乐源泉！（移速 +30% 20s）' },
    { id: 'st_luosi', name: '爱尚炒螺蛳粉', pos: snackPt(74, 16.5), msg: '🍜 猛火现炒螺蛳粉出锅！酸笋脆爽、锅气十足！（移速 +30% 20s）' },
    { id: 'st_baijiahui', name: '百佳汇批发超市', pos: snackPt(100, 17.2), msg: '🛍️ 在百佳汇批发了一大袋零食饮料，宿舍囤货满满！' },
    { id: 'st_shaolu', name: '山哥烧卤饭 · 干捞粉', pos: snackPt(120, 11.8), msg: '🍖 山哥烧卤饭·干捞粉！“卤香四溢、一口入魂”，老板再来一勺卤汁！（移速 +30% 20s）' },
    { id: 'st_mianjin', name: '烤面筋 · 新惠凤爪', pos: snackPt(134, 11.8), msg: '🍢 烤面筋全场买二送一 + 柠檬酸辣凤爪，夜市烟火气拉满！（移速 +30% 20s）' },
    { id: 'st_zhaoyiming', name: '赵一鸣零食', pos: snackPt(136, 19.2), msg: '🍿 走进赵一鸣零食大扫货！为南宁人民省钱，满满一大袋战利品！' }
  ];

  // 全校 4 座天猫校园超市（自动绑定一岭/二岭/三岭/四岭真实坐标！）
  const TMALL_SHOPS = world.colliders
    .filter(b => b.name && b.name.includes('天猫校园超市'))
    .map((b, idx) => ({ id: 'tmall_' + idx, name: b.name, x: b.cx, z: b.cz, radius: 11.5 }));

  // 核心 5 大呼吸打卡光柱（光明顶金色核心 + 4 个蓝色关联点）
  const CHECKIN_PILLARS = [
    { id: 'guangmingding', name: '光明顶 · 主打卡点', role: '核心制高点', x: gmdX, z: gmdZ, isMain: true, reward: 5, radius: 7.5 },
    { id: 'jixian', name: '吉贤 2教 · 早八点', role: '早八打卡', x: 72.23, z: -282.84, isMain: false, reward: 2, radius: 7.5 },
    { id: 'library', name: '吉星图书馆 · 自习点', role: '自习打卡', x: libLm.x, z: libLm.z, isMain: false, reward: 2, radius: 7.5 },
    { id: 'stadium', name: '田径场 · 运动点', role: '运动补给', x: stadLm.x, z: stadLm.z, isMain: false, reward: 2, radius: 8.0 },
    { id: 'canteen1', name: '1号食堂 · 补给点', role: '干饭补给', x: cantLm.x, z: cantLm.z, isMain: false, reward: 2, radius: 7.5 }
  ];

  const READING_QUOTES = [
    'Abandon... Abandon... 放弃！（永远背不完的第一页）',
    '早八人，早八魂，早八都是人上人！',
    'Apathy... 淡漠... 清晨的风吹醒了我的高数！',
    '天将降大任于斯人也，必先苦其早八、劳其筋骨！',
    'Hello WebGL2! 矩阵变换不出错，期末满绩稳稳过！',
    '山高人为峰，光明顶上背单词，四六级一次过！',
    'Perseverance... 坚持！再背三个就去干饭！'
  ];

  const state = {
    credits: 0,
    totalEarned: 0,
    litPillars: {},       // { id: true }
    explorerMaster: false,
    shop: {
      scooter: false,     // 5 学分
      capAura: false,     // 10 学分
      fireworks: false    // 15 学分
    },
    rushDoneCount: 0,
    readDoneCount: 0,

    // 任务 C：相思湖小吃街夜市美食打卡（品尝 3 家摊位 +4 学分）
    tastedStalls: {},
    snackQuestDone: false,

    // 任务 D：天猫校园超市采购跑腿（采购冰美式 + 泡面套餐 +3 学分）
    tmallBought: {},
    tmallQuestDone: false,

    // 瑞幸咖啡 / 库迪咖啡 & 校园卡钱包与背包
    luckinDone: false,
    cottiDone: false,
    campusWallet: 100.0,
    bagItems: [],

    // 美食/咖啡提神移速 Buff（剩秒数）
    speedBuffTimer: 0,

    // 任务 A：早八极限赶课（45s）
    rushActive: false,
    rushTimeLeft: 45,
    rushLastSec: 45,
    rushOnFinish: null,

    // 任务 B：光明顶晨间早读（5s）
    readActive: false,
    readProgress: 0,
    readQuoteTimer: 0,
    readOnFinish: null
  };

  function loadState() {
    try {
      const raw = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
      if (!raw) return;
      state.credits = Number(raw.credits) || 0;
      state.totalEarned = Number(raw.totalEarned) || 0;
      state.litPillars = raw.litPillars || {};
      state.explorerMaster = !!raw.explorerMaster;
      if (raw.shop) {
        state.shop.scooter = !!raw.shop.scooter;
        state.shop.capAura = !!raw.shop.capAura;
        state.shop.fireworks = !!raw.shop.fireworks;
      }
      state.rushDoneCount = Number(raw.rushDoneCount) || 0;
      state.readDoneCount = Number(raw.readDoneCount) || 0;
      state.tastedStalls = raw.tastedStalls || {};
      state.snackQuestDone = !!raw.snackQuestDone;
      state.tmallBought = raw.tmallBought || {};
      state.tmallQuestDone = !!raw.tmallQuestDone;
      state.luckinDone = !!raw.luckinDone;
      if (typeof raw.campusWallet === 'number') state.campusWallet = raw.campusWallet;
      if (Array.isArray(raw.bagItems)) state.bagItems = raw.bagItems.slice(-12);
    } catch (_) {}
    syncPlayerPerks();
  }

  function saveState() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify({
        credits: state.credits,
        totalEarned: state.totalEarned,
        litPillars: state.litPillars,
        explorerMaster: state.explorerMaster,
        shop: state.shop,
        rushDoneCount: state.rushDoneCount,
        readDoneCount: state.readDoneCount,
        tastedStalls: state.tastedStalls,
        snackQuestDone: state.snackQuestDone,
        tmallBought: state.tmallBought,
        tmallQuestDone: state.tmallQuestDone,
        luckinDone: state.luckinDone,
        campusWallet: state.campusWallet,
        bagItems: state.bagItems
      }));
    } catch (_) {}
  }

  function syncPlayerPerks() {
    player.state.personalScooterUnlocked = state.shop.scooter;
    player.state.capAndAuraUnlocked = state.shop.capAura;
    if (!state.shop.scooter) player.state.personalScooterOn = false;
  }

  function getTitle() {
    const t = state.totalEarned;
    if (t >= 15) return '满绩学神';
    if (t >= 10) return '校园卷王';
    if (t >= 5) return '图书馆常客';
    return '早八困难户';
  }

  function addCredits(n, reason) {
    if (n <= 0) return;
    state.credits += n;
    state.totalEarned += n;
    saveState();
    renderUI();
    if (reason) ui.showToast('🎓 +' + n + ' 学分 · ' + reason, 2.8);
  }

  function spendCredits(n, reason) {
    if (n <= 0) return true;
    if (state.credits < n) return false;
    state.credits -= n;
    saveState();
    renderUI();
    if (reason) ui.showToast('🎓 -' + n + ' 学分 · ' + reason, 2.6);
    return true;
  }

  function resetTransientQuests() {
    state.rushActive = false;
    state.rushOnFinish = null;
    state.readActive = false;
    state.readProgress = 0;
    state.readOnFinish = null;
    updateReadBarUI();
    renderUI();
  }

  /* ---------------- 3D 彩色粒子烟花引擎（光明顶特权 G 键 & 剧本终章） ---------------- */
  const fireworkShells = [];
  const fireworkSparks = [];
  const FW_PALETTES = [
    [1.0, 0.30, 0.42], [1.0, 0.82, 0.22], [0.24, 0.90, 1.0],
    [0.72, 0.42, 1.0], [0.30, 1.0, 0.58], [1.0, 0.56, 0.18]
  ];

  function launchFirework(cx, cz, count) {
    const n = count || 1;
    const baseY = world.walkHeightAt(cx, cz);
    for (let i = 0; i < n; i++) {
      const ang = Math.random() * Math.PI * 2;
      const rad = 2.0 + Math.random() * 8.5;
      const col = FW_PALETTES[Math.floor(Math.random() * FW_PALETTES.length)];
      fireworkShells.push({
        x: cx + Math.cos(ang) * rad,
        y: baseY + 1.5,
        z: cz + Math.sin(ang) * rad,
        vx: (Math.random() - 0.5) * 2.2,
        vy: 15.5 + Math.random() * 6.0,
        vz: (Math.random() - 0.5) * 2.2,
        fuse: 0.72 + Math.random() * 0.42 + i * 0.18,
        col
      });
    }
    audio.playFireworkLaunch();
  }

  function burstShell(sh) {
    audio.playFireworkBurst();
    const col2 = FW_PALETTES[Math.floor(Math.random() * FW_PALETTES.length)];
    const N = 46;
    for (let i = 0; i < N; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const spd = 5.5 + Math.random() * 9.5;
      fireworkSparks.push({
        x: sh.x, y: sh.y, z: sh.z,
        vx: Math.sin(phi) * Math.cos(theta) * spd,
        vy: Math.cos(phi) * spd + 1.8,
        vz: Math.sin(phi) * Math.sin(theta) * spd,
        life: 1.45 + Math.random() * 0.95,
        maxLife: 2.2,
        col: (i % 3 === 0) ? col2 : sh.col,
        size: 0.22 + Math.random() * 0.18
      });
    }
  }

  function updateFireworks(dt) {
    for (let i = fireworkShells.length - 1; i >= 0; i--) {
      const sh = fireworkShells[i];
      sh.x += sh.vx * dt;
      sh.y += sh.vy * dt;
      sh.z += sh.vz * dt;
      sh.vy -= 5.2 * dt;
      sh.fuse -= dt;
      if (sh.fuse <= 0) {
        burstShell(sh);
        fireworkShells.splice(i, 1);
      }
    }
    for (let i = fireworkSparks.length - 1; i >= 0; i--) {
      const sp = fireworkSparks[i];
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      sp.z += sp.vz * dt;
      sp.vx *= Math.pow(0.45, dt);
      sp.vz *= Math.pow(0.45, dt);
      sp.vy -= 5.6 * dt;
      sp.life -= dt;
      if (sp.life <= 0) fireworkSparks.splice(i, 1);
    }
  }

  function triggerGuangmingdingFireworks(bypassUnlock) {
    if (!bypassUnlock && !state.shop.fireworks) {
      ui.showToast('🎆 需在右上角学分商店兑换【15学分 · 光明顶特权】后才能燃放烟花！', 2.6);
      return false;
    }
    const dist = Math.hypot(player.state.x - gmdX, player.state.z - gmdZ);
    if (!bypassUnlock && dist > 38) {
      ui.showToast('🎆 请先登上【光明顶】再按 G 燃放彩色烟花！', 2.4);
      return false;
    }
    launchFirework(world.gmd.x, world.gmd.z, 3);
    ui.showToast('🎆 青春记忆馆烟花盛放！照亮南宁数字科技学院夜空！', 2.4);
    return true;
  }

  /* ---------------- 1. 地标 0.8s 平滑传送 ---------------- */
  function teleportToLandmark(idOrIdx) {
    const lm = typeof idOrIdx === 'number'
      ? TELEPORT_LANDMARKS[idOrIdx]
      : TELEPORT_LANDMARKS.find(l => l.id === idOrIdx);
    if (!lm) return false;
    if (hooks.exitInteriorIfAny) hooks.exitInteriorIfAny();
    const yaw = Math.atan2(lm.lookX - lm.x, -(lm.lookZ - lm.z));
    player.startLerpTeleport(lm.x, lm.z, yaw, 0.8, () => {
      if (hooks.onAfterTeleport) hooks.onAfterTeleport(lm);
    });
    audio.playMount(true);
    ui.showToast('🚀 正在平滑前往 · ' + lm.name, 1.8);
    return true;
  }

  /* ---------------- 2. 任务 A（早八极限赶课） & 任务 B（光明顶晨间早读） ---------------- */
  function startRushQuest(onFinish) {
    if (hooks.exitInteriorIfAny) hooks.exitInteriorIfAny();
    state.rushActive = true;
    state.rushTimeLeft = 45.0;
    state.rushLastSec = 45;
    state.rushOnFinish = onFinish || null;
    // 传送到一号校门迎宾起点，正对吉贤 2教（距离 ~88m，45s 极限冲刺！）
    const sx = 36.75, sz = -359.83;
    const syaw = Math.atan2(72.23 - sx, -(-282.84 - sz));
    player.cancelLerp();
    player.state.x = sx;
    player.state.z = sz;
    player.state.y = world.walkHeightAt(sx, sz);
    player.state.yaw = syaw;
    player.state.bodyYaw = syaw;
    player.state.pitch = -0.02;
    if (hooks.syncCamFromPlayer) hooks.syncCamFromPlayer();
    audio.playTick(false);
    ui.showToast('🏃 早八极限赶课开始！45秒内冲到【吉贤2教】红色光柱按 E 签到！', 3.4);
    renderUI();
  }

  function completeRushQuest(success) {
    if (!state.rushActive) return;
    state.rushActive = false;
    const cb = state.rushOnFinish;
    state.rushOnFinish = null;
    if (success) {
      state.rushDoneCount++;
      audio.playCheckin(true);
      addCredits(3, '早八极限赶课签到成功！');
    } else {
      audio.playFail();
      ui.showToast('⏰ 早八迟到！老师已经合上了点名册……', 3.4);
    }
    renderUI();
    if (cb) cb(success);
  }

  function spawnFloatingQuote(text) {
    const layer = document.getElementById('float-quotes');
    if (!layer) return;
    const el = document.createElement('div');
    el.className = 'float-quote';
    el.textContent = text;
    el.style.top = (22 + Math.random() * 34) + 'vh';
    layer.appendChild(el);
    setTimeout(() => { if (el.parentNode) el.parentNode.removeChild(el); }, 4200);
  }

  function startReadingQuest(onFinish) {
    const dist = Math.hypot(player.state.x - gmdX, player.state.z - gmdZ);
    if (dist > 18) {
      ui.showToast('📖 请先前往【光明顶】再开始晨间早读！', 2.2);
      return false;
    }
    if (state.readActive) return true;
    state.readActive = true;
    state.readProgress = 0;
    state.readQuoteTimer = 0;
    state.readOnFinish = onFinish || null;
    audio.playReadWord();
    spawnFloatingQuote(READING_QUOTES[Math.floor(Math.random() * READING_QUOTES.length)]);
    updateReadBarUI();
    renderUI();
    return true;
  }

  /* ---------------- 3. 呼吸光柱 / 小吃街摊位 / 天猫超市互动 ---------------- */
  function findNearPillar(x, z) {
    for (const p of CHECKIN_PILLARS) {
      if (Math.hypot(x - p.x, z - p.z) <= p.radius) return p;
    }
    return null;
  }

  function findNearSnackStall(x, z) {
    let best = null, bd = 6.2;
    for (const st of SNACK_STALLS) {
      const d = Math.hypot(x - st.pos[0], z - st.pos[1]);
      if (d < bd) { bd = d; best = st; }
    }
    return best;
  }

  function findNearTmall(x, z) {
    for (const tm of TMALL_SHOPS) {
      if (Math.hypot(x - tm.x, z - tm.z) <= tm.radius) return tm;
    }
    return null;
  }

  function isTmallOpen() {
    const m = document.getElementById('tmall-modal');
    return !!(m && m.classList.contains('open'));
  }
  function isLuckinOpen() {
    const m = document.getElementById('luckin-modal');
    return !!(m && m.classList.contains('open'));
  }
  function isCottiOpen() {
    const m = document.getElementById('cotti-modal');
    return !!(m && m.classList.contains('open'));
  }

  function openTmallModal(shopName) {
    const m = document.getElementById('tmall-modal');
    const title = document.getElementById('tmall-modal-title');
    if (title) title.textContent = '🛒 ' + (shopName || '天猫校园超市') + ' · 货架售卖';
    if (m) m.classList.add('open');
    if (document.pointerLockElement) {
      try { document.exitPointerLock(); } catch (_) {}
    }
    renderUI();
  }
  function closeTmallModal() {
    const m = document.getElementById('tmall-modal');
    if (m) m.classList.remove('open');
  }
  function openLuckinModal() {
    const m = document.getElementById('luckin-modal');
    if (m) m.classList.add('open');
    if (document.pointerLockElement) {
      try { document.exitPointerLock(); } catch (_) {}
    }
    renderUI();
  }
  function closeLuckinModal() {
    const m = document.getElementById('luckin-modal');
    if (m) m.classList.remove('open');
  }
  function openCottiModal() {
    const m = document.getElementById('cotti-modal');
    if (m) m.classList.add('open');
    if (document.pointerLockElement) {
      try { document.exitPointerLock(); } catch (_) {}
    }
    renderUI();
  }
  function closeCottiModal() {
    const m = document.getElementById('cotti-modal');
    if (m) m.classList.remove('open');
  }

  function orderCottiDrink(drinkKey) {
    const menu = {
      pampas: { price: 8.8, name: '潘帕斯蓝生酪拿铁', msg: '🥥 库迪【潘帕斯蓝生酪拿铁】取餐成功！¥8.8 超值性价比，移速 +30%（30s）！' },
      yuzu:   { price: 8.8, name: '柚见美式',         msg: '🍋 库迪【柚见美式】到手！清香解腻，二岭宿舍出门必买！（移速 +30% 30s）' },
      oat:    { price: 9.9, name: '燕麦拿铁',         msg: '🌾 库迪【燕麦拿铁】取餐成功！早八能量瞬间回满！（移速 +30% 30s）' },
      peach:  { price: 9.9, name: '桃桃米乳拿铁',     msg: '🍑 库迪【桃桃米乳拿铁】到手！甜甜糯糯太好喝啦！（移速 +30% 30s）' }
    };
    const item = menu[drinkKey];
    if (!item) return;
    spendWallet(item.price, '☕库迪' + item.name);
    state.speedBuffTimer = Math.max(state.speedBuffTimer, 30.0);
    audio.playShopUnlock();
    ui.showToast(item.msg, 3.2);
    if (!state.cottiDone) {
      state.cottiDone = true;
      setTimeout(() => {
        audio.playCheckin(true);
        addCredits(2, '首次打卡二食堂侧门【库迪咖啡】！');
      }, 650);
    } else {
      saveState();
    }
    renderUI();
  }

  function spendWallet(price, label) {
    if (state.campusWallet < price) {
      state.campusWallet = 100.0; // 自动充值校园卡生活费，不卡关
      ui.showToast('💳 校园卡余额不足，已自动充值 ¥100.0 生活费！', 2.0);
    }
    state.campusWallet = Math.round((state.campusWallet - price) * 10) / 10;
    state.bagItems.push(label);
    if (state.bagItems.length > 8) state.bagItems.shift();
  }

  function orderLuckinDrink(drinkKey) {
    const menu = {
      coconut: { price: 9.9, name: '生椰拿铁', msg: '🥥 瑞幸【生椰拿铁（冰/少甜）】取餐成功！椰香浓郁，移速 +30%（30s）！' },
      orange:  { price: 9.9, name: '橙C美式',  msg: '🍊 瑞幸【橙 C 美式】取餐成功！早八清爽续命，移速 +30%（30s）！' },
      moutai:  { price: 19.0, name: '酱香拿铁', msg: '🥃 瑞幸【酱香拿铁】到手！“满杯茅台香，但高数还是得清醒着写~”（移速 +30% 30s）' },
      velvet:  { price: 12.9, name: '丝绒拿铁', msg: '☕ 瑞幸【北海道丝绒拿铁】取餐成功！在图书馆后门吹风喝咖啡太惬意了！' }
    };
    const item = menu[drinkKey];
    if (!item) return;
    spendWallet(item.price, '☕' + item.name);
    state.speedBuffTimer = Math.max(state.speedBuffTimer, 30.0);
    audio.playShopUnlock();
    ui.showToast(item.msg, 3.2);
    if (!state.luckinDone) {
      state.luckinDone = true;
      setTimeout(() => {
        audio.playCheckin(true);
        addCredits(2, '首次打卡图书馆后门【瑞幸咖啡】！');
      }, 650);
    } else {
      saveState();
    }
    renderUI();
  }

  function buyTmallSupply(itemKey) {
    if (itemKey === 'coffee') {
      spendWallet(6.5, '☕冰美式');
      state.tmallBought.coffee = true;
      state.speedBuffTimer = Math.max(state.speedBuffTimer, 25.0);
      audio.playShopUnlock();
      ui.showToast('☕ ¥6.5 购买【早八提神冰美式】！神清气爽，移速提升 30%（25秒）！', 2.8);
    } else if (itemKey === 'noodle') {
      spendWallet(8.5, '🍜泡面火腿');
      state.tmallBought.noodle = true;
      audio.playShopUnlock();
      ui.showToast('🍜 ¥8.5 购买【红烧牛肉面 + 火腿肠夜宵套餐】！宿舍续命神器！', 2.8);
    } else if (itemKey === 'water') {
      spendWallet(5.0, '🥤电解质水');
      state.tmallBought.water = true;
      state.speedBuffTimer = Math.max(state.speedBuffTimer, 18.0);
      audio.playCheckin(false);
      ui.showToast('🥤 ¥5.0 购买【冰镇电解质运动水】！操场跑步回血，移速 +30%！', 2.4);
    } else if (itemKey === 'melon') {
      spendWallet(12.0, '🍉冰镇西瓜盒');
      state.speedBuffTimer = Math.max(state.speedBuffTimer, 22.0);
      audio.playCheckin(false);
      ui.showToast('🍉 ¥12.0 购买【切盒冰镇西瓜】！南宁夏日解暑第一名，移速 +30%！', 2.6);
    } else if (itemKey === 'notebook') {
      spendWallet(9.9, '📓高数笔记');
      audio.playShopUnlock();
      if (!state.tmallBought.notebook) {
        state.tmallBought.notebook = true;
        addCredits(1, '购买【期末高数救命笔记本】，学霸加持！');
      } else {
        ui.showToast('📓 ¥9.9 购买【高数笔记本+黑笔】！复习效率翻倍！', 2.4);
      }
    } else if (itemKey === 'mystery') {
      if (state.credits < 1) {
        audio.playFail();
        ui.showToast('🎁 盲盒需要 1 学分哦，先去小吃街或打卡赚学分吧！', 2.4);
        return;
      }
      state.credits -= 1;
      const roll = Math.random();
      if (roll < 0.45) {
        addCredits(2, '天猫零食盲盒开出隐藏款！净赚 +1 学分！');
        audio.playCheckin(true);
      } else if (roll < 0.80) {
        addCredits(1, '天猫零食盲盒开出“再来一包”返还 1 学分！');
        audio.playCheckin(false);
      } else {
        audio.playEasterEgg();
        ui.showToast('🎁 盲盒开出神秘纸条：“听说光明顶青春记忆馆背后和西山六角凉亭藏着神秘彩蛋哦！”', 4.0);
      }
      saveState();
      renderUI();
      return;
    }
    // 检查任务 D：天猫超市采购任务（冰美式 + 泡面套餐）
    if (!state.tmallQuestDone && state.tmallBought.coffee && state.tmallBought.noodle) {
      state.tmallQuestDone = true;
      audio.playCheckin(true);
      addCredits(3, '完成【天猫超市采购跑腿】任务！');
    } else {
      saveState();
    }
    renderUI();
  }

  function getInteractPrompt(x, z) {
    if (state.rushActive && Math.hypot(x - 72.23, z + 282.84) <= 9.5) {
      return '🏃 按 [E] 早八点名签到！（剩余 ' + Math.ceil(state.rushTimeLeft) + 's）';
    }
    if (Math.hypot(x - luckinShop.cx, z - luckinShop.cz) <= 10.0) {
      return '☕ 按 [E] 进【瑞幸咖啡 · luckin】点单（生椰拿铁/橙C美式）';
    }
    if (Math.hypot(x - cottiShop.cx, z - cottiShop.cz) <= 10.5) {
      return '☕ 按 [E] 进【库迪咖啡 · 二食堂侧门】点单（¥8.8起）';
    }
    if (Math.hypot(x - bakeryShop.cx, z - bakeryShop.cz) <= 9.5) {
      return '🍰 按 [E] 品尝【甜品蛋糕店】草莓奶油千层';
    }
    const st = findNearSnackStall(x, z);
    if (st) {
      const done = !!state.tastedStalls[st.id];
      return '🍢 按 [E] 品尝【' + st.name + '】' + (done ? '（再来一份）' : '（夜市美食打卡）');
    }
    const tm = findNearTmall(x, z);
    if (tm) {
      return '🛒 按 [E] 进入【' + tm.name + '】货架选购';
    }
    const p = findNearPillar(x, z);
    if (!p) return '';
    if (p.id === 'guangmingding') {
      if (!state.litPillars[p.id]) return '✨ 按 [E] 光明顶登顶打卡（+5 学分 + 全景环绕）';
      if (!state.readActive) return '📖 按 [E] 开启光明顶晨间早读（5秒 +2 学分）';
      return '📖 光明顶早读进行中…';
    }
    if (!state.litPillars[p.id]) {
      return '✨ 按 [E] 点亮【' + p.name + '】（+' + p.reward + ' 学分）';
    }
    return '';
  }

  function tryInteractE(x, z, onPillarCheckin) {
    // 1. 优先响应早八极限赶课签到
    if (state.rushActive && Math.hypot(x - 72.23, z + 282.84) <= 9.5) {
      completeRushQuest(true);
      return true;
    }
    // 1b. 图书馆后门「瑞幸咖啡」与「甜品蛋糕店」互动
    if (Math.hypot(x - luckinShop.cx, z - luckinShop.cz) <= 10.0) {
      audio.playMount(true);
      openLuckinModal();
      return true;
    }
    if (Math.hypot(x - cottiShop.cx, z - cottiShop.cz) <= 10.5) {
      audio.playMount(true);
      openCottiModal();
      return true;
    }
    if (Math.hypot(x - bakeryShop.cx, z - bakeryShop.cz) <= 9.5) {
      spendWallet(15.0, '🍰草莓千层');
      state.speedBuffTimer = Math.max(state.speedBuffTimer, 20.0);
      audio.playCheckin(false);
      ui.showToast('🍰 在图书馆后门甜品店买了【奶油草莓千层】！甜度满分，移速 +30%！', 3.0);
      saveState();
      renderUI();
      return true;
    }
    // 2. 相思湖小吃街摊位互动（品尝美食 + 移速 Buff + 夜市任务进度）
    const st = findNearSnackStall(x, z);
    if (st) {
      const isNew = !state.tastedStalls[st.id];
      state.tastedStalls[st.id] = true;
      state.speedBuffTimer = Math.max(state.speedBuffTimer, 20.0);
      audio.playCheckin(false);
      ui.showToast(st.msg, 3.2);
      const count = Object.keys(state.tastedStalls).filter(k => state.tastedStalls[k]).length;
      if (!state.snackQuestDone && count >= 3) {
        state.snackQuestDone = true;
        setTimeout(() => {
          audio.playCheckin(true);
          addCredits(4, '完成【夜市美食打卡】！获封「🍢 数科院干饭王」');
        }, 700);
      } else if (isNew) {
        saveState();
      }
      renderUI();
      return true;
    }
    // 3. 天猫校园超市互动（打开补给面板）
    const tm = findNearTmall(x, z);
    if (tm) {
      audio.playMount(true);
      openTmallModal(tm.name);
      return true;
    }
    // 4. 打卡光柱 / 光明顶早读
    const p = findNearPillar(x, z);
    if (!p) return false;
    if (!state.litPillars[p.id]) {
      state.litPillars[p.id] = true;
      const allLit = CHECKIN_PILLARS.every(cp => state.litPillars[cp.id]);
      audio.playCheckin(allLit || p.isMain);
      addCredits(p.reward, '点亮【' + p.name + '】');
      if (p.isMain) {
        // 光明顶首次登顶：短暂全景环绕运镜（3.8s）
        player.startOrbit(world.gmd.x, world.gmd.y + 3.5, world.gmd.z, {
          radius: 22, height: 9.5, duration: 3.8, speed: 0.85
        });
        ui.showToast('🏔️ 光明顶首次登顶成功！+5 学分 · 触发山巅全景环绕运镜', 3.8);
      }
      if (allLit && !state.explorerMaster) {
        state.explorerMaster = true;
        saveState();
        setTimeout(() => {
          audio.playCheckin(true);
          ui.showToast('🏆 解锁成就【校园探索大师】！已点亮全部校园核心光柱！', 4.5);
        }, 900);
      }
      if (onPillarCheckin) onPillarCheckin(p);
      renderUI();
      return true;
    }
    // 已点亮光明顶后，按 E 开启晨间早读
    if (p.id === 'guangmingding' && !state.readActive) {
      startReadingQuest();
      return true;
    }
    if (onPillarCheckin) {
      onPillarCheckin(p);
      return true;
    }
    return false;
  }

  /* ---------------- 4. 学分兑换商店 ---------------- */
  function buyShopItem(key) {
    const costs = { scooter: 5, capAura: 10, fireworks: 15 };
    const names = {
      scooter: '校园小电驴（按 F 键随时开关，移速翻倍）',
      capAura: '学士帽 & 学霸旋转光环（已自动佩戴）',
      fireworks: '光明顶特权（G 键烟花）& 昼夜氛围自由切换'
    };
    const cost = costs[key];
    if (!cost) return false;
    if (state.shop[key]) {
      ui.showToast('已兑换过该特权啦~', 1.8);
      return false;
    }
    if (state.credits < cost) {
      audio.playFail();
      ui.showToast('学分不足！需要 ' + cost + ' 学分（当前 ' + state.credits + ' 学分），去做早八/早读/打卡赚学分吧！', 2.8);
      return false;
    }
    state.credits -= cost;
    state.shop[key] = true;
    syncPlayerPerks();
    if (key === 'scooter') player.state.personalScooterOn = true;
    saveState();
    audio.playShopUnlock();
    ui.showToast('🎉 兑换成功：' + names[key], 3.4);
    renderUI();
    return true;
  }

  function togglePersonalScooter() {
    if (!state.shop.scooter) {
      ui.showToast('🛵 请先在学分商店用 5 学分兑换【校园小电驴】！', 2.4);
      return false;
    }
    player.state.personalScooterOn = !player.state.personalScooterOn;
    audio.playMount(player.state.personalScooterOn);
    ui.showToast(player.state.personalScooterOn ? '🛵 已开启校园小电驴（移速翻倍 · 按 F 收起）' : '🚶 已收起校园小电驴', 2.0);
    return player.state.personalScooterOn;
  }

  /* ---------------- 每帧更新（倒计时 / 早读进度 / 烟花粒子） ---------------- */
  function update(dt) {
    updateFireworks(dt);
    if (state.speedBuffTimer > 0) state.speedBuffTimer = Math.max(0, state.speedBuffTimer - dt);
    if (state.rushActive) {
      state.rushTimeLeft -= dt;
      const curSec = Math.ceil(state.rushTimeLeft);
      if (curSec !== state.rushLastSec && curSec > 0 && curSec <= 10) {
        state.rushLastSec = curSec;
        audio.playTick(curSec <= 5);
      }
      if (state.rushTimeLeft <= 0) {
        state.rushTimeLeft = 0;
        completeRushQuest(false);
      } else {
        const el = document.getElementById('rush-timer');
        if (el) el.textContent = state.rushTimeLeft.toFixed(1) + 's';
      }
    }
    if (state.readActive) {
      state.readProgress += dt / 5.0;
      state.readQuoteTimer += dt;
      if (state.readQuoteTimer >= 1.35 && state.readProgress < 0.96) {
        state.readQuoteTimer = 0;
        audio.playReadWord();
        spawnFloatingQuote(READING_QUOTES[Math.floor(Math.random() * READING_QUOTES.length)]);
      }
      updateReadBarUI();
      if (state.readProgress >= 1.0) {
        state.readActive = false;
        state.readProgress = 0;
        state.readDoneCount++;
        const cb = state.readOnFinish;
        state.readOnFinish = null;
        updateReadBarUI();
        audio.playCheckin(false);
        addCredits(2, '光明顶晨间早读打卡完成！');
        renderUI();
        if (cb) cb();
      }
    }
  }

  /* ---------------- 3D 呼吸光柱 & 3D 烟花渲染几何 ---------------- */
  function pushPillarBeam(arr, x, z, radius, height, colRGB, alpha) {
    const gy = world.walkHeightAt(x, z) + 0.05;
    const N = 10;
    const cBot = [colRGB[0], colRGB[1], colRGB[2], alpha];
    const cTop = [colRGB[0], colRGB[1], colRGB[2], 0.0];
    for (let i = 0; i < N; i++) {
      const a0 = (i / N) * Math.PI * 2, a1 = ((i + 1) / N) * Math.PI * 2;
      const x0 = x + Math.cos(a0) * radius, z0 = z + Math.sin(a0) * radius;
      const x1 = x + Math.cos(a1) * radius, z1 = z + Math.sin(a1) * radius;
      world.addDecalQuad(arr,
        [x0, gy, z0], [x1, gy, z1],
        [x1, gy + height, z1], [x0, gy + height, z0],
        cBot, cBot, cTop, cTop
      );
    }
  }

  function appendPillarDecals(arr, time) {
    // 1. 呼吸打卡光柱（光明顶金色核心 + 4 个蓝色关联点）
    for (const p of CHECKIN_PILLARS) {
      const lit = !!state.litPillars[p.id];
      const pulse = 0.5 + 0.5 * Math.sin(time * 2.8 + p.x * 0.05);
      const col = p.isMain ? [1.0, 0.82, 0.22] : (lit ? [0.22, 0.96, 0.58] : [0.22, 0.72, 1.0]);
      const h = (p.isMain ? 22.0 : 15.0) + pulse * 3.5;
      const r = (p.isMain ? 1.55 : 1.15) + pulse * 0.25;
      const a = (lit ? 0.24 : 0.42) + pulse * 0.14;
      pushPillarBeam(arr, p.x, p.z, r, h, col, a);
    }
    // 2. 早八赶课红色高耸指引光柱（吉贤 2教）
    if (state.rushActive) {
      const pulse = 0.5 + 0.5 * Math.sin(time * 7.0);
      pushPillarBeam(arr, 72.23, -282.84, 1.85 + pulse * 0.45, 38.0, [1.0, 0.18, 0.18], 0.58 + pulse * 0.20);
    }
    // 2b. 小吃街美食摊位暖橙互动光柱 & 天猫校园超市天猫红互动光柱
    for (const st of SNACK_STALLS) {
      const done = !!state.tastedStalls[st.id];
      const pulse = 0.5 + 0.5 * Math.sin(time * 3.2 + st.pos[0] * 0.2);
      pushPillarBeam(arr, st.pos[0], st.pos[1], 0.72 + pulse * 0.15, done ? 3.2 : 5.8, done ? [0.28, 0.94, 0.56] : [1.0, 0.56, 0.16], done ? 0.18 : 0.36);
    }
    for (const tm of TMALL_SHOPS) {
      const pulse = 0.5 + 0.5 * Math.sin(time * 2.6 + tm.x * 0.1);
      pushPillarBeam(arr, tm.x, tm.z, 1.15 + pulse * 0.2, 7.5, [0.98, 0.20, 0.28], 0.24 + pulse * 0.12);
    }
    // 图书馆后门瑞幸咖啡克莱因蓝光柱 + 二食堂侧门库迪咖啡经典红光柱
    const lkP = 0.5 + 0.5 * Math.sin(time * 2.8);
    pushPillarBeam(arr, luckinShop.cx + 2.2, luckinShop.cz + 3.8, 1.0 + lkP * 0.18, 7.2, [0.20, 0.52, 1.0], 0.30 + lkP * 0.14);
    pushPillarBeam(arr, cottiShop.cx + 3.6, cottiShop.cz - 0.8, 1.0 + lkP * 0.18, 7.2, [0.94, 0.16, 0.22], 0.30 + lkP * 0.14);
    // 3. 3D 烟花拖尾与星芒光晕
    for (const sh of fireworkShells) {
      const c = [sh.col[0], sh.col[1], sh.col[2], 0.92];
      const c0 = [sh.col[0], sh.col[1], sh.col[2], 0.0];
      world.addDecalQuad(arr,
        [sh.x - 0.18, sh.y, sh.z], [sh.x + 0.18, sh.y, sh.z],
        [sh.x + 0.06, sh.y - 2.6, sh.z], [sh.x - 0.06, sh.y - 2.6, sh.z],
        c, c, c0, c0
      );
    }
  }

  function appendFireworkVerts(dyn) {
    for (const sh of fireworkShells) {
      world.addBox(dyn, sh.x, sh.y - 0.22, sh.z, 0.36, 0.44, 0.36, 0, sh.col, [14, 1.5]);
    }
    for (const sp of fireworkSparks) {
      const f = Math.max(0.12, sp.life / sp.maxLife);
      const sz = sp.size * (0.45 + 0.75 * f);
      const c = [sp.col[0] * (0.5 + 0.5 * f), sp.col[1] * (0.5 + 0.5 * f), sp.col[2] * (0.5 + 0.5 * f)];
      world.addBox(dyn, sp.x, sp.y - sz * 0.5, sp.z, sz, sz, sz, 0, c, [14, 1.4]);
    }
  }

  /* ---------------- UI 绑定与渲染 ---------------- */
  function updateReadBarUI() {
    const wrap = document.getElementById('read-bar-wrap');
    const fill = document.getElementById('read-bar-fill');
    const pct = document.getElementById('read-bar-pct');
    if (!wrap) return;
    if (state.readActive) {
      wrap.classList.add('show');
      const p = Math.min(100, Math.round(state.readProgress * 100));
      if (fill) fill.style.width = p + '%';
      if (pct) pct.textContent = p + '%';
    } else {
      wrap.classList.remove('show');
    }
  }

  function renderUI() {
    // 1. 学分与称号
    const crEl = document.getElementById('gp-credits');
    const tiEl = document.getElementById('gp-title');
    if (crEl) crEl.textContent = state.credits + ' 学分';
    if (tiEl) tiEl.textContent = getTitle();

    // 2. 今日任务面板状态
    const rushBtn = document.getElementById('btn-quest-rush');
    const rushStat = document.getElementById('quest-rush-stat');
    if (rushBtn) rushBtn.textContent = state.rushActive ? '进行中…' : '开始赶课';
    if (rushStat) {
      rushStat.innerHTML = state.rushActive
        ? '倒计时 <b id="rush-timer" style="color:#ff7b7b">' + state.rushTimeLeft.toFixed(1) + 's</b> · 冲往吉贤2教按E'
        : (state.rushDoneCount > 0 ? '已完成 ' + state.rushDoneCount + ' 次（+3学分）' : '45秒跑到教学楼签到 +3学分');
    }
    const readStat = document.getElementById('quest-read-stat');
    if (readStat) {
      readStat.textContent = state.readActive
        ? '早读读条中…'
        : (state.readDoneCount > 0 ? '已完成 ' + state.readDoneCount + ' 次（+2学分）' : '光明顶按E早读5秒 +2学分');
    }
    const litCount = CHECKIN_PILLARS.filter(p => state.litPillars[p.id]).length;
    const pilStat = document.getElementById('quest-pillar-stat');
    if (pilStat) {
      pilStat.textContent = '核心光柱 ' + litCount + '/' + CHECKIN_PILLARS.length + (state.explorerMaster ? ' · 🏆探索大师' : '');
    }
    const snackCount = Object.keys(state.tastedStalls).filter(k => state.tastedStalls[k]).length;
    const snackStat = document.getElementById('quest-snack-stat');
    if (snackStat) {
      snackStat.textContent = state.snackQuestDone
        ? '✅ 已获封数科院干饭王 (+4学分)'
        : '已品尝 ' + Math.min(3, snackCount) + '/3 家摊位 · 奖励 +4学分';
    }
    const tmCount = (state.tmallBought.coffee ? 1 : 0) + (state.tmallBought.noodle ? 1 : 0);
    const tmStat = document.getElementById('quest-tmall-stat');
    if (tmStat) {
      tmStat.textContent = state.tmallQuestDone
        ? '✅ 已完成补给采购 (+3学分)'
        : '冰美式+泡面 ' + tmCount + '/2 · 奖励 +3学分';
    }
    const tmProg = document.getElementById('tmall-quest-prog');
    if (tmProg) {
      tmProg.textContent = (state.tmallQuestDone
        ? '✅ 超市采购任务已完成（+3学分）'
        : '采购任务：冰美式 ' + (state.tmallBought.coffee ? '✓' : '○') + ' · 泡面套餐 ' + (state.tmallBought.noodle ? '✓' : '○'))
        + ' ｜ 💳 校园卡余额 ¥' + state.campusWallet.toFixed(1);
    }
    const bagEl = document.getElementById('tmall-bag-list');
    if (bagEl) {
      bagEl.textContent = state.bagItems.length ? ('🎒 已购：' + state.bagItems.join(' · ')) : '🎒 购物袋空空如也，快挑点零食饮料吧~';
    }
    const lkWallet = document.getElementById('luckin-wallet');
    if (lkWallet) {
      lkWallet.textContent = '💳 校园卡余额 ¥' + state.campusWallet.toFixed(1) + (state.luckinDone ? ' · ✅ 已领瑞幸首单 +2学分' : ' · 首单点咖啡奖励 +2学分');
    }
    const ctWallet = document.getElementById('cotti-wallet');
    if (ctWallet) {
      ctWallet.textContent = '💳 校园卡余额 ¥' + state.campusWallet.toFixed(1) + (state.cottiDone ? ' · ✅ 已领库迪首单 +2学分' : ' · 首单点咖啡奖励 +2学分');
    }

    // 3. 兑换商店按钮状态
    const mapBuy = [
      ['buy-scooter', 'scooter', '5 学分兑换', '已解锁 (F键开关)'],
      ['buy-cap', 'capAura', '10 学分兑换', '已佩戴'],
      ['buy-fireworks', 'fireworks', '15 学分兑换', '已解锁 (G键烟花)']
    ];
    for (const [id, k, txtBuy, txtDone] of mapBuy) {
      const b = document.getElementById(id);
      if (!b) continue;
      b.textContent = state.shop[k] ? txtDone : txtBuy;
      b.classList.toggle('owned', !!state.shop[k]);
    }
    const atmRow = document.getElementById('shop-atmo-row');
    if (atmRow) atmRow.classList.toggle('locked', !state.shop.fireworks);
  }

  function bindUI() {
    // 折叠地标传送栏
    const lmList = document.getElementById('lm-dock-list');
    if (lmList) {
      lmList.innerHTML = '';
      TELEPORT_LANDMARKS.forEach((lm, idx) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'lm-dock-item' + (lm.highlight ? ' is-gmd' : '');
        btn.innerHTML = '<span class="lm-key">' + (idx + 1) + '</span><span class="lm-name">' + lm.name + '</span><span class="lm-sub">' + lm.sub + '</span>';
        btn.addEventListener('click', e => {
          e.stopPropagation();
          teleportToLandmark(idx);
        });
        lmList.appendChild(btn);
      });
    }
    const dockToggle = document.getElementById('lm-dock-toggle');
    const dockEl = document.getElementById('lm-dock');
    if (dockToggle && dockEl) {
      dockToggle.addEventListener('click', e => {
        e.stopPropagation();
        dockEl.classList.toggle('collapsed');
        dockToggle.textContent = dockEl.classList.contains('collapsed') ? '展开地标 ▾' : '收起 ▴';
      });
    }

    // 任务按钮
    const btnRush = document.getElementById('btn-quest-rush');
    if (btnRush) btnRush.addEventListener('click', e => { e.stopPropagation(); startRushQuest(); });
    const btnRead = document.getElementById('btn-quest-read');
    if (btnRead) btnRead.addEventListener('click', e => {
      e.stopPropagation();
      const dist = Math.hypot(player.state.x - gmdX, player.state.z - gmdZ);
      if (dist > 18) {
        teleportToLandmark('guangmingding');
        ui.showToast('🏔️ 正前往光明顶，到达后按 E 开启晨间早读！', 2.4);
      } else {
        startReadingQuest();
      }
    });
    const btnSnack = document.getElementById('btn-quest-snack');
    if (btnSnack) btnSnack.addEventListener('click', e => {
      e.stopPropagation();
      teleportToLandmark('snack_street');
      if (hooks.setAtmosphere) hooks.setAtmosphere(20.6, '夜市烟火 20:36');
      ui.showToast('🍢 欢迎来到相思湖小吃街！走近锅巴土豆、山哥烧卤饭、烤面筋等摊位按 E 品尝打卡！', 3.4);
    });
    const btnTmall = document.getElementById('btn-quest-tmall');
    if (btnTmall) btnTmall.addEventListener('click', e => {
      e.stopPropagation();
      teleportToLandmark('tmall_shop');
      ui.showToast('🛒 正前往天猫校园超市！到达门口按 E 打开补给面板采购冰美式与泡面！', 3.2);
    });
    document.querySelectorAll('[data-tmall-buy]').forEach(btn => {
      btn.addEventListener('click', e => {
        e.stopPropagation();
        buyTmallSupply(btn.dataset.tmallBuy);
      });
    });
    const tmClose = document.getElementById('tmall-modal-close');
    if (tmClose) tmClose.addEventListener('click', e => { e.stopPropagation(); closeTmallModal(); });
    document.querySelectorAll('[data-luckin-buy]').forEach(btn => {
      btn.addEventListener('click', e => {
        e.stopPropagation();
        orderLuckinDrink(btn.dataset.luckinBuy);
      });
    });
    const lkClose = document.getElementById('luckin-modal-close');
    if (lkClose) lkClose.addEventListener('click', e => { e.stopPropagation(); closeLuckinModal(); });
    document.querySelectorAll('[data-cotti-buy]').forEach(btn => {
      btn.addEventListener('click', e => {
        e.stopPropagation();
        orderCottiDrink(btn.dataset.cottiBuy);
      });
    });
    const ctClose = document.getElementById('cotti-modal-close');
    if (ctClose) ctClose.addEventListener('click', e => { e.stopPropagation(); closeCottiModal(); });

    // 学分商店展开与购买
    const shopToggle = document.getElementById('gp-credit-btn');
    const shopPanel = document.getElementById('gp-shop-panel');
    if (shopToggle && shopPanel) {
      shopToggle.addEventListener('click', e => {
        e.stopPropagation();
        shopPanel.classList.toggle('open');
      });
    }
    const bScooter = document.getElementById('buy-scooter');
    if (bScooter) bScooter.addEventListener('click', e => { e.stopPropagation(); buyShopItem('scooter'); });
    const bCap = document.getElementById('buy-cap');
    if (bCap) bCap.addEventListener('click', e => { e.stopPropagation(); buyShopItem('capAura'); });
    const bFw = document.getElementById('buy-fireworks');
    if (bFw) bFw.addEventListener('click', e => { e.stopPropagation(); buyShopItem('fireworks'); });

    document.querySelectorAll('[data-shop-atmo]').forEach(btn => {
      btn.addEventListener('click', e => {
        e.stopPropagation();
        if (!state.shop.fireworks && (!hooks.isFreeMode || !hooks.isFreeMode())) {
          ui.showToast('需先兑换 15 学分特权或在自由探索模式使用！', 2.2);
          return;
        }
        const h = parseFloat(btn.dataset.shopAtmo);
        if (hooks.setAtmosphere) hooks.setAtmosphere(h, btn.textContent);
      });
    });

    renderUI();
  }

  loadState();
  bindUI();

  return {
    state,
    TELEPORT_LANDMARKS,
    CHECKIN_PILLARS,
    getTitle,
    addCredits,
    spendCredits,
    resetTransientQuests,
    teleportToLandmark,
    startRushQuest,
    completeRushQuest,
    startReadingQuest,
    findNearPillar,
    getInteractPrompt,
    tryInteractE,
    buyShopItem,
    togglePersonalScooter,
    launchFirework,
    triggerGuangmingdingFireworks,
    isTmallOpen,
    openTmallModal,
    closeTmallModal,
    buyTmallSupply,
    isLuckinOpen,
    openLuckinModal,
    closeLuckinModal,
    orderLuckinDrink,
    isCottiOpen,
    openCottiModal,
    closeCottiModal,
    orderCottiDrink,
    getSpeedBuffMult: () => (state.speedBuffTimer > 0 ? 1.3 : 1.0),
    update,
    appendPillarDecals,
    appendFireworkVerts,
    renderUI
  };
};
