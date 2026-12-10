'use strict';
/* 3D 校园学生角色（男/女双造型 + 摆臂迈腿动画 + 学士帽/学霸光环/个人小电驴 + 第一/第三人称平滑切换 + 0.8s地标平滑传送 + 环绕运镜） */
window.XSH = window.XSH || {};

window.XSH.createPlayer = function (world) {
  const GENDER_KEY = 'xsh_player_gender_v1';
  let savedGender = 'female';
  try {
    const g = localStorage.getItem(GENDER_KEY);
    if (g === 'male' || g === 'female') savedGender = g;
  } catch (_) {}

  const state = {
    gender: savedGender,        // 'male' | 'female'
    x: world.spawn.x,
    y: world.walkHeightAt(world.spawn.x, world.spawn.z), // 脚底世界 Y
    z: world.spawn.z,
    yaw: world.spawn.yaw,       // 相机朝向 yaw
    bodyYaw: world.spawn.yaw,   // 角色身体朝向 yaw（平滑跟随移动方向）
    pitch: world.spawn.pitch,
    vy: 0,
    onGround: true,
    moving: false,
    speed: 0,
    walkPhase: 0,

    // 视角：默认第三人称（自由 360° 环绕多角度欣赏人物 + 滚轮缩放）；骑共享车/乘校车支持 3 档视角循环切换 (V键)
    viewMode: 'third',          // 'third' | 'cinematic' | 'first'
    viewBlend: 1.0,             // 0 = 第一人称, 1 = 第三人称
    thirdDist: 3.65,            // 第三人称当前距离（支持滚轮 1.7m ~ 7.8m 平滑缩放）
    targetThirdDist: 3.65,
    moveYaw: world.spawn.yaw,   // 角色实际移动朝向（移动时转身朝向运动方向，静止时保持原朝向供自由环绕观看正面/侧面！）
    rideYawOffset: 0,           // 骑共享车/乘摆渡车时鼠标自由环绕偏角（不影响车头转向，可绕到车头看正面骑行！）
    bikePitch: 0,               // 共享车翘头仰角（角色身体、双手随车头同步后仰抬升！）

    // 学分商店奖励状态（由 gameplay.js 同步）
    personalScooterUnlocked: false,
    personalScooterOn: false,
    capAndAuraUnlocked: false,

    // 坐下与学习姿态（图书馆/教室/机房/食堂按 E 落座，支持 360° 环绕欣赏学习动作！）
    sitting: false,
    sitMode: 'study',           // 'study' | 'type' | 'eat'
    sitAnchorX: 0, sitAnchorY: 0, sitAnchorZ: 0,

    // 0.8s 地标平滑传送插值
    lerpActive: false,
    lerpT: 0,
    lerpDur: 0.8,
    lerpFrom: null,
    lerpTo: null,
    lerpOnDone: null,

    // 全景环绕运镜（开局菜单 / 光明顶首次打卡 / 剧本终章烟花）
    orbitActive: false,
    orbitCx: 0, orbitCy: 0, orbitCz: 0,
    orbitRadius: 24, orbitHeight: 11,
    orbitAngle: 0, orbitSpeed: 0.35,
    orbitTimer: 0, orbitDur: 0,
    orbitOnDone: null
  };

  function setGender(g) {
    if (g !== 'male' && g !== 'female') return;
    state.gender = g;
    try { localStorage.setItem(GENDER_KEY, g); } catch (_) {}
  }

  function eyeHeight() {
    if (state.personalScooterOn) return 1.56;
    return state.gender === 'female' ? 1.58 : 1.68;
  }

  function toggleViewMode(inVehicle) {
    if (inVehicle) {
      // 骑共享车/乘摆渡车：三档视角循环（第三人称自由环绕 -> 侧面电影跟拍 -> 第一人称车把沉浸）
      if (state.viewMode === 'third') {
        state.viewMode = 'cinematic';
        state.rideYawOffset = 1.05; // 侧面电影跟拍角
      } else if (state.viewMode === 'cinematic') {
        state.viewMode = 'first';
        state.rideYawOffset = 0;
      } else {
        state.viewMode = 'third';
        state.rideYawOffset = 0;
      }
    } else {
      state.viewMode = state.viewMode === 'first' ? 'third' : 'first';
      if (state.viewMode === 'first') state.bodyYaw = state.yaw;
    }
    return state.viewMode;
  }

  function zoomThirdPerson(deltaY) {
    if (state.viewMode === 'first') return;
    state.targetThirdDist = Math.max(1.60, Math.min(10.5, state.targetThirdDist + deltaY * 0.0036));
  }

  function sitDown(x, y, z, faceYaw, sitMode) {
    state.sitting = true;
    state.sitMode = sitMode || 'study';
    state.sitAnchorX = x;
    state.sitAnchorY = y;
    state.sitAnchorZ = z;
    state.x = x;
    state.y = y;
    state.z = z;
    state.bodyYaw = faceYaw;
    state.moveYaw = faceYaw;
    state.moving = false;
    state.vy = 0;
    state.onGround = true;
    // 自动切第三人称方便欣赏坐下学习姿态
    if (state.viewMode === 'first') state.viewMode = 'third';
  }

  function standUp() {
    if (!state.sitting) return false;
    state.sitting = false;
    return true;
  }

  function wrapAngle(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  function startLerpTeleport(tx, tz, tyaw, duration, onDone) {
    const ty = world.walkHeightAt(tx, tz);
    state.lerpActive = true;
    state.lerpT = 0;
    state.lerpDur = duration || 0.8;
    state.lerpFrom = { x: state.x, y: state.y, z: state.z, yaw: state.yaw, pitch: state.pitch };
    const dYaw = tyaw !== undefined ? wrapAngle(tyaw - state.yaw) : 0;
    state.lerpTo = { x: tx, y: ty, z: tz, yaw: state.yaw + dYaw, pitch: -0.06 };
    state.lerpOnDone = onDone || null;
    state.vy = 0;
    state.onGround = true;
  }

  function cancelLerp() {
    state.lerpActive = false;
    state.lerpOnDone = null;
  }

  function startOrbit(cx, cy, cz, opts) {
    opts = opts || {};
    state.orbitActive = true;
    state.orbitCx = cx;
    state.orbitCy = cy;
    state.orbitCz = cz;
    state.orbitRadius = opts.radius || 26;
    state.orbitHeight = opts.height || 10;
    state.orbitAngle = opts.startAngle !== undefined ? opts.startAngle : Math.atan2(state.x - cx, state.z - cz);
    state.orbitSpeed = opts.speed || 0.28;
    state.orbitTimer = 0;
    state.orbitDur = opts.duration || 0; // 0 = 持续环绕直到手动 stopOrbit
    state.orbitOnDone = opts.onDone || null;
  }

  function stopOrbit() {
    state.orbitActive = false;
    state.orbitOnDone = null;
  }

  function update(dt, elapsed) {
    // 1. 视角与滚轮缩放平滑过渡
    const targetBlend = state.viewMode === 'first' ? 0.0 : 1.0;
    state.viewBlend += (targetBlend - state.viewBlend) * Math.min(1, dt * 8.5);
    if (Math.abs(state.viewBlend - targetBlend) < 0.004) state.viewBlend = targetBlend;
    state.thirdDist += (state.targetThirdDist - state.thirdDist) * Math.min(1, dt * 10.0);

    // 2. 0.8s 地标平滑传送插值（三次缓动）
    if (state.lerpActive) {
      state.lerpT += dt / Math.max(0.05, state.lerpDur);
      const t = Math.min(1, state.lerpT);
      const ease = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      state.x = state.lerpFrom.x + (state.lerpTo.x - state.lerpFrom.x) * ease;
      state.z = state.lerpFrom.z + (state.lerpTo.z - state.lerpFrom.z) * ease;
      const groundY = world.walkHeightAt(state.x, state.z);
      const linY = state.lerpFrom.y + (state.lerpTo.y - state.lerpFrom.y) * ease;
      state.y = Math.max(groundY, linY + Math.sin(t * Math.PI) * 1.4);
      state.yaw = state.lerpFrom.yaw + (state.lerpTo.yaw - state.lerpFrom.yaw) * ease;
      state.bodyYaw = state.yaw;
      state.pitch = state.lerpFrom.pitch + (state.lerpTo.pitch - state.lerpFrom.pitch) * ease;
      if (t >= 1) {
        state.x = state.lerpTo.x;
        state.z = state.lerpTo.z;
        state.y = world.walkHeightAt(state.x, state.z);
        state.yaw = state.lerpTo.yaw;
        state.bodyYaw = state.yaw;
        state.pitch = state.lerpTo.pitch;
        state.lerpActive = false;
        const cb = state.lerpOnDone;
        state.lerpOnDone = null;
        if (cb) cb();
      }
    }

    // 3. 全景环绕运镜更新
    if (state.orbitActive) {
      state.orbitAngle += state.orbitSpeed * dt;
      state.orbitTimer += dt;
      if (state.orbitDur > 0 && state.orbitTimer >= state.orbitDur) {
        state.orbitActive = false;
        const cb = state.orbitOnDone;
        state.orbitOnDone = null;
        if (cb) cb();
      }
    }

    // 4. 身体朝向：坐下时锁定朝向书桌；第一人称紧跟相机；第三人称静止时保持原朝向，移动时转向运动方向！
    if (state.sitting) {
      // 保持坐姿面向书桌，允许相机 360° 自由环绕看正面学习样子
    } else if (state.viewMode === 'first') {
      state.bodyYaw = state.yaw;
    } else if (state.moving) {
      const dyaw = wrapAngle(state.moveYaw - state.bodyYaw);
      state.bodyYaw += dyaw * Math.min(1, dt * 12.5);
    }
  }

  // 计算最终渲染相机眼位与注视点（支持第一人称、第三人称防穿墙弹簧臂、全景环绕运镜）
  function computeCamera(camObj, inInterior, mode, interiorBounds) {
    if (state.orbitActive && !inInterior) {
      const ex = state.orbitCx + Math.sin(state.orbitAngle) * state.orbitRadius;
      const ez = state.orbitCz + Math.cos(state.orbitAngle) * state.orbitRadius;
      const gy = world.walkHeightAt(ex, ez);
      const ey = Math.max(gy + 3.2, state.orbitCy + state.orbitHeight);
      const tx = state.orbitCx, ty = state.orbitCy + 2.5, tz = state.orbitCz;
      const dx = tx - ex, dy = ty - ey, dz = tz - ez;
      return {
        eye: [ex, ey, ez],
        target: [tx, ty, tz],
        yaw: Math.atan2(dx, -dz),
        pitch: Math.atan2(dy, Math.hypot(dx, dz)),
        roll: 0,
        showAvatar: true
      };
    }

    // 无人机保持航拍视角；共享电单车与摆渡车均支持第一人称 / 第三人称自由环绕 / 电影侧面跟拍！
    const forceFirst = (mode === 'drone');
    const blend = forceFirst ? 0 : state.viewBlend;
    const isVehicle = (mode === 'bike' || mode === 'bus');
    const camYawEff = isVehicle ? (camObj.yaw + state.rideYawOffset) : camObj.yaw;
    const eyFirst = camObj.y;
    const cp = Math.cos(camObj.pitch), sp = Math.sin(camObj.pitch);
    const lookFwd = [Math.sin(camYawEff) * cp, sp, -Math.cos(camYawEff) * cp];

    if (blend < 0.02) {
      return {
        eye: [camObj.x, eyFirst, camObj.z],
        target: [camObj.x + lookFwd[0], eyFirst + lookFwd[1], camObj.z + lookFwd[2]],
        yaw: camYawEff,
        pitch: camObj.pitch,
        roll: camObj.roll || 0,
        showAvatar: false
      };
    }

    // 第三人称自由 360° 环绕弹簧臂（支持鼠标任意旋转看正面/侧面/背面 + 滚轮拉近特写/拉远全景 + 防穿墙防钻地）
    const pivotY = state.y + (state.sitting ? 0.94 : (mode === 'bus' ? 1.45 : (state.gender === 'female' ? 1.24 : 1.32))) + (state.personalScooterOn || mode === 'bike' ? 0.16 : 0);
    const cinMult = (isVehicle && state.viewMode === 'cinematic') ? 0.88 : 1.0;
    const baseDist = inInterior
      ? Math.min(state.thirdDist, 2.55)
      : (mode === 'bus' ? Math.max(state.thirdDist * 1.45, 5.8) : (state.personalScooterOn || mode === 'bike' ? Math.max(state.thirdDist, 3.6) * cinMult : state.thirdDist));
    const desiredDist = baseDist * blend;
    const armPitch = Math.max(-0.68, Math.min(1.08, camObj.pitch));
    const backX = -Math.sin(camYawEff) * Math.cos(armPitch);
    const backZ = Math.cos(camYawEff) * Math.cos(armPitch);
    const backY = -Math.sin(armPitch) * 0.92 + (mode === 'bus' ? 0.24 : 0.16);

    // 防穿墙步进收缩（室外防穿建筑，室内严防穿出房间四壁！）
    let safeDist = desiredDist;
    if (!inInterior) {
      const steps = 7;
      for (let i = 1; i <= steps; i++) {
        const d = (desiredDist * i) / steps;
        const sx = state.x + backX * d;
        const sz = state.z + backZ * d;
        if (world.inAnyBuilding(sx, sz, 0.38, true)) {
          safeDist = Math.max(0.55, ((i - 1) / steps) * desiredDist);
          break;
        }
      }
    } else if (interiorBounds) {
      const pad = 0.28;
      const minX = interiorBounds.x0 + pad, maxX = interiorBounds.x1 - pad;
      const minZ = interiorBounds.z0 + pad, maxZ = interiorBounds.z1 - pad;
      if (backX > 1e-4) safeDist = Math.min(safeDist, Math.max(0.15, (maxX - state.x) / backX));
      else if (backX < -1e-4) safeDist = Math.min(safeDist, Math.max(0.15, (minX - state.x) / backX));
      if (backZ > 1e-4) safeDist = Math.min(safeDist, Math.max(0.15, (maxZ - state.z) / backZ));
      else if (backZ < -1e-4) safeDist = Math.min(safeDist, Math.max(0.15, (minZ - state.z) / backZ));
      safeDist = Math.max(0.15, safeDist);
    }

    let ex = state.x + backX * safeDist;
    let ez = state.z + backZ * safeDist;
    let ey = pivotY + backY * safeDist;
    if (!inInterior) {
      const gAtCam = world.walkHeightAt(ex, ez);
      if (ey < gAtCam + 0.35) ey = gAtCam + 0.35;
    } else {
      if (interiorBounds) {
        ex = Math.max(interiorBounds.x0 + 0.24, Math.min(interiorBounds.x1 - 0.24, ex));
        ez = Math.max(interiorBounds.z0 + 0.24, Math.min(interiorBounds.z1 - 0.24, ez));
      }
      if (ey < state.y + 0.38) ey = state.y + 0.38;
      if (ey > state.y + 2.85) ey = state.y + 2.85;
    }

    // 相机始终稳稳聚焦在人物胸肩中心，环绕时人物居中不跑偏，拉近时可清晰端详五官与穿搭！
    const tx = state.x;
    const ty = pivotY + 0.06;
    const tz = state.z;

    return {
      eye: [ex, ey, ez],
      target: [tx, ty, tz],
      yaw: camYawEff,
      pitch: camObj.pitch,
      roll: (camObj.roll || 0) * 0.4,
      showAvatar: blend > 0.18
    };
  }

  // 构建 3D 学生角色顶点（含男女外观、摆臂迈腿/跳跃/骑行动画、个人小电驴、学士帽）
  function appendAvatarMesh(arr, time, isRidingBike) {
    const yaw = state.bodyYaw;
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    const isFemale = state.gender === 'female';
    const riding = state.personalScooterOn || isRidingBike;
    const sitting = state.sitting && !riding;
    const scale = isFemale ? 0.94 : 1.0;

    // 如果开启 5 学分个人校园小电驴，在角色脚下渲染专属薄荷金小电驴！
    if (state.personalScooterOn && !isRidingBike) {
      world.appendBikeMesh(arr, state.x, state.y + 0.02, state.z, yaw, 0, [0.22, 0.88, 0.82], [0.98, 0.82, 0.30]);
    }

    // 辅助：局部盒体（lx=右, ly=脚底向上, lz=朝前为负/朝后为正; swingPitch 绕局部 X 轴摆动；骑车翘头时随车身绕后轮轴同步抬升！）
    const baseY = state.y + (riding ? 0.16 : (sitting ? -0.22 : 0.0));
    const rideZ = riding ? 0.30 : 0.0;
    const idleBreath = (!riding && !sitting && !state.moving) ? Math.sin(time * 2.4) * 0.012 : 0;
    const walkBob = (!riding && !sitting && state.onGround && state.moving) ? Math.abs(Math.sin(state.walkPhase)) * 0.045 : 0;
    const whPitch = (riding && state.bikePitch > 0.005) ? state.bikePitch : 0;
    const cwp = Math.cos(whPitch), swp = Math.sin(whPitch);

    function addLimb(px, py, pz, ox, oy, oz, sx, syH, sz, pitchAng, col, param, noBreath) {
      const cp = Math.cos(pitchAng), sp = Math.sin(pitchAng);
      // 偏移中心相对于关节枢轴 (px, py, pz) 旋转
      const ry = oy * cp - oz * sp;
      const rz = oy * sp + oz * cp;
      const lx = (px + ox) * scale;
      let ly = (py + ry) * scale + walkBob + (noBreath ? 0 : idleBreath);
      let lz = (pz + rz) * scale;
      // 共享车翘头同步旋转（严格对齐 appendBikeMesh 后轮枢轴：世界相对 y=0.28, lz=+0.55！）
      if (whPitch > 0.005) {
        const wyRel = (baseY - state.y) + ly - 0.28;
        const wzBike = -lz + 0.55;
        const nWy = wyRel * cwp + wzBike * swp + 0.28;
        const nWzBike = -wyRel * swp + wzBike * cwp - 0.55;
        ly = nWy - (baseY - state.y);
        lz = -nWzBike;
      }
      // 旋转到世界坐标（注意 addBox 的 lz 正方向是 (-sy, ca)，前向是 (sy, -ca)，即 -lz）
      const wx = state.x + lx * cy - lz * sy;
      const wz = state.z + lx * sy + lz * cy;
      world.addBox(arr, wx, baseY + ly - (syH * scale) * 0.5, wz, sx * scale, syH * scale, sz * scale, yaw, col, param || [0, 0]);
    }

    const sw = riding ? 0 : (state.moving ? Math.sin(state.walkPhase) * (state.speed > 7 ? 0.68 : 0.45) : 0);
    const airLeg = !state.onGround && !riding ? 0.32 : 0;
    const airArm = !state.onGround && !riding ? -0.45 : 0;

    // 配色方案
    const skin = [0.96, 0.82, 0.72];
    const hair = [0.11, 0.10, 0.12];
    const eyeCol = [0.10, 0.10, 0.14];
    const shoeCol = [0.95, 0.96, 0.98];

    // 服装：女生按实拍图#2（卡其学院风V领毛衣马甲 + 白衬衫 + 深蓝百褶裙 + 晃动高马尾）；男生（清爽天蓝白拼接学院卫衣 + 深灰休闲裤）
    const topMain   = isFemale ? [0.76, 0.64, 0.44] : [0.22, 0.50, 0.84];
    const topSleeve = isFemale ? [0.96, 0.96, 0.95] : [0.94, 0.96, 0.98];
    const trimCol   = isFemale ? [0.16, 0.14, 0.13] : [0.14, 0.24, 0.40];
    const legCol    = isFemale ? skin : [0.18, 0.21, 0.27];
    const skirtCol  = [0.15, 0.20, 0.32];
    const bagCol    = isFemale ? [0.93, 0.87, 0.76] : [0.24, 0.28, 0.34];

    // 1. 双腿 & 运动鞋（骑车坐姿：臀部稳坐黑座垫、双脚踏在脚踏板上；室内坐姿：大腿水平前伸、小腿自然垂落！）
    if (riding) {
      addLimb(-0.115, 0.72, rideZ - 0.16, 0, 0, 0, 0.13, 0.14, 0.36, 0, legCol);
      addLimb( 0.115, 0.72, rideZ - 0.16, 0, 0, 0, 0.13, 0.14, 0.36, 0, legCol);
      addLimb(-0.120, 0.48, rideZ - 0.32, 0, 0, 0, 0.125, 0.40, 0.13, 0, legCol);
      addLimb( 0.120, 0.48, rideZ - 0.32, 0, 0, 0, 0.125, 0.40, 0.13, 0, legCol);
      if (isFemale) {
        addLimb(-0.120, 0.34, rideZ - 0.32, 0, 0, 0, 0.128, 0.14, 0.135, 0, [0.96, 0.97, 0.98]);
        addLimb( 0.120, 0.34, rideZ - 0.32, 0, 0, 0, 0.128, 0.14, 0.135, 0, [0.96, 0.97, 0.98]);
      }
      addLimb(-0.120, 0.25, rideZ - 0.36, 0, 0, 0, 0.14, 0.10, 0.23, 0, shoeCol);
      addLimb( 0.120, 0.25, rideZ - 0.36, 0, 0, 0, 0.14, 0.10, 0.23, 0, shoeCol);
    } else if (sitting) {
      // 大腿前伸（水平）+ 小腿垂直落地 + 运动鞋
      addLimb(-0.105, 0.72, -0.18, 0, 0, 0, 0.13, 0.14, 0.36, 0, legCol);
      addLimb( 0.105, 0.72, -0.18, 0, 0, 0, 0.13, 0.14, 0.36, 0, legCol);
      addLimb(-0.105, 0.50, -0.34, 0, 0, 0, 0.125, 0.38, 0.13, 0, legCol);
      addLimb( 0.105, 0.50, -0.34, 0, 0, 0, 0.125, 0.38, 0.13, 0, legCol);
      if (isFemale) {
        addLimb(-0.105, 0.36, -0.34, 0, 0, 0, 0.128, 0.14, 0.135, 0, [0.96, 0.97, 0.98]);
        addLimb( 0.105, 0.36, -0.34, 0, 0, 0, 0.128, 0.14, 0.135, 0, [0.96, 0.97, 0.98]);
      }
      addLimb(-0.105, 0.28, -0.39, 0, 0, 0, 0.14, 0.10, 0.22, 0, shoeCol);
      addLimb( 0.105, 0.28, -0.39, 0, 0, 0, 0.14, 0.10, 0.22, 0, shoeCol);
    } else {
      const legSwingL = sw + airLeg;
      const legSwingR = -sw - airLeg * 0.5;
      addLimb(-0.105, 0.72, 0, 0, -0.32, 0, 0.13, 0.60, 0.14, legSwingL, legCol, null, true);
      addLimb( 0.105, 0.72, 0, 0, -0.32, 0, 0.13, 0.60, 0.14, legSwingR, legCol, null, true);
      if (isFemale) {
        addLimb(-0.105, 0.72, 0, 0, -0.56, 0, 0.125, 0.16, 0.135, legSwingL, [0.96, 0.97, 0.98], null, true);
        addLimb( 0.105, 0.72, 0, 0, -0.56, 0, 0.125, 0.16, 0.135, legSwingR, [0.96, 0.97, 0.98], null, true);
      }
      addLimb(-0.105, 0.72, 0, 0, -0.665, -0.04, 0.14, 0.11, 0.23, legSwingL, shoeCol, null, true);
      addLimb( 0.105, 0.72, 0, 0, -0.665, -0.04, 0.14, 0.11, 0.23, legSwingR, shoeCol, null, true);
    }

    // 2. 躯干（衣服 + 精细领口/学院领结 + 背包肩带 + 女生百褶裙学院白金边；骑车/学习时微微前倾！）
    const leanZ = rideZ + (sitting ? -0.06 : (riding ? -0.05 : 0));
    addLimb(0, 1.00, leanZ, 0, 0, 0, isFemale ? 0.34 : 0.39, 0.54, 0.21, 0, topMain);
    addLimb(0, 1.24, -0.07 + leanZ, 0, 0, 0, 0.21, 0.08, 0.11, 0, [0.97, 0.97, 0.96]);
    addLimb(0, 1.18, -0.105 + leanZ, 0, 0, 0, 0.14, 0.14, 0.03, 0, trimCol);
    // 学院风领结/卫衣抽绳细节
    if (isFemale) {
      addLimb(0, 1.19, -0.118 + leanZ, 0, 0, 0, 0.11, 0.055, 0.025, 0, [0.76, 0.18, 0.24]);
      addLimb(-0.025, 1.13, -0.116 + leanZ, 0, 0, 0, 0.035, 0.09, 0.02, 0, [0.76, 0.18, 0.24]);
      addLimb( 0.025, 1.13, -0.116 + leanZ, 0, 0, 0, 0.035, 0.09, 0.02, 0, [0.76, 0.18, 0.24]);
    } else {
      addLimb(-0.045, 1.13, -0.112 + leanZ, 0, 0, 0, 0.018, 0.14, 0.018, 0, [0.95, 0.96, 0.98]);
      addLimb( 0.045, 1.13, -0.112 + leanZ, 0, 0, 0, 0.018, 0.14, 0.018, 0, [0.95, 0.96, 0.98]);
    }
    // 背包前肩带（自然绕过双肩，消除悬空背包感！）
    const strapX = isFemale ? 0.125 : 0.145;
    addLimb(-strapX, 1.07, -0.095 + leanZ, 0, 0, 0, 0.045, 0.36, 0.035, 0, bagCol);
    addLimb( strapX, 1.07, -0.095 + leanZ, 0, 0, 0, 0.045, 0.36, 0.035, 0, bagCol);
    if (isFemale) {
      addLimb(0, 0.69, rideZ, 0, 0, 0, 0.40, 0.24, 0.27, 0, skirtCol);
      addLimb(0, 0.58, rideZ - 0.03, 0, 0, 0, 0.44, 0.10, 0.30, 0, skirtCol);
      // 百褶裙底边经典米白学院双线滚边
      addLimb(0, 0.545, rideZ - 0.03, 0, 0, 0, 0.45, 0.022, 0.308, 0, [0.94, 0.92, 0.86]);
    }

    // 3. 校园双肩包（含顶提手 + 暖金小挂件）
    addLimb(0, 1.02, 0.16 + leanZ, 0, 0, 0, 0.28, 0.38, 0.13, 0, bagCol);
    addLimb(0, 0.94, 0.22 + leanZ, 0, 0, 0, 0.22, 0.16, 0.05, 0, isFemale ? [0.82, 0.70, 0.54] : [0.34, 0.42, 0.54]);
    addLimb(0, 1.22, 0.15 + leanZ, 0, 0, 0, 0.10, 0.04, 0.04, 0, trimCol);
    addLimb(0.11, 0.88, 0.24 + leanZ, 0, 0, 0, 0.045, 0.055, 0.045, 0, [0.98, 0.80, 0.26]);

    // 4. 双臂（骑车：双臂向前伸直稳握车把；坐下学习：双臂前伸扶书/写字/打字！）
    const armX = isFemale ? 0.235 : 0.265;
    if (riding) {
      // 目标手部位置：精准落在共享电单车左右车把上（world lx=±0.27, y=1.08, lz=-0.42）
      const gripX = 0.27 / scale;
      const gripY = (1.08 - 0.16) / scale;
      const gripZ = -0.42 / scale;
      const shZ = leanZ - 0.02;
      const shY = 1.17;
      // 大臂（肩部 -> 肘部，斜向前下，与肩/小臂无缝衔接）
      addLimb(-(armX + gripX) * 0.48, (shY + gripY) * 0.51 + 0.015, (shZ + gripZ) * 0.32 + shZ * 0.36, 0, 0, 0, 0.11, 0.14, 0.36, 0, topSleeve);
      addLimb( (armX + gripX) * 0.48, (shY + gripY) * 0.51 + 0.015, (shZ + gripZ) * 0.32 + shZ * 0.36, 0, 0, 0, 0.11, 0.14, 0.36, 0, topSleeve);
      // 小臂（肘部 -> 手腕，顺接车把）
      addLimb(-gripX * 0.96, gripY + 0.04, (shZ + gripZ) * 0.48 + gripZ * 0.25, 0, 0, 0, 0.10, 0.12, 0.38, 0, topSleeve);
      addLimb( gripX * 0.96, gripY + 0.04, (shZ + gripZ) * 0.48 + gripZ * 0.25, 0, 0, 0, 0.10, 0.12, 0.38, 0, topSleeve);
      // 双手稳稳握住黑色车把左右握把！
      addLimb(-gripX, gripY + 0.01, gripZ, 0, 0, 0, 0.095, 0.095, 0.11, 0, skin);
      addLimb( gripX, gripY + 0.01, gripZ, 0, 0, 0, 0.095, 0.095, 0.11, 0, skin);
    } else if (sitting) {
      const writeOsc = Math.sin(time * 5.2) * 0.05;
      const typeOsc = state.sitMode === 'type' ? Math.sin(time * 9.0) * 0.025 : 0;
      // 上臂（肩部向下前伸）+ 前臂（水平前伸到桌面）
      addLimb(-armX, 1.08, -0.09, 0, 0, 0, 0.11, 0.26, 0.12, 0, topSleeve);
      addLimb( armX, 1.08, -0.09, 0, 0, 0, 0.11, 0.26, 0.12, 0, topSleeve);
      addLimb(-armX + 0.02, 0.98 + typeOsc, -0.22, 0, 0, 0, 0.10, 0.10, 0.24, 0, topSleeve);
      addLimb( armX - 0.02, 0.98 - typeOsc, -0.22, 0, 0, 0, 0.10, 0.10, 0.24, 0, topSleeve);
      addLimb(-armX + 0.04, 0.98 + typeOsc, -0.35, 0, 0, 0, 0.09, 0.09, 0.10, 0, skin);
      addLimb( armX - 0.04 + writeOsc, 0.98 - typeOsc, -0.35 + writeOsc * 0.4, 0, 0, 0, 0.09, 0.09, 0.10, 0, skin);
      // 学习姿态：手下翻开的书本 + 黑色签字笔！
      if (state.sitMode === 'study') {
        addLimb(0, 0.95, -0.44, 0, 0, 0, 0.34, 0.03, 0.24, 0, [0.96, 0.97, 0.95]);
        addLimb(0, 0.965, -0.44, 0, 0, 0, 0.02, 0.02, 0.23, 0, [0.65, 0.68, 0.72]);
        addLimb(armX - 0.08 + writeOsc, 1.00, -0.39 + writeOsc * 0.4, 0, 0, 0, 0.022, 0.14, 0.022, 0.55, [0.14, 0.16, 0.22]);
      }
    } else {
      const armSwingL = -sw * 0.9 + airArm;
      const armSwingR =  sw * 0.9 + airArm;
      addLimb(-armX, 1.22, 0, 0, -0.22, 0, 0.11, 0.42, 0.11, armSwingL, topSleeve);
      addLimb( armX, 1.22, 0, 0, -0.22, 0, 0.11, 0.42, 0.11, armSwingR, topSleeve);
      addLimb(-armX, 1.22, 0, 0, -0.45, 0, 0.095, 0.11, 0.095, armSwingL, skin);
      addLimb( armX, 1.22, 0, 0, -0.45, 0, 0.095, 0.11, 0.095, armSwingR, skin);
    }

    // 5. 脖子 + 头部 + 精细分层发型（刘海/三段渐细晃动高马尾）+ 灵动双眸与淡粉腮红！
    const headZ = rideZ + (sitting ? -0.10 : (riding ? -0.07 : 0));
    const headYOff = sitting ? (-0.03 + Math.sin(time * 2.2) * 0.012) : 0;
    addLimb(0, 1.31 + headYOff, headZ * 0.6 + rideZ * 0.4, 0, 0, 0, 0.10, 0.09, 0.10, 0, skin);
    addLimb(0, 1.48 + headYOff, headZ, 0, 0, 0, 0.27, 0.28, 0.26, 0, skin);
    addLimb(0, 1.61 + headYOff, 0.01 + headZ, 0, 0, 0, 0.295, 0.11, 0.295, 0, hair);
    addLimb(0, 1.48 + headYOff, 0.12 + headZ, 0, 0, 0, 0.295, 0.26, 0.085, 0, hair);
    // 前额分层空气刘海（更立体可爱！）
    addLimb(0, 1.575 + headYOff, -0.125 + headZ, 0, 0, 0, 0.27, 0.065, 0.04, 0, hair);
    addLimb(-0.08, 1.54 + headYOff, -0.13 + headZ, 0, 0, 0, 0.08, 0.055, 0.035, 0, hair);
    addLimb( 0.08, 1.54 + headYOff, -0.13 + headZ, 0, 0, 0, 0.08, 0.055, 0.035, 0, hair);
    if (isFemale) {
      addLimb(-0.14, 1.45 + headYOff, -0.02 + headZ, 0, 0, 0, 0.052, 0.30, 0.16, 0, hair);
      addLimb( 0.14, 1.45 + headYOff, -0.02 + headZ, 0, 0, 0, 0.052, 0.30, 0.16, 0, hair);
      const ponySway = Math.sin(time * 3.8 + state.walkPhase) * 0.14 + (state.moving || riding ? 0.26 : 0.08);
      // 樱花粉发圈 + 三段渐细飘逸高马尾！
      addLimb(0, 1.52 + headYOff, 0.16 + headZ, 0, 0, 0, 0.095, 0.055, 0.055, 0, [0.96, 0.44, 0.58]);
      addLimb(0, 1.50 + headYOff, 0.175 + headZ, 0, -0.08, 0.05, 0.11, 0.15, 0.10, ponySway * 0.75, hair);
      addLimb(0, 1.50 + headYOff, 0.175 + headZ, 0, -0.20, 0.09, 0.09, 0.15, 0.085, ponySway * 1.15, hair);
      addLimb(0, 1.50 + headYOff, 0.175 + headZ, 0, -0.31, 0.13, 0.065, 0.12, 0.065, ponySway * 1.45, hair);
    } else {
      addLimb(-0.14, 1.52 + headYOff, 0.01 + headZ, 0, 0, 0, 0.045, 0.15, 0.20, 0, hair);
      addLimb( 0.14, 1.52 + headYOff, 0.01 + headZ, 0, 0, 0, 0.045, 0.15, 0.20, 0, hair);
    }
    // 双眼 + 眼眸高光点 + 柔粉腮红
    addLimb(-0.065, 1.485 + headYOff, -0.134 + headZ, 0, 0, 0, 0.040, 0.042, 0.02, 0, eyeCol);
    addLimb( 0.065, 1.485 + headYOff, -0.134 + headZ, 0, 0, 0, 0.040, 0.042, 0.02, 0, eyeCol);
    addLimb(-0.055, 1.495 + headYOff, -0.140 + headZ, 0, 0, 0, 0.014, 0.014, 0.012, 0, [0.98, 0.99, 1.0]);
    addLimb( 0.075, 1.495 + headYOff, -0.140 + headZ, 0, 0, 0, 0.014, 0.014, 0.012, 0, [0.98, 0.99, 1.0]);
    addLimb(-0.092, 1.445 + headYOff, -0.132 + headZ, 0, 0, 0, 0.042, 0.022, 0.014, 0, [0.98, 0.68, 0.70]);
    addLimb( 0.092, 1.445 + headYOff, -0.132 + headZ, 0, 0, 0, 0.042, 0.022, 0.014, 0, [0.98, 0.68, 0.70]);

    // 6. 10 学分奖励：3D 学士帽（黑帽筒 + 方形帽顶 + 垂坠金色流苏）
    if (state.capAndAuraUnlocked) {
      const capBlack = [0.10, 0.11, 0.14];
      const tasselGold = [1.0, 0.84, 0.24];
      addLimb(0, 1.67 + headYOff, headZ, 0, 0, 0, 0.24, 0.08, 0.24, 0, capBlack);
      addLimb(0, 1.72 + headYOff, headZ, 0, 0, 0, 0.42, 0.035, 0.42, 0, capBlack);
      // 帽顶金扣与微摆流苏
      addLimb(0, 1.745 + headYOff, headZ, 0, 0, 0, 0.05, 0.03, 0.05, 0, tasselGold, [14, 0.8]);
      const tasSway = Math.sin(time * 4.5) * 0.04;
      addLimb(0.20 + tasSway, 1.63 + headYOff, -0.06 + headZ, 0, 0, 0, 0.035, 0.20, 0.035, 0, tasselGold, [14, 0.9]);
    }
  }

  // 10 学分奖励：脚底发光旋转学霸光环（Pass 5 加法混合）
  function appendAuraDecals(arr, time) {
    if (!state.capAndAuraUnlocked) return;
    const gy = state.y + 0.06;
    const N = 24;
    const rOuter = 1.18 + Math.sin(time * 3.2) * 0.08;
    const rInner = 0.78;
    const rot = time * 1.4;
    const colA = [1.0, 0.86, 0.28, 0.65];
    const colB = [0.42, 0.90, 1.0, 0.55];
    const colFade = [1.0, 0.78, 0.20, 0.0];
    for (let i = 0; i < N; i++) {
      const a0 = rot + (i / N) * Math.PI * 2;
      const a1 = rot + ((i + 1) / N) * Math.PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0);
      const c1 = Math.cos(a1), s1 = Math.sin(a1);
      const cRing = (i % 3 === 0) ? colB : colA;
      // 外圈旋转星环带
      world.addDecalQuad(arr,
        [state.x + c0 * rInner, gy, state.z + s0 * rInner],
        [state.x + c1 * rInner, gy, state.z + s1 * rInner],
        [state.x + c1 * rOuter, gy, state.z + s1 * rOuter],
        [state.x + c0 * rOuter, gy, state.z + s0 * rOuter],
        colFade, colFade, cRing, cRing
      );
      // 柔和地面光晕
      arr.push(state.x, gy, state.z, 1.0, 0.84, 0.30, 0.22);
      arr.push(state.x + c0 * rOuter, gy, state.z + s0 * rOuter, 1.0, 0.84, 0.30, 0.0);
      arr.push(state.x + c1 * rOuter, gy, state.z + s1 * rOuter, 1.0, 0.84, 0.30, 0.0);
    }
  }

  return {
    state,
    setGender,
    eyeHeight,
    toggleViewMode,
    zoomThirdPerson,
    sitDown,
    standUp,
    startLerpTeleport,
    cancelLerp,
    startOrbit,
    stopOrbit,
    update,
    computeCamera,
    appendAvatarMesh,
    appendAuraDecals
  };
};
