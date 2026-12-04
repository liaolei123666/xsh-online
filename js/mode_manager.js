'use strict';
/* ============================================================================
   开局模式二选一与剧本模式状态机（GameModeManager + STORY_CHAPTERS）
   - 管理 MENU / FREE / STORY 三种状态，互不干扰
   - MENU：不黑屏，直接渲染 3D 校园并围绕【光明顶】缓慢环绕运镜
   - STORY：4 幕线性推进（07:50清晨早八 -> 09:30光明顶早读 -> 18:00黄昏漫步 -> 21:00夜战光明顶终章烟花报告）
   - 切换模式仅重置游戏与任务状态，不重新加载 WebGL2 上下文
   ============================================================================ */
window.XSH = window.XSH || {};

const STORY_CHAPTERS = [
  {
    id: 'act1_morning_rush',
    actLabel: '第 1 幕 · 07:50 清晨 · 早八生死时速',
    objective: '45 秒内冲到【吉贤 2教】红色光柱按 E 完成早八点名签到',
    targetHour: 7.75,
    raining: false,
    introText: '“完蛋！闹钟没响，还有 45 秒早八点名！快往吉贤 2 教冲刺！”',
    successText: '“极限滑铲进教室！点名刚念到我的名字，稳稳拿下 +3 学分！”',
    lateText: '“完了还是晚了一秒……被老师微笑记名并收获全班注目礼，下次一定多定五个闹钟！”',
    reward: 3
  },
  {
    id: 'act2_gmd_reading',
    actLabel: '第 2 幕 · 09:30 上午 · 光明顶早读',
    objective: '前往【光明顶】按 E 完成 5 秒晨间早读打卡（可点击快捷传送或步行上山）',
    targetHour: 9.6,
    raining: false,
    introText: '“好险逃过一劫，去光明顶吹吹风、背几个单词回回血吧。”',
    doneText: '“山顶的风真舒服！背完 Abandon 又充满干劲了，+2 学分到手！”',
    reward: 2
  },
  {
    id: 'act3_sunset_walk',
    actLabel: '第 3 幕 · 18:00 黄昏 · 校园漫步',
    objective: '趁着落日黄昏，前往【数科院田径场】或【吉星图书馆】按 E 完成黄昏打卡',
    targetHour: 17.78,
    raining: false,
    introText: '“忙了一天，趁着夕阳去操场或图书馆再打个卡吧。”',
    doneText: '“橘色的晚霞洒满紫荆花和教学楼，这就是数科院最治愈的傍晚啊。”',
    reward: 3
  },
  {
    id: 'act4_night_finale',
    actLabel: '第 4 幕 · 21:00 夜晚 · 决战光明顶·青春记忆馆（终章）',
    objective: '夜色降临，再次登上【光明顶 · 青春记忆馆】按 E 点燃终章烟花',
    targetHour: 21.25,
    raining: false,
    introText: '“夜色降临，回到光明顶青春记忆馆看看今晚亮灯的校园吧。”',
    doneText: '“万家灯火与漫天烟花在南宁数字科技学院夜空绽放——早八与青春记忆馆的 24 小时，圆满收官！”',
    reward: 5
  }
];

window.XSH.STORY_CHAPTERS = STORY_CHAPTERS;

window.XSH.createGameModeManager = function (world, player, gameplay, audio, ui, hooks) {
  let mode = 'MENU'; // 'MENU' | 'FREE' | 'STORY'
  let storyIdx = -1;
  let storyStartTime = 0;
  let storyCreditsEarned = 0;
  let storyLate = false;
  let storyFinished = false;
  let fireworkLoopTimer = 0;

  // 平滑光照过渡
  let targetHour = null;

  // 剧情字幕框状态
  let subtitleVisible = false;
  let subtitleOnContinue = null;

  function showSubtitle(speaker, text, onContinue) {
    subtitleVisible = true;
    subtitleOnContinue = onContinue || null;
    const box = document.getElementById('story-subtitle');
    const spEl = document.getElementById('story-sub-speaker');
    const txEl = document.getElementById('story-sub-text');
    if (spEl) spEl.textContent = speaker;
    if (txEl) txEl.textContent = text;
    if (box) box.classList.add('show');
  }

  function advanceSubtitle() {
    if (!subtitleVisible) return false;
    subtitleVisible = false;
    const box = document.getElementById('story-subtitle');
    if (box) box.classList.remove('show');
    const cb = subtitleOnContinue;
    subtitleOnContinue = null;
    if (cb) cb();
    return true;
  }

  function updateStoryTopBar() {
    const bar = document.getElementById('story-topbar');
    const actEl = document.getElementById('story-act-label');
    const objEl = document.getElementById('story-obj-text');
    if (!bar) return;
    if (mode === 'STORY' && storyIdx >= 0 && storyIdx < STORY_CHAPTERS.length) {
      const ch = STORY_CHAPTERS[storyIdx];
      bar.classList.add('show');
      if (actEl) actEl.textContent = ch.actLabel;
      if (objEl) objEl.textContent = ch.objective;
    } else {
      bar.classList.remove('show');
    }
  }

  function setModeUI(m) {
    const menuEl = document.getElementById('start-menu');
    const pauseEl = document.getElementById('pause-menu');
    const reportEl = document.getElementById('story-report');
    const questPanel = document.getElementById('quest-panel');
    const lmDock = document.getElementById('lm-dock');
    const hud = document.getElementById('hud');
    const topRight = document.getElementById('topright');
    const hint = document.getElementById('hint');
    const cross = document.getElementById('cross');

    if (menuEl) menuEl.classList.toggle('show', m === 'MENU');
    if (pauseEl) pauseEl.classList.remove('show');
    if (reportEl && m !== 'STORY') reportEl.classList.remove('show');

    const inPlay = (m === 'FREE' || m === 'STORY');
    if (hud) hud.style.display = inPlay ? '' : 'none';
    if (topRight) topRight.style.display = inPlay ? '' : 'none';
    if (hint) hint.style.display = inPlay ? '' : 'none';
    if (cross) cross.style.display = inPlay ? '' : 'none';

    // 自由模式开放全部任务面板与地标传送；剧本模式隐藏自由任务面板，保留地标栏便捷导航
    if (questPanel) questPanel.style.display = (m === 'FREE') ? '' : 'none';
    if (lmDock) lmDock.style.display = inPlay ? '' : 'none';
    updateStoryTopBar();
  }

  function enterMenu() {
    mode = 'MENU';
    storyIdx = -1;
    storyFinished = false;
    subtitleVisible = false;
    subtitleOnContinue = null;
    const subBox = document.getElementById('story-subtitle');
    if (subBox) subBox.classList.remove('show');
    const reportEl = document.getElementById('story-report');
    if (reportEl) reportEl.classList.remove('show');

    gameplay.resetTransientQuests();
    if (hooks.exitInteriorIfAny) hooks.exitInteriorIfAny();
    if (document.pointerLockElement) {
      try { document.exitPointerLock(); } catch (_) {}
    }

    // 主菜单不黑屏：相机围绕【光明顶】缓慢环绕运镜作为动态 3D 背景！
    targetHour = 16.35;
    if (hooks.setRain) hooks.setRain(false);
    player.cancelLerp();
    player.startOrbit(world.gmd.x, world.gmd.y + 3.0, world.gmd.z, {
      radius: 30, height: 11.5, duration: 0, speed: 0.16, startAngle: 0.6
    });
    setModeUI('MENU');
  }

  function startFreeMode(keepPosition) {
    mode = 'FREE';
    storyIdx = -1;
    storyFinished = false;
    subtitleVisible = false;
    subtitleOnContinue = null;
    const subBox = document.getElementById('story-subtitle');
    if (subBox) subBox.classList.remove('show');
    const reportEl = document.getElementById('story-report');
    if (reportEl) reportEl.classList.remove('show');

    gameplay.resetTransientQuests();
    player.stopOrbit();
    player.cancelLerp();
    if (!keepPosition) {
      player.state.x = world.spawn.x;
      player.state.z = world.spawn.z;
      player.state.y = world.walkHeightAt(world.spawn.x, world.spawn.z);
      player.state.yaw = world.spawn.yaw;
      player.state.bodyYaw = world.spawn.yaw;
      player.state.pitch = 0.02;
      if (hooks.syncCamFromPlayer) hooks.syncCamFromPlayer();
    }
    setModeUI('FREE');
    audio.playMount(true);
    ui.showToast('🌍 已进入【自由探索模式】· 地标传送、早八/早读任务、学分商店与隐藏彩蛋全开放！', 3.4);
  }

  function startStoryChapter(idx) {
    storyIdx = idx;
    const ch = STORY_CHAPTERS[idx];
    if (!ch) return;
    targetHour = ch.targetHour;
    if (hooks.setRain) hooks.setRain(!!ch.raining);
    updateStoryTopBar();

    if (idx === 0) {
      // 第 1 幕：清晨早八生死时速
      const sx = 36.75, sz = -359.83;
      const syaw = Math.atan2(72.23 - sx, -(-282.84 - sz));
      player.stopOrbit();
      player.cancelLerp();
      player.state.x = sx;
      player.state.z = sz;
      player.state.y = world.walkHeightAt(sx, sz);
      player.state.yaw = syaw;
      player.state.bodyYaw = syaw;
      player.state.pitch = -0.02;
      if (hooks.syncCamFromPlayer) hooks.syncCamFromPlayer();

      showSubtitle(ch.actLabel, ch.introText, () => {
        gameplay.startRushQuest(success => {
          if (mode !== 'STORY' || storyIdx !== 0) return;
          if (success) {
            storyCreditsEarned += ch.reward;
            showSubtitle(ch.actLabel, ch.successText, () => startStoryChapter(1));
          } else {
            storyLate = true;
            showSubtitle(ch.actLabel, ch.lateText, () => startStoryChapter(1));
          }
        });
      });
    } else if (idx === 1) {
      // 第 2 幕：光明顶早读
      showSubtitle(ch.actLabel, ch.introText, () => {
        ui.showToast('🏔️ 提示：可在左侧地标栏一键前往【★ 光明顶】并按 E 开始早读！', 3.2);
      });
    } else if (idx === 2) {
      // 第 3 幕：黄昏校园漫步
      showSubtitle(ch.actLabel, ch.introText, () => {
        ui.showToast('🌅 天色渐晚，前往【数科院田径场】或【吉星图书馆】按 E 打卡！', 3.2);
      });
    } else if (idx === 3) {
      // 第 4 幕：夜晚决战光明顶（终章）
      showSubtitle(ch.actLabel, ch.introText, () => {
        ui.showToast('🌙 夜幕降临，回到【★ 光明顶】按 E 触发终章烟花与校园报告！', 3.4);
      });
    }
  }

  function startStoryMode() {
    mode = 'STORY';
    storyIdx = 0;
    storyStartTime = performance.now();
    storyCreditsEarned = 0;
    storyLate = false;
    storyFinished = false;
    fireworkLoopTimer = 0;
    gameplay.resetTransientQuests();
    if (hooks.exitInteriorIfAny) hooks.exitInteriorIfAny();
    player.stopOrbit();
    setModeUI('STORY');
    audio.playMount(true);
    startStoryChapter(0);
  }

  function triggerStoryFinale() {
    if (storyFinished) return;
    storyFinished = true;
    const ch = STORY_CHAPTERS[3];
    storyCreditsEarned += ch.reward;
    gameplay.addCredits(ch.reward, '剧本终章 · 决战光明顶');
    // 全景环绕运镜 + 连续 3D 彩色烟花！
    player.startOrbit(world.gmd.x, world.gmd.y + 4.0, world.gmd.z, {
      radius: 26, height: 10.5, duration: 0, speed: 0.34
    });
    gameplay.launchFirework(world.gmd.x, world.gmd.z, 4);
    fireworkLoopTimer = 2.0;

    showSubtitle(ch.actLabel, ch.doneText, () => {
      showStoryReport();
    });
  }

  function showStoryReport() {
    const elapsedSec = Math.max(1, Math.round((performance.now() - storyStartTime) / 1000));
    const min = Math.floor(elapsedSec / 60);
    const sec = elapsedSec % 60;
    const funnyTitle = storyLate
      ? '🏃 早八卡点被记名但依然热爱生活奖'
      : (elapsedSec < 120 ? '⚡ 数科院闪电卷王 · 全勤满绩之星' : '🌅 青春记忆馆最浪漫的 24 小时漫游者');

    const elTime = document.getElementById('rep-time');
    const elCred = document.getElementById('rep-credits');
    const elTitle = document.getElementById('rep-title');
    const modal = document.getElementById('story-report');
    if (elTime) elTime.textContent = (min > 0 ? min + ' 分 ' : '') + sec + ' 秒';
    if (elCred) elCred.textContent = '+' + storyCreditsEarned + ' 学分（总学分 ' + gameplay.state.credits + '）';
    if (elTitle) elTitle.textContent = funnyTitle;
    if (modal) modal.classList.add('show');
    if (document.pointerLockElement) {
      try { document.exitPointerLock(); } catch (_) {}
    }
  }

  // 剧本模式专属 E 键互动钩子（返回 true 表示已由剧本处理）
  function handleStoryInteractE(x, z) {
    if (mode !== 'STORY' || subtitleVisible) return false;
    const gmdDist = Math.hypot(x - world.gmd.frontX, z - world.gmd.frontZ);
    if (storyIdx === 1 && gmdDist <= 14) {
      gameplay.startReadingQuest(() => {
        if (mode !== 'STORY' || storyIdx !== 1) return;
        const ch = STORY_CHAPTERS[1];
        storyCreditsEarned += ch.reward;
        showSubtitle(ch.actLabel, ch.doneText, () => startStoryChapter(2));
      });
      return true;
    }
    if (storyIdx === 2) {
      const p = gameplay.findNearPillar(x, z);
      if (p && (p.id === 'stadium' || p.id === 'library')) {
        const ch = STORY_CHAPTERS[2];
        storyCreditsEarned += ch.reward;
        gameplay.addCredits(ch.reward, '黄昏校园漫步打卡');
        audio.playCheckin(true);
        showSubtitle(ch.actLabel, ch.doneText, () => startStoryChapter(3));
        return true;
      }
    }
    if (storyIdx === 3 && gmdDist <= 14 && !storyFinished) {
      triggerStoryFinale();
      return true;
    }
    return false;
  }

  function getStoryPrompt(x, z) {
    if (mode !== 'STORY' || subtitleVisible) return '';
    const gmdDist = Math.hypot(x - world.gmd.frontX, z - world.gmd.frontZ);
    if (storyIdx === 1 && gmdDist <= 14) return '📖 按 [E] 开启光明顶早读（推进第 2 幕）';
    if (storyIdx === 2) {
      const p = gameplay.findNearPillar(x, z);
      if (p && (p.id === 'stadium' || p.id === 'library')) {
        return '🌅 按 [E] 完成黄昏校园打卡（推进第 3 幕）';
      }
    }
    if (storyIdx === 3 && gmdDist <= 14 && !storyFinished) {
      return '🎆 按 [E] 触发【决战光明顶】终章烟花与校园报告！';
    }
    return '';
  }

  function togglePauseMenu(force) {
    if (mode === 'MENU') return false;
    const pauseEl = document.getElementById('pause-menu');
    if (!pauseEl) return false;
    const open = force !== undefined ? !!force : !pauseEl.classList.contains('show');
    pauseEl.classList.toggle('show', open);
    if (open && document.pointerLockElement) {
      try { document.exitPointerLock(); } catch (_) {}
    }
    return open;
  }

  function isPauseOpen() {
    const pauseEl = document.getElementById('pause-menu');
    return !!(pauseEl && pauseEl.classList.contains('show'));
  }

  function update(dt) {
    // 光照平滑插值（剧本切幕时昼夜丝滑过渡）
    if (targetHour !== null && hooks.getHour && hooks.setHour) {
      const cur = hooks.getHour();
      let diff = targetHour - cur;
      if (diff > 12) diff -= 24;
      if (diff < -12) diff += 24;
      if (Math.abs(diff) < 0.02) {
        hooks.setHour(targetHour);
        targetHour = null;
      } else {
        hooks.setHour((cur + diff * Math.min(1, dt * 2.2) + 24) % 24);
      }
    }
    // 终章烟花持续燃放
    if (mode === 'STORY' && storyFinished) {
      fireworkLoopTimer -= dt;
      if (fireworkLoopTimer <= 0) {
        fireworkLoopTimer = 2.4;
        gameplay.launchFirework(world.gmd.x, world.gmd.z, 2);
      }
    }
  }

  function syncGenderButtons() {
    document.querySelectorAll('[data-gender]').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.gender === player.state.gender);
    });
  }

  function bindUI() {
    const btnFree = document.getElementById('btn-mode-free');
    const btnStory = document.getElementById('btn-mode-story');
    if (btnFree) btnFree.addEventListener('click', e => { e.stopPropagation(); audio.unlock(); startFreeMode(false); });
    if (btnStory) btnStory.addEventListener('click', e => { e.stopPropagation(); audio.unlock(); startStoryMode(); });

    document.querySelectorAll('[data-gender]').forEach(btn => {
      btn.addEventListener('click', e => {
        e.stopPropagation();
        player.setGender(btn.dataset.gender);
        syncGenderButtons();
        ui.showToast('👤 已切换角色形象：' + (btn.dataset.gender === 'female' ? '女生（学院马甲造型）' : '男生（学院卫衣造型）'), 1.8);
      });
    });
    syncGenderButtons();

    const subBox = document.getElementById('story-subtitle');
    if (subBox) subBox.addEventListener('click', e => { e.stopPropagation(); advanceSubtitle(); });

    const btnToMenu = document.getElementById('btn-return-menu');
    if (btnToMenu) btnToMenu.addEventListener('click', e => { e.stopPropagation(); enterMenu(); });

    const pResume = document.getElementById('pause-resume');
    const pMenu = document.getElementById('pause-to-menu');
    const pFree = document.getElementById('pause-to-free');
    const pStory = document.getElementById('pause-to-story');
    if (pResume) pResume.addEventListener('click', e => { e.stopPropagation(); togglePauseMenu(false); });
    if (pMenu) pMenu.addEventListener('click', e => { e.stopPropagation(); enterMenu(); });
    if (pFree) pFree.addEventListener('click', e => { e.stopPropagation(); startFreeMode(false); });
    if (pStory) pStory.addEventListener('click', e => { e.stopPropagation(); startStoryMode(); });

    const repFree = document.getElementById('rep-go-free');
    const repMenu = document.getElementById('rep-go-menu');
    if (repFree) repFree.addEventListener('click', e => { e.stopPropagation(); startFreeMode(true); });
    if (repMenu) repMenu.addEventListener('click', e => { e.stopPropagation(); enterMenu(); });
  }

  bindUI();

  return {
    get mode() { return mode; },
    get storyIdx() { return storyIdx; },
    get isSubtitleVisible() { return subtitleVisible; },
    STORY_CHAPTERS,
    enterMenu,
    startFreeMode,
    startStoryMode,
    advanceSubtitle,
    handleStoryInteractE,
    getStoryPrompt,
    togglePauseMenu,
    isPauseOpen,
    update
  };
};
