'use strict';
/* ============================================================================
   独立校园彩蛋系统（EasterEggSystem）
   - 完全独立模块，带总开关 ENABLE_EASTER_EGGS = true
   - 不计入主线进度、不影响学分结算、不与主循环/剧本模式强耦合
   - 可随时在 EASTER_EGG_CONFIG 数组中增删改彩蛋或一键关闭
   ============================================================================ */
window.XSH = window.XSH || {};

const ENABLE_EASTER_EGGS = true;

const EASTER_EGG_CONFIG = [
  {
    id: 'egg_gmd_crest',
    name: '神秘数科院校徽',
    type: 'crest',
    x: 10.76,
    z: 278.14,
    radius: 4.5,
    color: [1.0, 0.84, 0.28],
    title: '✨ 发现隐藏彩蛋 · 神秘数科院校徽',
    body: '你绕到了光明顶青春记忆馆背后的悬崖观景暗台！这里静静悬浮着一枚散发微光的黄金校徽，背面刻着一行小字：“向数科出发，愿每个在青春记忆馆吹过晚风的人，都不忘抬头看星。”'
  },
  {
    id: 'egg_lib_note',
    name: '学长留下的早八纸条',
    type: 'note',
    x: 155.5,
    z: -221.5,
    radius: 4.5,
    color: [0.45, 0.92, 1.0],
    title: '📜 发现隐藏彩蛋 · 学长留下的纸条',
    body: '你在吉星图书馆前绿坡的紫荆花树影下发现了一张压在石台上的泛黄纸条：“致后来人：早八千万别只定一个闹钟；二食堂的干饭橘猫喜欢被摸头；图书馆后门的瑞幸和蛋糕店，是期末周续命的秘密基地！”'
  },
  {
    id: 'egg_pavilion_statue',
    name: '西山凉亭神秘守护雕像',
    type: 'statue',
    x: -452.2,
    z: 165.4,
    radius: 5.0,
    color: [0.52, 1.0, 0.72],
    title: '🗿 发现隐藏彩蛋 · 数科院神秘守护雕像',
    body: '在一岭西山六角观景凉亭旁，你发现了一尊青玉微光小雕像！传说在日落时分向它许愿，早八点名永远不会抽到你，校园小电驴上坡永远满电！'
  }
];

window.XSH.ENABLE_EASTER_EGGS = ENABLE_EASTER_EGGS;
window.XSH.EASTER_EGG_CONFIG = EASTER_EGG_CONFIG;

window.XSH.createEasterEggSystem = function (world, audio) {
  const STORAGE_KEY = 'xsh_independent_easter_eggs_v1';
  const enabled = !!ENABLE_EASTER_EGGS;
  const found = {};

  function load() {
    if (!enabled) return;
    try {
      const arr = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
      if (Array.isArray(arr)) {
        for (const id of arr) found[id] = true;
      }
    } catch (_) {}
  }

  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(Object.keys(found).filter(k => found[k])));
    } catch (_) {}
  }

  function getFoundCount() {
    return EASTER_EGG_CONFIG.filter(e => found[e.id]).length;
  }

  function updateBadgeUI() {
    const badge = document.getElementById('egg-badge');
    if (!badge) return;
    if (!enabled) {
      badge.style.display = 'none';
      return;
    }
    badge.style.display = '';
    const n = getFoundCount();
    badge.textContent = '🥚 隐藏彩蛋 ' + n + '/' + EASTER_EGG_CONFIG.length;
    badge.classList.toggle('all-found', n === EASTER_EGG_CONFIG.length);
  }

  function showEggModal(egg, isNew) {
    const modal = document.getElementById('egg-modal');
    const titleEl = document.getElementById('egg-modal-title');
    const bodyEl = document.getElementById('egg-modal-body');
    const progEl = document.getElementById('egg-modal-prog');
    if (!modal) return;
    if (titleEl) titleEl.textContent = egg.title + (isNew ? '（新发现！）' : '（已收录）');
    if (bodyEl) bodyEl.textContent = egg.body;
    if (progEl) {
      const n = getFoundCount();
      progEl.textContent = '独立彩蛋图鉴进度：' + n + ' / ' + EASTER_EGG_CONFIG.length +
        (n === EASTER_EGG_CONFIG.length ? ' · 🎉 已集齐全部校园隐藏彩蛋！' : '（不影响主线与学分）');
    }
    modal.classList.add('open');
  }

  function closeModal() {
    const modal = document.getElementById('egg-modal');
    if (modal) modal.classList.remove('open');
  }

  function isModalOpen() {
    const modal = document.getElementById('egg-modal');
    return !!(modal && modal.classList.contains('open'));
  }

  function findNearEgg(x, z) {
    if (!enabled) return null;
    for (const egg of EASTER_EGG_CONFIG) {
      if (Math.hypot(x - egg.x, z - egg.z) <= egg.radius) return egg;
    }
    return null;
  }

  function getPrompt(x, z) {
    const egg = findNearEgg(x, z);
    if (!egg) return '';
    return '🥚 按 [E] 查看隐藏彩蛋 · ' + egg.name;
  }

  function tryInteractE(x, z) {
    if (!enabled) return false;
    const egg = findNearEgg(x, z);
    if (!egg) return false;
    const isNew = !found[egg.id];
    if (isNew) {
      found[egg.id] = true;
      save();
      updateBadgeUI();
    }
    if (audio && audio.playEasterEgg) audio.playEasterEgg();
    showEggModal(egg, isNew);
    return true;
  }

  // 渲染 3D 隐藏彩蛋实体（悬浮旋转发光校徽 / 纸条石台 / 守护雕像）
  function appendEggVerts(dyn, time) {
    if (!enabled) return;
    for (let i = 0; i < EASTER_EGG_CONFIG.length; i++) {
      const egg = EASTER_EGG_CONFIG[i];
      const gy = world.walkHeightAt(egg.x, egg.z);
      const bob = Math.sin(time * 2.4 + i * 1.7) * 0.16;
      const rot = time * 1.5 + i;
      const col = egg.color;
      // 底座石墩
      world.addBox(dyn, egg.x, gy, egg.z, 0.72, 0.36, 0.72, rot * 0.2, [0.32, 0.35, 0.40], [0, 0]);
      if (egg.type === 'crest') {
        // 旋转发光校徽菱形双环
        world.addBox(dyn, egg.x, gy + 0.85 + bob, egg.z, 0.54, 0.54, 0.12, rot, col, [14, 1.3]);
        world.addBox(dyn, egg.x, gy + 0.96 + bob, egg.z, 0.32, 0.32, 0.16, rot + 0.78, [0.22, 0.82, 1.0], [14, 1.4]);
      } else if (egg.type === 'note') {
        // 发光悬浮卷轴纸条
        world.addBox(dyn, egg.x, gy + 0.78 + bob, egg.z, 0.48, 0.34, 0.05, rot * 0.6, [0.98, 0.94, 0.80], [14, 1.1]);
        world.addBox(dyn, egg.x, gy + 0.78 + bob, egg.z, 0.52, 0.06, 0.08, rot * 0.6, col, [14, 1.2]);
      } else {
        // 神秘青玉守护小雕像
        world.addBox(dyn, egg.x, gy + 0.36, egg.z, 0.44, 0.68, 0.44, 0.4, [0.24, 0.62, 0.48], [0, 0]);
        world.addBox(dyn, egg.x, gy + 1.06 + bob * 0.5, egg.z, 0.34, 0.34, 0.34, rot, col, [14, 1.35]);
      }
    }
  }

  function appendEggDecals(arr, time) {
    if (!enabled) return;
    for (let i = 0; i < EASTER_EGG_CONFIG.length; i++) {
      const egg = EASTER_EGG_CONFIG[i];
      const gy = world.walkHeightAt(egg.x, egg.z) + 0.07;
      const pulse = 0.5 + 0.5 * Math.sin(time * 3.4 + i * 2.0);
      const r = 1.35 + pulse * 0.45;
      const c = [egg.color[0], egg.color[1], egg.color[2], 0.34 + pulse * 0.18];
      const e = [egg.color[0], egg.color[1], egg.color[2], 0.0];
      const N = 12;
      for (let k = 0; k < N; k++) {
        const a0 = (k / N) * Math.PI * 2, a1 = ((k + 1) / N) * Math.PI * 2;
        arr.push(egg.x, gy, egg.z, c[0], c[1], c[2], c[3]);
        arr.push(egg.x + Math.cos(a0) * r, gy, egg.z + Math.sin(a0) * r, e[0], e[1], e[2], e[3]);
        arr.push(egg.x + Math.cos(a1) * r, gy, egg.z + Math.sin(a1) * r, e[0], e[1], e[2], e[3]);
      }
    }
  }

  // 绑定弹窗关闭按钮
  const closeBtn = document.getElementById('egg-modal-close');
  if (closeBtn) closeBtn.addEventListener('click', e => { e.stopPropagation(); closeModal(); });

  load();
  updateBadgeUI();

  return {
    enabled,
    config: EASTER_EGG_CONFIG,
    found,
    getFoundCount,
    findNearEgg,
    getPrompt,
    tryInteractE,
    isModalOpen,
    closeModal,
    appendEggVerts,
    appendEggDecals,
    updateBadgeUI
  };
};
