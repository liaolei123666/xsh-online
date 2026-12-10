'use strict';
/* 全校学生宿舍楼标准多层室内空间（一岭 1F~9F / 二三四岭 1F~6F，每层完整 28 间 416 同款四人间！）
   - 完全独立于 416 隐藏彩蛋（js/easter_dorm416.js 零改动、零耦合、互不影响！）
   - 室外直接绑定全校所有真实蓝棚宿舍大门（含三岭 1/2/3/4 栋侧开连接桥大门）
   - 每层 72m 真实长走廊，左右对称分布 28 间 416 同款四人间（x01 ~ x28，共 28 扇动态铰链木门，必须按 [E] 开门才能进屋！）
   - 走廊南端设双跑折返楼梯间，支持真实步行上下楼（走到二跑顶端自动衔接上一层 / 走到底端衔接下一层）及楼梯口按 [E] 快捷换层
   - 全部 28 间寝室的书桌椅均可按 [E] 坐下自习，1F 出口按 [E] 返回室外校园 */
window.XSH = window.XSH || {};

window.XSH.createDormRooms = function (gl, scene, terrain, signage, world) {
  const STRIDE = world.STRIDE;

  /* ---------------- 通用 3D 几何构建器 ---------------- */
  function pushTri(buf, a, b, c, n, col, style, paramY) {
    const st = style || 0, py = paramY || 0;
    const w0 = [a[0] + a[2], a[1]], w1 = [b[0] + b[2], b[1]], w2 = [c[0] + c[2], c[1]];
    buf.push(
      a[0], a[1], a[2], n[0], n[1], n[2], col[0], col[1], col[2], 0, 0, w0[0], w0[1], st, py,
      b[0], b[1], b[2], n[0], n[1], n[2], col[0], col[1], col[2], 0, 0, w1[0], w1[1], st, py,
      c[0], c[1], c[2], n[0], n[1], n[2], col[0], col[1], col[2], 0, 0, w2[0], w2[1], st, py
    );
  }
  function pushQuad(buf, p0, p1, p2, p3, n, col, style, paramY) {
    pushTri(buf, p0, p1, p2, n, col, style, paramY);
    pushTri(buf, p0, p2, p3, n, col, style, paramY);
  }
  function addAABB(buf, x0, y0, z0, x1, y1, z1, col, style, paramY) {
    const st = style || 0, py = paramY || 0;
    const ax0 = Math.min(x0, x1), ax1 = Math.max(x0, x1);
    const ay0 = Math.min(y0, y1), ay1 = Math.max(y0, y1);
    const az0 = Math.min(z0, z1), az1 = Math.max(z0, z1);
    pushQuad(buf, [ax0, ay1, az1], [ax1, ay1, az1], [ax1, ay1, az0], [ax0, ay1, az0], [0, 1, 0], col, st, py);
    pushQuad(buf, [ax0, ay0, az0], [ax1, ay0, az0], [ax1, ay0, az1], [ax0, ay0, az1], [0, -1, 0], col, st, py);
    pushQuad(buf, [ax0, ay0, az1], [ax1, ay0, az1], [ax1, ay1, az1], [ax0, ay1, az1], [0, 0, 1], col, st, py);
    pushQuad(buf, [ax1, ay0, az0], [ax0, ay0, az0], [ax0, ay1, az0], [ax1, ay1, az0], [0, 0, -1], col, st, py);
    pushQuad(buf, [ax1, ay0, az1], [ax1, ay0, az0], [ax1, ay1, az0], [ax1, ay1, az1], [1, 0, 0], col, st, py);
    pushQuad(buf, [ax0, ay0, az0], [ax0, ay0, az1], [ax0, ay1, az1], [ax0, ay1, az0], [-1, 0, 0], col, st, py);
  }
  function addOrientedBox(buf, cx, y0, cz, w, h, d, tx, tz, nx, nz, col, style, paramY) {
    const hw = w * 0.5, hd = d * 0.5, y1 = y0 + h;
    const pt = (u, y, v) => [cx + tx * u + nx * v, y, cz + tz * u + nz * v];
    const p000 = pt(-hw, y0, -hd), p100 = pt(hw, y0, -hd), p101 = pt(hw, y0, hd), p001 = pt(-hw, y0, hd);
    const p010 = pt(-hw, y1, -hd), p110 = pt(hw, y1, -hd), p111 = pt(hw, y1, hd), p011 = pt(-hw, y1, hd);
    pushQuad(buf, p001, p101, p111, p011, [nx, 0, nz], col, style, paramY);
    pushQuad(buf, p100, p000, p010, p110, [-nx, 0, -nz], col, style, paramY);
    pushQuad(buf, p101, p100, p110, p111, [tx, 0, tz], col, style, paramY);
    pushQuad(buf, p000, p001, p011, p010, [-tx, 0, -tz], col, style, paramY);
    pushQuad(buf, p011, p111, p110, p010, [0, 1, 0], col, style, paramY);
    pushQuad(buf, p000, p100, p101, p001, [0, -1, 0], col, style, paramY);
  }
  function addHingedDoor(buf, hx, y0, hz, width, height, thick, angle, colWood, colHandle) {
    const ca = Math.cos(angle), sa = Math.sin(angle);
    const ux = ca, uz = sa, nx = -sa, nz = ca;
    const cx = hx + ux * (width * 0.5), cz = hz + uz * (width * 0.5);
    addOrientedBox(buf, cx, y0, cz, width, height, thick, ux, uz, nx, nz, colWood, 0, 0);
    const handleU = width - 0.14;
    const hcx = hx + ux * handleU, hcz = hz + uz * handleU;
    addOrientedBox(buf, hcx + nx * (thick * 0.5 + 0.03), y0 + 1.02, hcz + nz * (thick * 0.5 + 0.03), 0.13, 0.035, 0.04, ux, uz, nx, nz, colHandle, 0, 0);
    addOrientedBox(buf, hcx - nx * (thick * 0.5 + 0.03), y0 + 1.02, hcz - nz * (thick * 0.5 + 0.03), 0.13, 0.035, 0.04, ux, uz, nx, nz, colHandle, 0, 0);
  }

  /* ================================================================
     1. 直接读取 world.dormDoorPortals 中全校每栋宿舍楼真实门头的精准坐标
        （涵盖一岭 1-1~1-7栋 9F、二岭 2-1~2-7栋、三岭 1~7栋含侧开连接桥大门、四岭 4-1~4-10栋正门！）
     ================================================================ */
  const portals = [];
  (function registerDormPortals() {
    const src = (world && world.dormDoorPortals) || [];
    for (const d of src) {
      const bFloors = Math.max(1, Math.min(9, d.floors || (d.buildingName && d.buildingName.startsWith('一岭') ? 9 : 6)));
      portals.push({
        buildingName: d.buildingName,
        floors: bFloors,
        title: d.buildingName + ' 学生宿舍（1F~' + bFloors + 'F · 每层28间）',
        x: d.x + d.nx * 1.6,
        z: d.z + d.nz * 1.6,
        radius: 4.5,
        returnX: d.x + d.nx * 3.0,
        returnZ: d.z + d.nz * 3.0,
        returnYaw: Math.atan2(d.nx, -d.nz)
      });
    }
  })();

  /* ================================================================
     2. 单层高效复用的 28 间 416 同款四人间标准楼层（左右各 14 间，共 28 间！）
        - 每层 14 对寝室沿 -Z 均匀排布：zCenter = -3.8 - idx * 4.90 (idx = 0..13)
        - 走廊总长 72.5m：z ∈ [-71.5, +1.2]
        - 每间寝室宽 4.30m（共享 0.60m 实体隔墙）、进深 5.22m + 1.60m 采光阳台
        - 独立按楼层保存每扇门的开关状态（1F~9F 共 252 间，显存极轻、满帧丝滑！）
     ================================================================ */
  const MAX_FLOORS = 9;
  const ROOMS_PER_SIDE = 14; // 14 x 2 = 28 间/层！
  const ROOM_PITCH = 4.90;
  const FIRST_ROOM_Z = -3.80;
  const CORR_END_Z = FIRST_ROOM_Z - (ROOMS_PER_SIDE - 1) * ROOM_PITCH - 2.65; // ≈ -70.15
  const FLOOR_H = 3.30;
  const ROOM_H = 3.12;

  const staticVerts = [];
  const wallColliders = [];
  const baseSeats = [];   // { roomIdx, x, y, z, yaw }
  const doorTemplates = []; // 28 扇门模板

  function addWall(x0, y0, z0, x1, y1, z1, col, addCol, baseboard) {
    addAABB(staticVerts, x0, y0, z0, x1, y1, z1, col, 0, 0);
    if (addCol) {
      wallColliders.push({
        x0: Math.min(x0, x1), z0: Math.min(z0, z1),
        x1: Math.max(x0, x1), z1: Math.max(z0, z1)
      });
    }
    if (baseboard) {
      addAABB(staticVerts, x0 - 0.012, y0, z0 - 0.012, x1 + 0.012, y0 + 0.11, z1 + 0.012, [0.28, 0.30, 0.32], 0, 0);
    }
  }

  const COL_WALL = [0.91, 0.90, 0.87];
  const COL_CEIL = [0.94, 0.93, 0.91];
  const COL_CORR_FLOOR = [0.68, 0.69, 0.70];
  const COL_ROOM_FLOOR = [0.76, 0.71, 0.64];
  const COL_WOOD_FRAME = [0.54, 0.33, 0.16];
  const COL_WOOD_DOOR = [0.62, 0.39, 0.19];
  const COL_HANDLE = [0.80, 0.83, 0.86];
  const COL_FRAME = [0.78, 0.77, 0.74];
  const COL_CREAM = [0.89, 0.81, 0.59];
  const COL_OAK   = [0.85, 0.78, 0.65];
  const COL_CAB   = [0.81, 0.80, 0.77];
  const COL_CHAIR = [0.86, 0.88, 0.90];
  const BED_PALS = [
    [0.54, 0.72, 0.88], [0.88, 0.72, 0.76], [0.64, 0.82, 0.70],
    [0.86, 0.80, 0.60], [0.72, 0.68, 0.88], [0.60, 0.78, 0.82]
  ];

  // 构建单间 416 同款标准四人间
  function buildStandardDormRoom(dirSide, zCenter, roomIdx) {
    const s = dirSide;
    const zN = zCenter - 2.15, zS = zCenter + 2.15;
    const dZ0 = zCenter - 0.55, dZ1 = zCenter + 0.55;

    // 门框 + 注册铰链木门模板（默认关闭，按 E 推开后才可进屋！）
    addAABB(staticVerts, s * 1.20, 0, dZ0 - 0.11, s * 1.46, 2.34, dZ0, COL_WOOD_FRAME, 0, 0);
    addAABB(staticVerts, s * 1.20, 0, dZ1, s * 1.46, 2.34, dZ1 + 0.11, COL_WOOD_FRAME, 0, 0);
    addAABB(staticVerts, s * 1.20, 2.15, dZ0 - 0.11, s * 1.46, 2.34, dZ1 + 0.11, COL_WOOD_FRAME, 0, 0);
    const closedAngle = -Math.PI * 0.5;
    const openAngle = s > 0 ? (-Math.PI * 0.5 + 1.72) : (-Math.PI * 0.5 - 1.72);
    doorTemplates.push({
      roomIdx, side: s, zCenter,
      hx: s * 1.34, hz: dZ1,
      x0: Math.min(s * 1.24, s * 1.44), x1: Math.max(s * 1.24, s * 1.44),
      z0: dZ0, z1: dZ1,
      closedAngle, openAngle
    });

    // 寝室地板 + 天花板
    addAABB(staticVerts, s * 1.25, -0.14, zN - 0.10, s * 8.35, 0, zS + 0.10, COL_ROOM_FLOOR, 8, 0);
    addAABB(staticVerts, s * 1.25, ROOM_H, zN - 0.10, s * 8.35, ROOM_H + 0.18, zS + 0.10, COL_CEIL, 0, 0);

    // 南北两面隔墙
    addWall(s * 1.40, 0, zN - 0.16, s * 8.35, ROOM_H, zN, COL_WALL, true, false);
    addWall(s * 1.40, 0, zS, s * 8.35, ROOM_H, zS + 0.16, COL_WALL, true, false);

    // 阳台隔断墙（留宽敞阳台门洞）
    addWall(s * 6.65, 0, zN, s * 6.81, ROOM_H, zCenter - 1.05, COL_WALL, true, false);
    addWall(s * 6.65, 0, zCenter + 0.45, s * 6.81, ROOM_H, zS, COL_WALL, true, false);
    addWall(s * 6.65, 2.36, zCenter - 1.05, s * 6.81, ROOM_H, zCenter + 0.45, COL_WALL, false, false);

    // 阳台外沿低墙 + 金属安全栏杆 + 晴空采光窗
    addWall(s * 8.25, 0, zN, s * 8.43, 1.08, zS, [0.86, 0.87, 0.88], true, false);
    for (let rz = zN + 0.35; rz <= zS - 0.3; rz += 0.55) {
      addAABB(staticVerts, s * 8.20, 1.08, rz - 0.015, s * 8.24, 1.54, rz + 0.015, [0.22, 0.25, 0.28], 0, 0);
    }
    addAABB(staticVerts, s * 8.18, 1.52, zN, s * 8.26, 1.58, zS, [0.22, 0.25, 0.28], 0, 0);
    addAABB(staticVerts, s * 8.32, 1.08, zN, s * 8.40, ROOM_H, zS, [0.76, 0.87, 0.96], 5, 0.55);

    // 阳台洗衣机 + 洗手台 + 寝室主灯 + 壁挂空调
    addAABB(staticVerts, s * 7.35, 0, zS - 1.00, s * 8.05, 0.88, zS - 0.30, [0.92, 0.93, 0.95], 0, 0);
    addAABB(staticVerts, s * 7.05, 0.78, zN + 0.05, s * 8.15, 0.86, zN + 0.60, [0.74, 0.77, 0.80], 0, 0);
    wallColliders.push({ x0: Math.min(s * 7.33, s * 8.08), z0: zS - 1.03, x1: Math.max(s * 7.33, s * 8.08), z1: zS - 0.27 });
    wallColliders.push({ x0: Math.min(s * 7.03, s * 8.18), z0: zN, x1: Math.max(s * 7.03, s * 8.18), z1: zN + 0.63 });
    addAABB(staticVerts, s * 3.3, ROOM_H - 0.05, zCenter - 0.06, s * 4.9, ROOM_H, zCenter + 0.06, [0.98, 0.99, 1.0], 5, 1.12);
    addAABB(staticVerts, s * 6.42, 2.54, zCenter - 0.72, s * 6.65, 2.82, zCenter + 0.02, [0.92, 0.93, 0.94], 0, 0);

    // 416 同款标准四人间「上床下桌 + 步梯柜」
    function addBunk(u0, u1, sideZ, wardLowU, bedIdx) {
      const x0 = Math.min(s * u0, s * u1), x1 = Math.max(s * u0, s * u1);
      const zWall = sideZ < 0 ? zN : zS;
      const zAisle = sideZ < 0 ? (zN + 0.95) : (zS - 0.95);
      const zMin = Math.min(zWall, zAisle), zMax = Math.max(zWall, zAisle);
      const dirIn = sideZ < 0 ? 1 : -1;

      for (const px of [x0, x1 - 0.05]) for (const pz of [zMin, zMax - 0.05]) {
        addAABB(staticVerts, px, 0, pz, px + 0.05, 2.46, pz + 0.05, COL_FRAME, 0, 0);
      }
      addAABB(staticVerts, x0, 1.80, zMin, x1, 1.86, zMax, COL_OAK, 0, 0);
      const bedCol = BED_PALS[(roomIdx * 3 + bedIdx) % BED_PALS.length];
      addAABB(staticVerts, x0 + 0.06, 1.86, zMin + 0.05, x1 - 0.06, 1.98, zMax - 0.05, bedCol, 0, 0);
      const gZ0 = sideZ < 0 ? zAisle - 0.04 : zAisle;
      addAABB(staticVerts, x0, 1.86, gZ0, x1, 2.08, gZ0 + 0.04, COL_CREAM, 0, 0);
      addAABB(staticVerts, x0, 2.32, gZ0, x1, 2.36, gZ0 + 0.04, COL_FRAME, 0, 0);

      const wOnLeft = (s > 0) ? wardLowU : !wardLowU;
      const wx0 = wOnLeft ? x0 + 0.04 : x1 - 0.76;
      const wx1 = wOnLeft ? x0 + 0.76 : x1 - 0.04;
      const dx0 = wOnLeft ? wx1 : x0 + 0.04;
      const dx1 = wOnLeft ? x1 - 0.04 : wx0;

      addAABB(staticVerts, wx0, 0, zMin, wx1, 1.80, zMax, COL_CAB, 0, 0);
      const doorZ0 = sideZ < 0 ? zAisle - 0.02 : zAisle - 0.01;
      addAABB(staticVerts, wx0 + 0.04, 0.05, doorZ0, wx1 - 0.04, 0.86, doorZ0 + 0.03, COL_CREAM, 0, 0);
      addAABB(staticVerts, wx0 + 0.04, 0.90, doorZ0, wx1 - 0.04, 1.76, doorZ0 + 0.03, COL_CREAM, 0, 0);

      addAABB(staticVerts, dx0, 0.72, zMin, dx1, 0.77, zMax, COL_OAK, 0, 0);
      const shZ0 = sideZ < 0 ? zWall : zWall - 0.30;
      const shZ1 = sideZ < 0 ? zWall + 0.30 : zWall;
      addAABB(staticVerts, dx0, 1.36, shZ0, dx1, 1.40, shZ1, COL_CAB, 0, 0);
      addAABB(staticVerts, dx0, 1.74, shZ0, dx1, 1.78, shZ1, COL_CAB, 0, 0);

      const chairX = (dx0 + dx1) * 0.5;
      const chairZ = zAisle + dirIn * 0.30;
      addAABB(staticVerts, chairX - 0.21, 0.43, chairZ - 0.20, chairX + 0.21, 0.47, chairZ + 0.20, COL_CHAIR, 0, 0);
      addAABB(staticVerts, chairX - 0.20, 0.47, chairZ + dirIn * 0.17, chairX + 0.20, 0.84, chairZ + dirIn * 0.21, COL_CHAIR, 0, 0);
      baseSeats.push({ roomIdx, x: chairX, y: 0, z: chairZ, yaw: sideZ < 0 ? 0 : Math.PI });
      wallColliders.push({ x0: x0 - 0.02, z0: zMin - 0.02, x1: x1 + 0.02, z1: zMax + 0.02 });
    }

    function addStairCab(u0, u1, sideZ) {
      const x0 = Math.min(s * u0, s * u1), x1 = Math.max(s * u0, s * u1);
      const zWall = sideZ < 0 ? zN : zS;
      const zAisle = sideZ < 0 ? (zN + 0.95) : (zS - 0.95);
      const zMin = Math.min(zWall, zAisle), zMax = Math.max(zWall, zAisle);
      const steps = 4, depth = (zMax - zMin) / steps;
      for (let st = 0; st < steps; st++) {
        const h = (st + 1) * 0.44;
        const sz0 = sideZ < 0 ? (zAisle - (st + 1) * depth) : (zAisle + st * depth);
        addAABB(staticVerts, x0, 0, sz0, x1, h - 0.03, sz0 + depth, COL_CAB, 0, 0);
        addAABB(staticVerts, x0 - 0.01, h - 0.03, sz0, x1 + 0.01, h, sz0 + depth, COL_OAK, 0, 0);
      }
      wallColliders.push({ x0: x0 - 0.02, z0: zMin - 0.02, x1: x1 + 0.02, z1: zMax + 0.02 });
    }

    addBunk(1.55, 3.65, -1, false, 0);
    addStairCab(3.65, 4.45, -1);
    addBunk(4.45, 6.55, -1, true, 1);

    addBunk(1.55, 3.65, 1, false, 2);
    addStairCab(3.65, 4.45, 1);
    addBunk(4.45, 6.55, 1, true, 3);
  }

  // 1) 72.5m 走廊地面、天花板、北端封口采光窗、LED 灯带与金属桥架
  addAABB(staticVerts, -1.35, -0.14, CORR_END_Z, 1.35, 0, 1.3, COL_CORR_FLOOR, 8, 0);
  addAABB(staticVerts, -1.35, ROOM_H, CORR_END_Z, 1.35, FLOOR_H, 1.3, COL_CEIL, 0, 0);
  addWall(-1.35, 0, CORR_END_Z - 0.16, 1.35, ROOM_H, CORR_END_Z, COL_WALL, true, true);
  addAABB(staticVerts, -0.78, 1.10, CORR_END_Z - 0.02, 0.78, 2.45, CORR_END_Z + 0.04, [0.76, 0.87, 0.96], 5, 0.50);
  for (let lz = -1.2; lz >= CORR_END_Z + 1.5; lz -= 4.9) {
    addAABB(staticVerts, -0.10, ROOM_H - 0.05, lz - 0.55, 0.10, ROOM_H, lz + 0.55, [0.97, 0.99, 1.0], 5, 1.05);
  }
  addAABB(staticVerts, -1.16, 2.74, CORR_END_Z + 0.3, -0.88, 2.82, 1.1, [0.64, 0.67, 0.70], 0, 0);
  addAABB(staticVerts, 0.88, 2.74, CORR_END_Z + 0.3, 1.16, 2.82, 1.1, [0.64, 0.67, 0.70], 0, 0);
  addAABB(staticVerts, -1.25, 0, -1.2, -1.01, 0.72, -0.8, [0.78, 0.14, 0.12], 0, 0);

  // 2) 左右两面走廊墙 + 全部 28 间 416 同款标准四人间（x01 ~ x28！）
  for (const s of [-1, 1]) {
    const wx0 = s > 0 ? 1.25 : -1.43, wx1 = s > 0 ? 1.43 : -1.25;
    let prevZ = 1.25;
    for (let k = 0; k < ROOMS_PER_SIDE; k++) {
      const zc = FIRST_ROOM_Z - k * ROOM_PITCH;
      addWall(wx0, 0, zc + 0.55, wx1, ROOM_H, prevZ, COL_WALL, true, false);
      addWall(wx0, 2.15, zc - 0.55, wx1, ROOM_H, zc + 0.55, COL_WALL, false, false);
      prevZ = zc - 0.55;
    }
    addWall(wx0, 0, CORR_END_Z - 0.05, wx1, ROOM_H, prevZ, COL_WALL, true, false);
  }
  for (let k = 0; k < ROOMS_PER_SIDE; k++) {
    const zc = FIRST_ROOM_Z - k * ROOM_PITCH;
    buildStandardDormRoom( 1, zc, k * 2 + 1); // 右侧单号：01, 03, ..., 27
    buildStandardDormRoom(-1, zc, k * 2 + 2); // 左侧双号：02, 04, ..., 28
  }

  // 3) 南端楼梯间平台（z ∈ [1.2, 5.85], x ∈ [-2.4, +2.4]：上楼梯 + 下楼入口 + 1F 室外大门）
  addAABB(staticVerts, -2.5, -0.14, 1.2, 2.5, 0, 2.35, COL_CORR_FLOOR, 8, 0);
  addAABB(staticVerts, -2.55, ROOM_H, 1.2, 2.55, FLOOR_H + 0.2, 6.0, COL_CEIL, 0, 0);
  addWall(-2.58, 0, 1.2, -2.40, FLOOR_H, 6.0, COL_WALL, true, false);
  addWall( 2.40, 0, 1.2,  2.58, FLOOR_H, 6.0, COL_WALL, true, false);
  addWall(-2.58, 0, 5.85, 2.58, FLOOR_H, 6.03, COL_WALL, true, false);
  addWall(-2.45, 0, 1.15, -1.25, ROOM_H, 1.32, COL_WALL, true, false);
  addWall( 1.25, 0, 1.15,  2.45, ROOM_H, 1.32, COL_WALL, true, false);
  // 真实双跑楼梯几何（右侧上行 -> 休息平台 -> 左侧续行）
  const nSteps = 8;
  for (let st = 0; st < nSteps; st++) {
    const z0 = 2.3 + (st / nSteps) * 2.6, z1 = 2.3 + ((st + 1) / nSteps) * 2.6;
    const sh = ((st + 1) / nSteps) * (FLOOR_H * 0.5);
    addAABB(staticVerts, 0.12, (st / nSteps) * (FLOOR_H * 0.5) - 0.18, z0, 2.38, sh, z1 + 0.04, [0.78, 0.79, 0.80], 0, 0);
  }
  addAABB(staticVerts, -2.40, FLOOR_H * 0.5 - 0.16, 4.9, 2.40, FLOOR_H * 0.5, 5.85, [0.76, 0.77, 0.78], 8, 0);
  addAABB(staticVerts, -0.08, 0, 2.3, 0.08, FLOOR_H * 0.5 + 0.95, 4.9, [0.84, 0.84, 0.82], 0, 0);
  addAABB(staticVerts, -0.35, ROOM_H - 0.18, 5.75, 0.35, ROOM_H - 0.02, 5.84, [0.98, 0.96, 0.88], 5, 1.0);

  const staticBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, staticBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(staticVerts), gl.STATIC_DRAW);
  const staticCount = staticVerts.length / STRIDE;

  /* ================================================================
     3. 每层独立的 28 扇动态铰链木门状态（1F~9F 共 252 间独立记忆开关状态！）
     ================================================================ */
  const floorDoors = Array.from({ length: MAX_FLOORS }, (_, fl) =>
    doorTemplates.map(t => ({
      floor: fl,
      roomIdx: t.roomIdx,
      roomNum: (fl + 1) + String(t.roomIdx).padStart(2, '0'),
      side: t.side, zCenter: t.zCenter,
      hx: t.hx, hz: t.hz,
      x0: t.x0, x1: t.x1, z0: t.z0, z1: t.z1,
      closedAngle: t.closedAngle, openAngle: t.openAngle,
      angle: t.closedAngle, targetAngle: t.closedAngle, open: false
    }))
  );

  let activeBuilding = null;
  let activeFloor = 0; // 0 = 1F, ..., 8 = 9F
  function curMaxFloors() {
    return (activeBuilding && activeBuilding.floors) ? activeBuilding.floors : 6;
  }

  const dynBuf = gl.createBuffer();
  function updateDoors(dt) {
    const list = floorDoors[activeFloor] || [];
    const k = Math.min(1, dt * 8.0);
    for (let i = 0; i < list.length; i++) {
      const d = list[i];
      d.angle += (d.targetAngle - d.angle) * k;
    }
  }
  function buildDynamicBuffer() {
    const list = floorDoors[activeFloor] || [];
    const dv = [];
    for (let i = 0; i < list.length; i++) {
      const d = list[i];
      addHingedDoor(dv, d.hx, 0.01, d.hz, 1.08, 2.13, 0.055, d.angle, COL_WOOD_DOOR, COL_HANDLE);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, dynBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(dv), gl.DYNAMIC_DRAW);
    return dv.length / STRIDE;
  }

  function floorHeightAt(x, z) {
    if (z > 2.25) {
      if (z >= 4.88) return FLOOR_H * 0.5;
      const t = Math.max(0, Math.min(1, (z - 2.3) / 2.6));
      return x >= 0 ? t * (FLOOR_H * 0.5) : 0;
    }
    return 0;
  }

  function resolve(x, z, r) {
    const rad = r || 0.34;
    let rx = x, rz = z;
    const list = floorDoors[activeFloor] || [];
    for (let iter = 0; iter < 4; iter++) {
      for (let i = 0; i < wallColliders.length; i++) {
        const b = wallColliders[i];
        const cx = Math.max(b.x0, Math.min(b.x1, rx));
        const cz = Math.max(b.z0, Math.min(b.z1, rz));
        const dx = rx - cx, dz = rz - cz;
        const d2 = dx * dx + dz * dz;
        if (d2 < rad * rad) {
          if (d2 > 1e-8) {
            const d = Math.sqrt(d2);
            rx = cx + (dx / d) * rad;
            rz = cz + (dz / d) * rad;
          } else {
            const dl = Math.abs(rx - b.x0), dr = Math.abs(b.x1 - rx);
            const dt = Math.abs(rz - b.z0), db = Math.abs(b.z1 - rz);
            const m = Math.min(dl, dr, dt, db);
            if (m === dl) rx = b.x0 - rad;
            else if (m === dr) rx = b.x1 + rad;
            else if (m === dt) rz = b.z0 - rad;
            else rz = b.z1 + rad;
          }
        }
      }
      // 未打开的寝室木门严格阻挡进入，必须按 E 开门才能进屋！
      for (let i = 0; i < list.length; i++) {
        const d = list[i];
        if (d.open && Math.abs(d.angle - d.closedAngle) > 0.55) continue;
        const cx = Math.max(d.x0, Math.min(d.x1, rx));
        const cz = Math.max(d.z0, Math.min(d.z1, rz));
        const dx = rx - cx, dz = rz - cz;
        const d2 = dx * dx + dz * dz;
        if (d2 < rad * rad) {
          if (d2 > 1e-8) {
            const dist = Math.sqrt(d2);
            rx = cx + (dx / dist) * rad;
            rz = cz + (dz / dist) * rad;
          } else {
            rx = (rx < (d.x0 + d.x1) * 0.5) ? (d.x0 - rad) : (d.x1 + rad);
          }
        }
      }
    }
    rx = Math.max(-8.15, Math.min(8.15, rx));
    rz = Math.max(CORR_END_Z + 0.20, Math.min(5.78, rz));
    return [rx, rz];
  }

  function findNearOutdoorPortal(x, z) {
    let best = null, bestD = 1e9;
    for (let i = 0; i < portals.length; i++) {
      const p = portals[i];
      const d = Math.hypot(x - p.x, z - p.z);
      if (d <= p.radius && d < bestD) { bestD = d; best = p; }
    }
    return best;
  }

  function interact(x, footY, z) {
    const fNum = activeFloor + 1;
    const maxF = curMaxFloors();
    // 1) 一楼走廊南口返回室外
    if (activeFloor === 0 && Math.abs(x) < 1.9 && z > 0.3 && z < 2.25) {
      return {
        type: 'exit',
        prompt: '🚪 按 [E] 走出 ' + (activeBuilding ? activeBuilding.buildingName : '学生宿舍') + ' 返回室外校园（往楼梯上走可上 2F~' + maxF + 'F）'
      };
    }
    // 2) 楼梯口或楼梯休息平台按 E 切换楼层（1F -> 2F -> ... -> 顶层 -> 1F）
    if (Math.abs(x) < 2.4 && z >= 2.25) {
      const nextFl = (activeFloor + 1) % maxF;
      return {
        type: 'floor',
        targetFloor: nextFl,
        targetY: 0,
        prompt: '🪜 当前 ' + fNum + 'F / ' + maxF + 'F · 按 [E] 前往 ' + (nextFl + 1) + 'F（每层共 28 间寝室）',
        msg: '🪜 已到达 ' + (activeBuilding ? activeBuilding.buildingName : '宿舍楼') + ' ' + (nextFl + 1) + 'F（' + (nextFl + 1) + '01 ~ ' + (nextFl + 1) + '28 共 28 间，按 E 开门进屋）'
      };
    }
    if (activeFloor > 0 && Math.abs(x) < 1.9 && z > 0.3 && z < 2.25) {
      const nextFl = (activeFloor + 1) % maxF;
      return {
        type: 'floor',
        targetFloor: nextFl,
        targetY: 0,
        prompt: '🪜 当前 ' + fNum + 'F / ' + maxF + 'F · 按 [E] 前往 ' + (nextFl + 1) + 'F（切到 1F 可走出宿舍楼）',
        msg: '🪜 已到达 ' + (activeBuilding ? activeBuilding.buildingName : '宿舍楼') + ' ' + (nextFl + 1) + 'F（' + (nextFl + 1) + '01 ~ ' + (nextFl + 1) + '28 共 28 间）'
      };
    }
    // 3) 按 E 开关任意一间寝室门（x01 ~ x28 共 28 扇动态门！）
    const list = floorDoors[activeFloor] || [];
    let bestDoor = null, bestDoorD = 1.65;
    for (let i = 0; i < list.length; i++) {
      const d = list[i];
      const dist = Math.hypot(x - d.hx, z - d.zCenter);
      if (dist < bestDoorD) { bestDoorD = dist; bestDoor = d; }
    }
    if (bestDoor) {
      return {
        type: 'door',
        door: bestDoor,
        prompt: bestDoor.open
          ? ('🚪 按 [E] 关上 ' + bestDoor.roomNum + ' 宿舍门')
          : ('🚪 按 [E] 打开 ' + bestDoor.roomNum + ' 宿舍门'),
        msg: bestDoor.open
          ? ('🚪 已关上 ' + bestDoor.roomNum + ' 宿舍门')
          : ('🚪 已打开 ' + bestDoor.roomNum + ' 宿舍门，欢迎进屋！')
      };
    }
    // 4) 寝室书桌坐下自习
    let bestSeat = null, bestD = 1.45;
    for (let i = 0; i < baseSeats.length; i++) {
      const s = baseSeats[i];
      const d = Math.hypot(x - s.x, z - s.z);
      if (d < bestD) { bestD = d; bestSeat = s; }
    }
    if (bestSeat) {
      const rNum = fNum + String(bestSeat.roomIdx).padStart(2, '0');
      return {
        type: 'sit',
        seat: { x: bestSeat.x, y: 0, z: bestSeat.z, yaw: bestSeat.yaw, label: rNum + ' 寝室书桌' },
        sitMode: 'study',
        prompt: '💺 按 [E] 坐下自习 · ' + rNum + ' 寝室书桌',
        msg: '📖 已在 ' + rNum + ' 寝室书桌落座（拖动鼠标 360° 观看 · 按 E / WASD 起身）'
      };
    }
    return null;
  }

  return {
    portals,
    staticBuf,
    staticCount,
    dynBuf,
    updateDoors,
    buildDynamicBuffer,
    toggleDoor(door) {
      if (!door) return;
      door.open = !door.open;
      door.targetAngle = door.open ? door.openAngle : door.closedAngle;
    },
    setFloor(fl) {
      activeFloor = Math.max(0, Math.min(curMaxFloors() - 1, fl));
    },
    FLOOR_H,
    spawn: { x: 0.0, y: 0.0, z: -0.6, yaw: 0.0, pitch: 0.0 },
    light: {
      dir: [0.25, 0.92, 0.30],
      sun: [0.88, 0.86, 0.82],
      sky: [0.64, 0.65, 0.66],
      gnd: [0.42, 0.40, 0.38],
      fog: [0.82, 0.86, 0.92]
    },
    get activeBuilding() { return activeBuilding; },
    enter(portalObj) {
      activeBuilding = portalObj || portals[0] || { buildingName: '学生宿舍', floors: 6, returnX: 0, returnZ: 0, returnYaw: 0 };
      activeFloor = 0;
      return activeBuilding;
    },
    exit() {
      const prev = activeBuilding;
      activeBuilding = null;
      activeFloor = 0;
      return prev;
    },
    currentFloorFromY() { return activeFloor; },
    floorHeightAt,
    resolve,
    findNearOutdoorPortal,
    interact
  };
};
