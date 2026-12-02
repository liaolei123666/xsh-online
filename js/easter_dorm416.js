'use strict';
/* 四岭十栋后墙隐蔽秘密入口 + 四楼彩蛋空间（走廊 + 416 作者窝四人间 + 41#-42# 大房间）
   - 室外暗门：低调贴墙小型检修暗门，需同时按 [Space + E] 潜入
   - 4F 走廊：灰大理石反光地砖、金属桥架、走廊晾衣、绿光应急灯、红色消防箱、椭圆门牌
   - 416（作者窝）：1:1 还原真实四人间上床下桌 + 中间步梯柜 + 阳台/洗衣机/空调 + 靠阳台右侧作者 ljl 床位 + 像素画合照装裱上墙
   - 41#-42#（大房间）：宽敞留白空间 */
window.XSH = window.XSH || {};

window.XSH.createDorm416EasterEgg = function (gl, scene, terrain, signage, world) {
  const STRIDE = world.STRIDE; // 15 floats: pos3, nrm3, col3, uv2, wall2, param2
  const H = (x, z) => terrain.heightAt(x, z);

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
    pushQuad(buf, [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], col, st, py);
    pushQuad(buf, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], col, st, py);
    pushQuad(buf, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], col, st, py);
    pushQuad(buf, [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], col, st, py);
    pushQuad(buf, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], col, st, py);
    pushQuad(buf, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], col, st, py);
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
     1. 室外隐蔽秘密入口（贴合四岭4-10栋背面 Edge 3）
        小巧低调、接近墙色的隐蔽维修暗门，无高亮霓虹灯牌，需 [Space + E] 进入
     ================================================================ */
  let entryInfo = {
    x: 640.0, y: 0, z: 174.2,
    nx: -0.505, nz: 0.863,
    returnX: 638.5, returnZ: 176.6, returnYaw: Math.atan2(-0.505, -0.863)
  };

  (function buildOutdoorSecretEntrance() {
    const b10 = (scene.buildings || []).find(b => b.name === '四岭4-10栋');
    if (!b10 || !b10.ring || b10.ring.length < 4) return;
    const a = b10.ring[3], c = b10.ring[0];
    const ex = a[0] + (c[0] - a[0]) * 0.54;
    const ez = a[1] + (c[1] - a[1]) * 0.54;
    const dx = c[0] - a[0], dz = c[1] - a[1];
    const len = Math.hypot(dx, dz) || 1;
    const tx = dx / len, tz = dz / len;
    let nx = -tz, nz = tx;
    const cx = b10.center[0], cz = b10.center[1];
    if ((ex - cx) * nx + (ez - cz) * nz < 0) { nx = -nx; nz = -nz; }
    const gy = H(ex + nx * 0.6, ez + nz * 0.6);

    const outV = world.verts;
    // 贴墙低调窄框 + 灰褐隐蔽小暗门（宽仅 0.92m、高 1.72m，几乎融进墙面石砖！）
    addOrientedBox(outV, ex + nx * 0.12, gy - 0.35, ez + nz * 0.12, 1.06, 0.42, 0.32, tx, tz, nx, nz, [0.46, 0.47, 0.46], 0, 0);
    addOrientedBox(outV, ex + nx * 0.06, gy + 0.05, ez + nz * 0.06, 1.00, 1.78, 0.14, tx, tz, nx, nz, [0.36, 0.36, 0.35], 0, 0);
    addOrientedBox(outV, ex + nx * 0.11, gy + 0.08, ez + nz * 0.11, 0.86, 1.68, 0.07, tx, tz, nx, nz, [0.50, 0.48, 0.44], 0, 0);
    // 极低调小拉手（几乎像墙面电箱/暗门扣手）
    addOrientedBox(outV, ex + tx * 0.30 + nx * 0.16, gy + 0.88, ez + tz * 0.30 + nz * 0.16, 0.08, 0.03, 0.04, tx, tz, nx, nz, [0.32, 0.33, 0.34], 0, 0);
    // 门缝暗线 + 极微弱小锁孔点（走近才看得见）
    addOrientedBox(outV, ex + tx * 0.30 + nx * 0.16, gy + 0.80, ez + tz * 0.30 + nz * 0.16, 0.028, 0.028, 0.02, tx, tz, nx, nz, [0.22, 0.24, 0.26], 0, 0);

    entryInfo = {
      x: ex + nx * 1.15,
      y: gy,
      z: ez + nz * 1.15,
      nx, nz,
      returnX: ex + nx * 2.2,
      returnZ: ez + nz * 2.2,
      returnYaw: Math.atan2(nx, -nz)
    };
  })();

  /* ================================================================
     2. 四岭十栋 4F 独立室内空间（局部坐标系：地面 y = 0，走廊沿 -Z 延伸）
        - 走廊：x ∈ [-1.25, +1.25], z ∈ [-21.0, +1.2], h = 3.0
        - 416（作者窝）：右侧四人间 x ∈ [+1.43, +6.63] + 阳台 [+6.63, +8.25], z ∈ [-11.65, -7.35]
        - 41#-42#（大房间）：左侧宽敞留白空间 x ∈ [-11.25, -1.43], z ∈ [-16.6, -5.4]
     ================================================================ */
  const staticVerts = [];
  const signVerts = [];
  const wallColliders = []; // { x0, z0, x1, z1 }

  function addWall(x0, y0, z0, x1, y1, z1, col, addCol, baseboard) {
    addAABB(staticVerts, x0, y0, z0, x1, y1, z1, col, 0, 0);
    if (addCol) wallColliders.push({ x0: Math.min(x0, x1), z0: Math.min(z0, z1), x1: Math.max(x0, x1), z1: Math.max(z0, z1) });
    if (baseboard) {
      addAABB(staticVerts, x0 - 0.015, y0, z0 - 0.015, x1 + 0.015, y0 + 0.12, z1 + 0.015, [0.22, 0.23, 0.25], 0, 0);
    }
  }

  function addInteriorSign(cx, cy, cz, w, h, nx, nz, slotId, emissive) {
    signage.pushSignQuadTo(signVerts, cx, cy, cz, w, h, nx, nz, slotId, emissive);
  }

  const COL_WALL = [0.82, 0.85, 0.84];
  const COL_CEIL = [0.80, 0.82, 0.83];
  const COL_FLOOR_MARBLE = [0.46, 0.48, 0.50];
  const COL_FLOOR_416 = [0.74, 0.69, 0.63]; // 实拍暖米白反光地砖
  const COL_FLOOR_4142 = [0.54, 0.56, 0.58];
  const COL_WOOD_FRAME = [0.52, 0.31, 0.14];
  const COL_WOOD_DOOR = [0.58, 0.36, 0.17];
  const COL_METAL_TRAY = [0.58, 0.61, 0.64];
  const COL_RED_BOX = [0.78, 0.13, 0.11];
  const COL_HANDLE = [0.80, 0.83, 0.86];

  const H_CORR = 3.0;
  const H_416 = 3.1;
  const H_BIG = 3.2;

  /* --- 2a. 走廊地面 & 天花板 --- */
  addAABB(staticVerts, -1.35, -0.15, -21.1, 1.35, 0.0, 1.3, COL_FLOOR_MARBLE, 8, 0);
  addAABB(staticVerts, -1.35, H_CORR, -21.1, 1.35, H_CORR + 0.15, 1.3, COL_CEIL, 0, 0);

  /* --- 2b. 走廊四面墙 --- */
  addWall(-1.35, 0, 1.2, 1.35, H_CORR, 1.38, COL_WALL, true, true);
  addWall(-1.35, 0, -21.18, 1.35, H_CORR, -21.0, [0.45, 0.48, 0.48], true, true);
  addAABB(staticVerts, -0.75, 1.15, -21.02, 0.75, 2.35, -20.95, [0.06, 0.09, 0.12], 0, 0);

  // 右侧走廊墙 (x = +1.25)，416 门洞 z ∈ [-10.05, -8.95], y ∈ [0, 2.15]
  addWall(1.25, 0, -8.95, 1.43, H_CORR, 1.25, COL_WALL, true, true);
  addWall(1.25, 0, -21.05, 1.43, H_CORR, -10.05, COL_WALL, true, true);
  addWall(1.25, 2.15, -10.05, 1.43, H_CORR, -8.95, COL_WALL, false, false);

  // 左侧走廊墙 (x = -1.25)，41#-42# 门洞 z ∈ [-11.35, -9.85], y ∈ [0, 2.25]
  addWall(-1.43, 0, -9.85, -1.25, H_CORR, 1.25, COL_WALL, true, true);
  addWall(-1.43, 0, -21.05, -1.25, H_CORR, -11.35, COL_WALL, true, true);
  addWall(-1.43, 2.25, -11.35, -1.25, H_CORR, -9.85, COL_WALL, false, false);

  /* --- 2c. 走廊顶部金属桥架 + 横梁 + 悬挂衣物 --- */
  addAABB(staticVerts, -1.16, 2.66, -20.8, -0.86, 2.76, 1.1, COL_METAL_TRAY, 0, 0);
  addAABB(staticVerts, 0.86, 2.66, -20.8, 1.16, 2.76, 1.1, COL_METAL_TRAY, 0, 0);
  for (let z = -1.8; z >= -18.5; z -= 4.0) {
    addAABB(staticVerts, -1.03, 2.76, z - 0.02, -0.99, H_CORR, z + 0.02, [0.46, 0.49, 0.52], 0, 0);
    addAABB(staticVerts, 0.99, 2.76, z - 0.02, 1.03, H_CORR, z + 0.02, [0.46, 0.49, 0.52], 0, 0);
    addAABB(staticVerts, -0.90, 2.68, z - 0.08, 0.90, 2.76, z + 0.08, COL_METAL_TRAY, 0, 0);
  }
  addAABB(staticVerts, -0.02, 2.80, -17.5, 0.02, 2.84, -1.5, [0.68, 0.70, 0.72], 0, 0);
  const hangingClothes = [
    { z: -2.4, w: 0.44, h: 0.62, col: [0.14, 0.16, 0.22], pants: true },
    { z: -3.2, w: 0.40, h: 0.54, col: [0.86, 0.88, 0.90], pants: false },
    { z: -5.4, w: 0.46, h: 0.60, col: [0.16, 0.19, 0.25], pants: true },
    { z: -6.2, w: 0.38, h: 0.50, col: [0.22, 0.24, 0.28], pants: false },
    { z: -13.6, w: 0.44, h: 0.58, col: [0.14, 0.16, 0.20], pants: true },
    { z: -14.8, w: 0.42, h: 0.54, col: [0.80, 0.83, 0.86], pants: false }
  ];
  for (const cl of hangingClothes) {
    addAABB(staticVerts, -0.015, 2.72, cl.z - 0.015, 0.015, 2.82, cl.z + 0.015, [0.65, 0.67, 0.70], 0, 0);
    addAABB(staticVerts, -cl.w * 0.5, 2.72 - cl.h, cl.z - 0.06, cl.w * 0.5, 2.72, cl.z + 0.06, cl.col, 0, 0);
    if (cl.pants) {
      addAABB(staticVerts, -cl.w * 0.42, 2.08, cl.z - 0.04, -0.04, 2.72 - cl.h + 0.08, cl.z + 0.04, [0.10, 0.12, 0.16], 0, 0);
      addAABB(staticVerts, 0.04, 2.08, cl.z - 0.04, cl.w * 0.42, 2.72 - cl.h + 0.08, cl.z + 0.04, [0.10, 0.12, 0.16], 0, 0);
    }
  }

  /* --- 2d. 走廊 LED 灯条 + 消防箱 + 壁挂箱 + 绿色应急疏散灯 --- */
  for (const lz of [-0.8, -4.4, -8.2, -11.4]) {
    addAABB(staticVerts, -0.09, H_CORR - 0.05, lz - 0.55, 0.09, H_CORR, lz + 0.55, [0.95, 0.98, 1.0], 5, 0.95);
  }
  addAABB(staticVerts, -0.08, H_CORR - 0.05, -16.8, 0.08, H_CORR, -15.8, [0.58, 0.68, 0.62], 5, 0.45);

  function addFireBox(x, z, side) {
    const x0 = side < 0 ? x : x - 0.24;
    const x1 = side < 0 ? x + 0.24 : x;
    addAABB(staticVerts, x0, 0.0, z - 0.20, x1, 0.72, z + 0.20, COL_RED_BOX, 0, 0);
    addAABB(staticVerts, x0 - 0.01, 0.70, z - 0.21, x1 + 0.01, 0.75, z + 0.21, [0.88, 0.20, 0.16], 0, 0);
    wallColliders.push({ x0: x0 - 0.02, z0: z - 0.22, x1: x1 + 0.02, z1: z + 0.22 });
  }
  addFireBox(-1.25, -2.0, -1);
  addFireBox(1.25, -6.8, 1);

  addAABB(staticVerts, -1.25, 1.15, -5.85, -1.04, 1.62, -5.45, [0.90, 0.92, 0.93], 0, 0);
  addAABB(staticVerts, -1.22, 1.50, -5.78, -1.02, 1.62, -5.58, [0.16, 0.42, 0.82], 0, 0);

  for (const glt of [{ side: -1, z: -2.65 }, { side: 1, z: -7.55 }, { side: -1, z: -13.1 }, { side: 1, z: -16.8 }]) {
    const wx = glt.side < 0 ? -1.235 : 1.235;
    const nx = -glt.side;
    addInteriorSign(wx, 0.34, glt.z, 0.26, 0.13, nx, 0, 'dorm_exit_green', 1.35);
    const gx = glt.side < 0 ? -1.05 : 1.05;
    addAABB(staticVerts, gx - 0.14, 0.004, glt.z - 0.14, gx + 0.14, 0.008, glt.z + 0.14, [0.10, 0.72, 0.34], 5, 0.55);
  }

  /* --- 2e. 返回室外出口门 --- */
  addAABB(staticVerts, -0.68, 0, 1.14, 0.68, 2.26, 1.24, COL_WOOD_FRAME, 0, 0);
  addAABB(staticVerts, -0.58, 0.02, 1.12, 0.58, 2.16, 1.20, [0.24, 0.32, 0.28], 0, 0);
  addInteriorSign(0, 1.65, 1.10, 0.92, 0.30, 0, -1, 'dorm_return_out', 0.55);
  addInteriorSign(0, 2.48, 1.18, 0.48, 0.22, 0, -1, 'dorm_exit_green', 1.15);

  /* --- 2f. 沿途上锁宿舍门（418、419、414、421） --- */
  const lockedDoors = [];
  function addDecorativeDormDoor(side, zCenter, roomNum, slotId, msg) {
    const wx = side > 0 ? 1.25 : -1.25;
    const nx = -side;
    const fIn = wx + nx * 0.05;
    addAABB(staticVerts, Math.min(wx, fIn), 0, zCenter - 0.62, Math.max(wx, fIn), 2.34, zCenter - 0.52, COL_WOOD_FRAME, 0, 0);
    addAABB(staticVerts, Math.min(wx, fIn), 0, zCenter + 0.52, Math.max(wx, fIn), 2.34, zCenter + 0.62, COL_WOOD_FRAME, 0, 0);
    addAABB(staticVerts, Math.min(wx, fIn), 2.14, zCenter - 0.62, Math.max(wx, fIn), 2.34, zCenter + 0.62, COL_WOOD_FRAME, 0, 0);
    const dIn = wx + nx * 0.025;
    addAABB(staticVerts, Math.min(wx, dIn), 0.01, zCenter - 0.52, Math.max(wx, dIn), 2.14, zCenter + 0.52, COL_WOOD_DOOR, 0, 0);
    addAABB(staticVerts, Math.min(dIn, dIn + nx * 0.045), 1.00, zCenter - 0.42, Math.max(dIn, dIn + nx * 0.045), 1.04, zCenter - 0.29, COL_HANDLE, 0, 0);
    addInteriorSign(wx + nx * 0.062, 2.24, zCenter, 0.28, 0.17, nx, 0, slotId, 0.22);
    lockedDoors.push({ x: wx + nx * 0.55, z: zCenter, roomNum, msg });
  }
  addDecorativeDormDoor(1, -4.2, '418', 'dorm_418', '🚪 418 门锁着，里面隐约传来开黑打游戏的声音...');
  addDecorativeDormDoor(-1, -4.2, '419', 'dorm_419', '🚪 419 门锁着，门上贴着一张「午休勿扰」小纸条');
  addDecorativeDormDoor(1, -15.6, '414', 'dorm_414', '🚪 414 门锁着，走廊深处静悄悄的');
  addDecorativeDormDoor(-1, -15.6, '421', 'dorm_421', '🚪 421 门锁着，门口放着一双拖鞋');

  /* ================================================================
     2g. 416（作者窝）—— 1:1 还原实拍四人间上床下桌 + 步梯柜 + 阳台 + 作者 ljl 床位 + 像素画合照
         房间范围：主寝室 x ∈ [1.43, 6.65], 阳台 x ∈ [6.65, 8.25], z ∈ [-11.65, -7.35]
         进门朝 +X 望去：左右各两套米黄上床下桌，中间对称步梯柜，前方阳台/空调/洗衣机
     ================================================================ */
  // 416 门框 + 椭圆门牌
  addAABB(staticVerts, 1.20, 0, -10.16, 1.46, 2.36, -10.05, COL_WOOD_FRAME, 0, 0);
  addAABB(staticVerts, 1.20, 0, -8.95, 1.46, 2.36, -8.84, COL_WOOD_FRAME, 0, 0);
  addAABB(staticVerts, 1.20, 2.15, -10.16, 1.46, 2.36, -8.84, COL_WOOD_FRAME, 0, 0);
  addInteriorSign(1.188, 2.255, -9.50, 0.30, 0.18, -1, 0, 'dorm_416', 0.28);

  // 地板 & 天花板（含阳台）
  addAABB(staticVerts, 1.25, -0.15, -11.75, 8.35, 0.0, -7.25, COL_FLOOR_416, 8, 0);
  addAABB(staticVerts, 1.25, H_416, -11.75, 8.35, H_416 + 0.15, -7.25, [0.92, 0.90, 0.87], 0, 0);

  const COL_WALL_416 = [0.92, 0.90, 0.88];
  // 北墙 (z = -11.65) & 南墙 (z = -7.35)
  addWall(1.40, 0, -11.83, 8.35, H_416, -11.65, COL_WALL_416, true, true);
  addWall(1.40, 0, -7.35, 8.35, H_416, -7.17, COL_WALL_416, true, true);
  // 入口墙上方过渡（衔接走廊 3.0m 到寝室 3.1m）
  addWall(1.25, H_CORR, -11.65, 1.43, H_416, -7.35, COL_WALL_416, false, false);

  // 阳台隔断墙 (x = 6.65)：左侧开宽敞阳台门洞 z ∈ [-10.55, -9.15]，右侧留出画墙展示 416 像素画合照！
  addWall(6.65, 0, -11.65, 6.81, H_416, -10.55, COL_WALL_416, true, true);
  addWall(6.65, 0, -9.15, 6.81, H_416, -7.35, COL_WALL_416, true, true);
  addWall(6.65, 2.38, -10.55, 6.81, H_416, -9.15, COL_WALL_416, false, false);

  // 阳台外沿低墙 + 金属栏杆 + 明亮室外天光玻璃背景 (x = 8.25)
  addWall(8.25, 0, -11.65, 8.43, 1.08, -7.35, [0.85, 0.87, 0.88], true, false);
  // 阳台金属护栏竖杆
  for (let rz = -11.4; rz <= -7.5; rz += 0.24) {
    addAABB(staticVerts, 8.20, 1.08, rz - 0.015, 8.24, 1.55, rz + 0.015, [0.22, 0.25, 0.28], 0, 0);
  }
  addAABB(staticVerts, 8.18, 1.52, -11.65, 8.26, 1.58, -7.35, [0.22, 0.25, 0.28], 0, 0);
  // 阳台外窗玻璃天光面（明亮通透，还原实拍图 4 阳台采光！）
  addAABB(staticVerts, 8.32, 1.08, -11.65, 8.40, H_416, -7.35, [0.76, 0.85, 0.94], 5, 0.55);

  // 阳台内：白色滚筒/波轮洗衣机 + 洗手台 + 阳台灯
  addAABB(staticVerts, 7.35, 0.0, -8.35, 8.05, 0.88, -7.65, [0.92, 0.93, 0.95], 0, 0);
  addAABB(staticVerts, 7.42, 0.88, -8.28, 7.98, 0.91, -7.72, [0.76, 0.80, 0.85], 0, 0);
  wallColliders.push({ x0: 7.33, z0: -8.38, x1: 8.08, z1: -7.62 });
  // 洗手台（阳台左侧北墙）
  addAABB(staticVerts, 7.05, 0.78, -11.62, 8.15, 0.86, -11.05, [0.72, 0.75, 0.78], 0, 0);
  addAABB(staticVerts, 7.55, 0.86, -11.55, 7.62, 1.08, -11.48, [0.80, 0.83, 0.86], 0, 0);
  wallColliders.push({ x0: 7.03, z0: -11.65, x1: 8.18, z1: -11.02 });
  addAABB(staticVerts, 7.35, H_416 - 0.05, -10.1, 7.55, H_416, -9.5, [0.96, 0.98, 1.0], 5, 0.85);

  // 寝室顶部中央白光 LED 灯管 + 阳台门洞上方壁挂空调（还原实拍图 4！）
  addAABB(staticVerts, 3.3, H_416 - 0.06, -9.56, 4.9, H_416, -9.44, [0.98, 0.99, 1.0], 5, 1.10);
  // 壁挂空调
  addAABB(staticVerts, 6.42, 2.54, -10.22, 6.65, 2.82, -9.48, [0.92, 0.93, 0.94], 0, 0);
  addAABB(staticVerts, 6.40, 2.57, -10.16, 6.43, 2.61, -9.54, [0.22, 0.24, 0.26], 0, 0);

  // 416 四人间标准「上床下桌」构建器（实拍图 3 & 4 同款：暖灰铁架 + 米黄柜门 + 浅原木桌面）
  const COL_FRAME = [0.76, 0.75, 0.72];    // 暖灰白金属床架
  const COL_CREAM = [0.88, 0.80, 0.58];    // 米黄色衣柜门 & 上铺挡板
  const COL_OAK   = [0.84, 0.77, 0.64];    // 浅原木桌面 & 梯级踏板
  const COL_CAB   = [0.79, 0.78, 0.75];    // 柜体灰白侧板
  const COL_CHAIR = [0.84, 0.86, 0.87];    // 白色网孔宿舍椅

  // side: -1 表示北墙左侧床位 (z ∈ [-11.65, -10.70])，+1 表示南墙右侧床位 (z ∈ [-8.30, -7.35])
  // wardrobeOnLowX: true 表示衣柜在 x0 侧（靠中间步梯柜），false 表示衣柜在 x1 侧
  function addDormBunkUnit(x0, x1, side, wardrobeOnLowX, isLjl) {
    const zWall = side < 0 ? -11.65 : -7.35;
    const zAisle = side < 0 ? -10.70 : -8.30;
    const zMin = Math.min(zWall, zAisle), zMax = Math.max(zWall, zAisle);
    const dirIn = side < 0 ? 1 : -1; // 从墙指向过道

    // 1) 四根立柱 + 上铺床板 (y = 1.82) + 护栏 + 米黄挡板
    for (const px of [x0, x1 - 0.05]) {
      for (const pz of [zMin, zMax - 0.05]) {
        addAABB(staticVerts, px, 0, pz, px + 0.05, 2.48, pz + 0.05, COL_FRAME, 0, 0);
      }
    }
    // 上铺木床板
    addAABB(staticVerts, x0, 1.80, zMin, x1, 1.86, zMax, COL_OAK, 0, 0);
    // 床垫/被褥
    addAABB(staticVerts, x0 + 0.06, 1.86, zMin + 0.05, x1 - 0.06, 1.98, zMax - 0.05, isLjl ? [0.22, 0.34, 0.56] : [0.78, 0.80, 0.84], 0, 0);
    // 过道侧护栏 & 米黄挡板
    const gZ0 = side < 0 ? zAisle - 0.04 : zAisle;
    const gZ1 = gZ0 + 0.04;
    addAABB(staticVerts, x0, 1.86, gZ0, x1, 2.08, gZ1, COL_CREAM, 0, 0);
    addAABB(staticVerts, x0, 2.32, gZ0, x1, 2.36, gZ1, COL_FRAME, 0, 0);

    // 2) 下层衣柜 (宽 0.72m) & 书桌 (宽 1.33m)
    const wx0 = wardrobeOnLowX ? x0 + 0.04 : x1 - 0.76;
    const wx1 = wardrobeOnLowX ? x0 + 0.76 : x1 - 0.04;
    const dx0 = wardrobeOnLowX ? wx1 : x0 + 0.04;
    const dx1 = wardrobeOnLowX ? x1 - 0.04 : wx0;

    if (isLjl) {
      // 作者 ljl 的衣柜：敞开式（还原实拍图 2：上层深色折叠衣物 + 下层挂黑外套/白T恤！）
      addAABB(staticVerts, wx0, 0, zMin, wx1, 1.80, zMax, COL_CAB, 0, 0);
      // 敞开内腔深底（面向过道一侧凹出挂衣视觉）
      const openZ0 = side < 0 ? zAisle - 0.22 : zAisle;
      const openZ1 = side < 0 ? zAisle + 0.01 : zAisle + 0.22;
      addAABB(staticVerts, wx0 + 0.05, 0.14, openZ0, wx1 - 0.05, 1.72, openZ1, [0.10, 0.11, 0.14], 0, 0);
      // 挂着的白T恤 & 黑外套（实拍图 2 右侧衣柜！）
      addAABB(staticVerts, wx0 + 0.10, 0.38, openZ0 + 0.04, wx0 + 0.22, 1.15, openZ1 - 0.02, [0.88, 0.87, 0.84], 0, 0);
      addAABB(staticVerts, wx0 + 0.24, 0.35, openZ0 + 0.04, wx0 + 0.62, 1.18, openZ1 - 0.02, [0.12, 0.13, 0.16], 0, 0);
      // 上格层板 & 叠放衣物
      addAABB(staticVerts, wx0 + 0.04, 1.22, openZ0, wx1 - 0.04, 1.26, openZ1, COL_CAB, 0, 0);
    } else {
      // 其他室友标准米黄双门衣柜
      addAABB(staticVerts, wx0, 0, zMin, wx1, 1.80, zMax, COL_CAB, 0, 0);
      const doorZ0 = side < 0 ? zAisle - 0.02 : zAisle - 0.01;
      addAABB(staticVerts, wx0 + 0.04, 0.05, doorZ0, wx1 - 0.04, 0.86, doorZ0 + 0.03, COL_CREAM, 0, 0);
      addAABB(staticVerts, wx0 + 0.04, 0.90, doorZ0, wx1 - 0.04, 1.76, doorZ0 + 0.03, COL_CREAM, 0, 0);
      addAABB(staticVerts, wx1 - 0.14, 1.22, doorZ0 + (side < 0 ? 0.03 : -0.02), wx1 - 0.11, 1.34, doorZ0 + (side < 0 ? 0.05 : 0.0), COL_HANDLE, 0, 0);
    }

    // 书桌桌面 (y = 0.74) + 上方书架 (y = 1.36..1.76) + 侧边双层书格
    addAABB(staticVerts, dx0, 0.72, zMin, dx1, 0.77, zMax, COL_OAK, 0, 0);
    // 书架顶板/底板（靠墙深度 0.30m）
    const shZ0 = side < 0 ? zWall : zWall - 0.30;
    const shZ1 = side < 0 ? zWall + 0.30 : zWall;
    addAABB(staticVerts, dx0, 1.36, shZ0, dx1, 1.40, shZ1, COL_CAB, 0, 0);
    addAABB(staticVerts, dx0, 1.74, shZ0, dx1, 1.78, shZ1, COL_CAB, 0, 0);
    // 侧边立式书架格（在远离衣柜的那一侧，还原实拍图 2 & 3！）
    const bkX0 = wardrobeOnLowX ? dx1 - 0.32 : dx0;
    const bkX1 = wardrobeOnLowX ? dx1 : dx0 + 0.32;
    addAABB(staticVerts, bkX0, 0.77, shZ0, bkX0 + 0.03, 1.76, shZ1, COL_CAB, 0, 0);
    addAABB(staticVerts, bkX0, 1.08, shZ0, bkX1, 1.11, shZ1, COL_CAB, 0, 0);

    // 白色网孔宿舍椅（放在过道书桌前）
    const chairX = (dx0 + dx1) * 0.5;
    const chairZ = zAisle + dirIn * 0.30;
    addAABB(staticVerts, chairX - 0.21, 0.43, chairZ - 0.20, chairX + 0.21, 0.47, chairZ + 0.20, COL_CHAIR, 0, 0);
    addAABB(staticVerts, chairX - 0.20, 0.47, chairZ + dirIn * 0.17, chairX + 0.20, 0.84, chairZ + dirIn * 0.21, COL_CHAIR, 0, 0);
    for (const cx of [-0.18, 0.16]) for (const cz of [-0.16, 0.14]) {
      addAABB(staticVerts, chairX + cx, 0, chairZ + cz, chairX + cx + 0.03, 0.43, chairZ + cz + 0.03, COL_FRAME, 0, 0);
    }

    // 整个床位底座碰撞体
    wallColliders.push({ x0: x0 - 0.02, z0: zMin - 0.02, x1: x1 + 0.02, z1: zMax + 0.02 });

    // ============ 作者 ljl 的专属床位细节（1:1 还原实拍图 2！） ============
    if (isLjl) {
      const deskMidX = (dx0 + bkX0) * 0.5; // 笔记本居中位置
      const deskBackZ = side < 0 ? zWall + 0.32 : zWall - 0.32;
      // 1) 黑色散热支架 + 笔记本电脑 + 深蓝代码/开发发光屏
      addAABB(staticVerts, deskMidX - 0.22, 0.77, deskBackZ - 0.12, deskMidX + 0.22, 0.84, deskBackZ + 0.12, [0.14, 0.15, 0.18], 0, 0);
      addAABB(staticVerts, deskMidX - 0.20, 0.84, deskBackZ - 0.10, deskMidX + 0.20, 0.86, deskBackZ + 0.10, [0.24, 0.26, 0.30], 0, 0);
      // 竖起屏幕
      const scrZ0 = side < 0 ? deskBackZ - 0.10 : deskBackZ + 0.08;
      addAABB(staticVerts, deskMidX - 0.20, 0.86, scrZ0, deskMidX + 0.20, 1.14, scrZ0 + 0.025, [0.12, 0.14, 0.18], 0, 0);
      addAABB(staticVerts, deskMidX - 0.18, 0.88, scrZ0 + dirIn * 0.02, deskMidX + 0.18, 1.12, scrZ0 + dirIn * 0.03, [0.16, 0.48, 0.78], 5, 0.95);
      // 2) 书桌上方白色护眼灯条（实拍图 2 炫亮白光条！）
      addAABB(staticVerts, deskMidX - 0.26, 1.32, shZ0 + 0.08, deskMidX + 0.26, 1.36, shZ0 + 0.14, [0.96, 0.99, 1.0], 5, 1.25);
      // 3) 侧边书架满满的彩色教材书本（实拍图 2 左侧书架！）
      const bookCols = [[0.18, 0.36, 0.68], [0.76, 0.22, 0.20], [0.22, 0.56, 0.34], [0.85, 0.68, 0.22], [0.30, 0.34, 0.42]];
      for (let bi = 0; bi < 5; bi++) {
        const bx = bkX0 + 0.05 + bi * 0.048;
        addAABB(staticVerts, bx, 1.11, shZ0 + 0.03, bx + 0.038, 1.34, shZ1 - 0.04, bookCols[bi], 0, 0);
        addAABB(staticVerts, bx, 1.40, shZ0 + 0.03, bx + 0.038, 1.65, shZ1 - 0.04, bookCols[(bi + 2) % 5], 0, 0);
      }
      // 4) 垂挂小红旗（实拍图 2 上铺沿挂着的小国旗 & 红条幅！）
      const flagZ = zAisle + dirIn * 0.03;
      addAABB(staticVerts, dx0 + 0.06, 1.52, flagZ - 0.01, dx0 + 0.34, 1.78, flagZ + 0.01, [0.88, 0.12, 0.10], 0, 0);
      addAABB(staticVerts, dx0 + 0.09, 1.67, flagZ + dirIn * 0.012, dx0 + 0.16, 1.74, flagZ + dirIn * 0.016, [0.98, 0.84, 0.18], 5, 0.5);
      addAABB(staticVerts, bkX0 - 0.12, 1.56, flagZ - 0.01, bkX0 + 0.08, 1.78, flagZ + 0.01, [0.84, 0.14, 0.14], 0, 0);
      // 5) 桌面黄绿色茶饮料瓶
      addAABB(staticVerts, dx0 + 0.14, 0.77, zAisle - dirIn * 0.24, dx0 + 0.20, 0.98, zAisle - dirIn * 0.18, [0.76, 0.88, 0.22], 0, 0);
      // 6) 桌下黄色收纳筐 + 黑色行李箱 + 地上大快递纸箱（实拍图 2 底部！）
      addAABB(staticVerts, dx0 + 0.10, 0.18, zMin + 0.15, dx0 + 0.56, 0.36, zMax - 0.15, [0.92, 0.78, 0.18], 0, 0);
      addAABB(staticVerts, dx0 + 0.12, 0.0, zMin + 0.16, dx0 + 0.54, 0.18, zMax - 0.16, [0.16, 0.17, 0.20], 0, 0);
      // 右前地板棕色快递箱
      addAABB(staticVerts, wx0 + 0.08, 0.0, zAisle + dirIn * 0.04, wx0 + 0.54, 0.28, zAisle + dirIn * 0.40, [0.68, 0.50, 0.30], 0, 0);
      // 7) 左侧白色三层零食小推车（实拍图 2 左前景！）
      const trX0 = x1 - 0.24, trX1 = x1 + 0.02;
      const trZ0 = zAisle + dirIn * 0.06, trZ1 = zAisle + dirIn * 0.44;
      const tMinZ = Math.min(trZ0, trZ1), tMaxZ = Math.max(trZ0, trZ1);
      for (const ly of [0.16, 0.44, 0.72]) {
        addAABB(staticVerts, trX0, ly, tMinZ, trX1, ly + 0.06, tMaxZ, [0.93, 0.94, 0.95], 0, 0);
      }
      for (const tx of [trX0, trX1 - 0.025]) for (const tz of [tMinZ, tMaxZ - 0.025]) {
        addAABB(staticVerts, tx, 0.04, tz, tx + 0.025, 0.82, tz + 0.025, [0.88, 0.90, 0.92], 0, 0);
      }
      // 小推车顶层小零食盒 & 蓝色喷雾罐
      addAABB(staticVerts, trX0 + 0.04, 0.78, tMinZ + 0.05, trX0 + 0.12, 0.96, tMinZ + 0.13, [0.14, 0.40, 0.78], 0, 0);
      addAABB(staticVerts, trX0 + 0.06, 0.78, tMaxZ - 0.18, trX1 - 0.04, 0.88, tMaxZ - 0.05, [0.92, 0.74, 0.76], 0, 0);
    }
  }

  // 中间对称步梯柜（实拍图 3 & 4：三层带抽屉木踏板楼梯，连接左右两张上铺！）
  function addDormStaircase(x0, x1, side) {
    const zWall = side < 0 ? -11.65 : -7.35;
    const zAisle = side < 0 ? -10.70 : -8.30;
    const zMin = Math.min(zWall, zAisle), zMax = Math.max(zWall, zAisle);
    const steps = 4;
    const depth = (zMax - zMin) / steps;
    for (let s = 0; s < steps; s++) {
      // 从过道往墙方向逐级升高
      const h = (s + 1) * 0.44;
      const sz0 = side < 0 ? (zAisle - (s + 1) * depth) : (zAisle + s * depth);
      const sz1 = sz0 + depth;
      addAABB(staticVerts, x0, 0, sz0, x1, h - 0.03, sz1, COL_CAB, 0, 0);
      addAABB(staticVerts, x0 - 0.01, h - 0.03, sz0, x1 + 0.01, h, sz1, COL_OAK, 0, 0);
    }
    wallColliders.push({ x0: x0 - 0.02, z0: zMin - 0.02, x1: x1 + 0.02, z1: zMax + 0.02 });
  }

  // 放置 4 张上床下桌 + 2 座中间步梯柜（靠阳台右侧 = 作者 ljl 的床位！）
  addDormBunkUnit(1.55, 3.65, -1, false, false); // 左前（靠门左）
  addDormStaircase(3.65, 4.45, -1);              // 左侧中间步梯柜
  addDormBunkUnit(4.45, 6.55, -1, true, false);  // 左后（靠阳台左）

  addDormBunkUnit(1.55, 3.65, 1, false, false);  // 右前（靠门右）
  addDormStaircase(3.65, 4.45, 1);               // 右侧中间步梯柜
  addDormBunkUnit(4.45, 6.55, 1, true, true);    // 右后（靠阳台右 = 作者 ljl 床位！）

  // 416 室内铭牌挂在入口门上方内侧
  addInteriorSign(1.45, 2.68, -9.50, 1.12, 0.38, 1, 0, 'dorm_416_wall', 0.42);

  /* --- 2g-2. 416 像素画合照装裱上墙（独立 NEAREST 纹理，进门一眼看到，走近像素清晰锐利！） --- */
  // 装裱在阳台隔断墙右侧画墙上 (x = 6.63, z = -8.52, y = 1.66，面向 -X 朝向寝室过道！)
  const photoCX = 6.61, photoCY = 1.66, photoCZ = -8.52;
  const photoW = 1.16, photoH = 0.65;
  // 深胡桃木相框（背板 + 四边框）
  addAABB(staticVerts, photoCX + 0.005, photoCY - photoH * 0.5 - 0.045, photoCZ - photoW * 0.5 - 0.045, photoCX + 0.04, photoCY + photoH * 0.5 + 0.045, photoCZ + photoW * 0.5 + 0.045, [0.24, 0.15, 0.09], 0, 0);
  // 米白内衬画卡
  addAABB(staticVerts, photoCX + 0.001, photoCY - photoH * 0.5 - 0.015, photoCZ - photoW * 0.5 - 0.015, photoCX + 0.01, photoCY + photoH * 0.5 + 0.015, photoCZ + photoW * 0.5 + 0.015, [0.94, 0.92, 0.88], 0, 0);

  // 像素画独立四边形顶点缓冲（与 SIGN_VS/SIGN_FS 9-float 布局完全一致：pos3, nrm3, uv2, em1）
  const photoVerts = [];
  (function buildPhotoQuad() {
    const nx = -1, nz = 0; // 面向 -X（朝走廊/寝室过道）
    const rx = 0, rz = 1;  // (-N) × Up = (1,0,0) × (0,1,0) = (0,0,1)
    const hw = photoW * 0.5, hh = photoH * 0.5, em = 0.42;
    const p0 = [photoCX - 0.004, photoCY - hh, photoCZ - rz * hw];
    const p1 = [photoCX - 0.004, photoCY - hh, photoCZ + rz * hw];
    const p2 = [photoCX - 0.004, photoCY + hh, photoCZ + rz * hw];
    const p3 = [photoCX - 0.004, photoCY + hh, photoCZ - rz * hw];
    const pushV = (p, u, v) => photoVerts.push(p[0], p[1], p[2], nx, 0, nz, u, v, em);
    pushV(p0, 0, 1); pushV(p1, 1, 1); pushV(p2, 1, 0);
    pushV(p0, 0, 1); pushV(p2, 1, 0); pushV(p3, 0, 0);
  })();
  const photoBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, photoBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(photoVerts), gl.STATIC_DRAW);
  const photoCount = photoVerts.length / 9;

  // 异步加载像素画合照纹理（使用 NEAREST 过滤保持像素方块 100% 锐利！）
  const photoTex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, photoTex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([40, 34, 30, 255]));
  const photoImg = new Image();
  photoImg.onload = () => {
    gl.bindTexture(gl.TEXTURE_2D, photoTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, photoImg);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  };
  photoImg.src = 'data/photos/dorm416_pixel_group.png?v=20261201f';

  /* ================================================================
     2h. 41#-42#（大房间）—— 宽敞留白空间（不布满，保留开阔感）
     ================================================================ */
  addAABB(staticVerts, -1.46, 0, -11.47, -1.20, 2.48, -11.35, COL_WOOD_FRAME, 0, 0);
  addAABB(staticVerts, -1.46, 0, -9.85, -1.20, 2.48, -9.73, COL_WOOD_FRAME, 0, 0);
  addAABB(staticVerts, -1.46, 2.25, -11.47, -1.20, 2.48, -9.73, COL_WOOD_FRAME, 0, 0);
  addInteriorSign(-1.188, 2.365, -10.60, 0.46, 0.19, 1, 0, 'dorm_4142', 0.28);

  addAABB(staticVerts, -11.35, -0.15, -16.7, -1.25, 0.0, -5.3, COL_FLOOR_4142, 8, 0);
  addAABB(staticVerts, -11.35, H_BIG, -16.7, -1.25, H_BIG + 0.15, -5.3, [0.86, 0.88, 0.90], 0, 0);
  const COL_WALL_BIG = [0.87, 0.89, 0.91];
  addWall(-11.43, 0, -16.7, -11.25, H_BIG, -5.3, COL_WALL_BIG, true, true);
  addWall(-11.35, 0, -16.78, -1.40, H_BIG, -16.6, COL_WALL_BIG, true, true);
  addWall(-11.35, 0, -5.4, -1.40, H_BIG, -5.22, COL_WALL_BIG, true, true);
  addWall(-1.43, H_CORR, -16.6, -1.25, H_BIG, -5.4, COL_WALL_BIG, false, false);

  addAABB(staticVerts, -11.25, H_BIG - 0.22, -13.2, -1.43, H_BIG, -12.9, [0.78, 0.80, 0.83], 0, 0);
  addAABB(staticVerts, -11.25, H_BIG - 0.22, -8.9, -1.43, H_BIG, -8.6, [0.78, 0.80, 0.83], 0, 0);
  for (const [px, pz] of [[-6.4, -13.05], [-6.4, -8.75]]) {
    addAABB(staticVerts, px - 0.22, 0, pz - 0.22, px + 0.22, H_BIG, pz + 0.22, [0.80, 0.82, 0.85], 0, 0);
    wallColliders.push({ x0: px - 0.24, z0: pz - 0.24, x1: px + 0.24, z1: pz + 0.24 });
  }
  for (const lx of [-3.9, -8.8]) {
    for (const lz of [-7.1, -11.0, -14.8]) {
      addAABB(staticVerts, lx - 0.55, H_BIG - 0.05, lz - 0.28, lx + 0.55, H_BIG, lz + 0.28, [0.94, 0.97, 1.0], 5, 0.98);
    }
  }
  for (const wz of [-8.0, -13.4]) {
    addAABB(staticVerts, -11.27, 0.85, wz - 1.5, -11.20, 2.65, wz + 1.5, [0.28, 0.32, 0.36], 0, 0);
    addAABB(staticVerts, -11.23, 0.93, wz - 1.42, -11.18, 2.57, wz + 1.42, [0.11, 0.19, 0.31], 5, 0.32);
  }
  addInteriorSign(-11.20, 2.56, -10.70, 1.65, 0.52, 1, 0, 'dorm_4142_wall', 0.45);

  /* --- 2h-2. 41#-42# 大房间像素画廊（13 幅实拍像素画 + 4 个预留空画框，按真实比例装裱！） --- */
  const galleryVerts = [];
  const galleryItems = []; // { x, z, prompt, msg }

  function addGalleryFrame(cx, cy, cz, w, h, nx, nz, uv, title, isReserved) {
    const rx = nz, rz = -nx; // 面向法线时的右侧单位向量
    // 深胡桃木画框 + 米白内衬画卡（沿法线方向薄出 0.04m）
    addOrientedBox(staticVerts, cx + nx * 0.018, cy - h * 0.5 - 0.05, cz + nz * 0.018, w + 0.10, h + 0.10, 0.036, rx, rz, nx, nz, [0.22, 0.14, 0.09], 0, 0);
    addOrientedBox(staticVerts, cx + nx * 0.034, cy - h * 0.5 - 0.018, cz + nz * 0.034, w + 0.036, h + 0.036, 0.010, rx, rz, nx, nz, isReserved ? [0.20, 0.23, 0.27] : [0.94, 0.92, 0.88], 0, 0);
    // 顶部展厅射灯小灯条（画廊质感）
    addOrientedBox(staticVerts, cx + nx * 0.08, cy + h * 0.5 + 0.10, cz + nz * 0.08, Math.min(0.46, w * 0.45), 0.035, 0.06, rx, rz, nx, nz, [0.18, 0.19, 0.21], 0, 0);
    addOrientedBox(staticVerts, cx + nx * 0.08, cy + h * 0.5 + 0.09, cz + nz * 0.08, Math.min(0.38, w * 0.36), 0.018, 0.04, rx, rz, nx, nz, isReserved ? [0.55, 0.68, 0.82] : [1.0, 0.92, 0.74], 5, isReserved ? 0.45 : 0.85);

    if (isReserved) {
      // 预留空画框内的极简虚线框/十字标记（提示这里留给后续加图）
      addOrientedBox(staticVerts, cx + nx * 0.042, cy - 0.015, cz + nz * 0.042, 0.22, 0.03, 0.008, rx, rz, nx, nz, [0.52, 0.62, 0.72], 5, 0.35);
      addOrientedBox(staticVerts, cx + nx * 0.042, cy - 0.11, cz + nz * 0.042, 0.03, 0.22, 0.008, rx, rz, nx, nz, [0.52, 0.62, 0.72], 5, 0.35);
    } else if (uv) {
      const hw = w * 0.5, hh = h * 0.5, em = 0.38;
      const off = 0.044;
      const bx = cx + nx * off, bz = cz + nz * off;
      const p0 = [bx - rx * hw, cy - hh, bz - rz * hw];
      const p1 = [bx + rx * hw, cy - hh, bz + rz * hw];
      const p2 = [bx + rx * hw, cy + hh, bz + rz * hw];
      const p3 = [bx - rx * hw, cy + hh, bz - rz * hw];
      const pushV = (p, u, v) => galleryVerts.push(p[0], p[1], p[2], nx, 0, nz, u, v, em);
      pushV(p0, uv[0], uv[3]); pushV(p1, uv[2], uv[3]); pushV(p2, uv[2], uv[1]);
      pushV(p0, uv[0], uv[3]); pushV(p2, uv[2], uv[1]); pushV(p3, uv[0], uv[1]);
    }

    galleryItems.push({
      x: cx + nx * 0.95,
      z: cz + nz * 0.95,
      prompt: isReserved ? ('按 [E] 查看 ' + title) : ('按 [E] 欣赏像素画：' + title),
      msg: isReserved
        ? ('🖼️ ' + title + ' — 已预留好画框与射灯，随时可以继续放新照片！')
        : ('🖼️ 「' + title + '」— 41#-42# 青春像素画廊珍藏')
    });
  }

  // 17 幅去重实拍像素画（精确对应 5x4 图集 data/photos/dorm4142_gallery_atlas.png 的 UV 与自然宽高比）
  const GALLERY_DATA = [
    // 北墙 z = -16.60, 朝向 +Z (5 幅)
    { cx: -9.85, cy: 1.62, cz: -16.60, w: 1.56, h: 0.88, nx: 0, nz: 1, uv: [0.00293, 0.044922, 0.196289, 0.153809], title: '阳台深夜聚会（牙刷名场面）' },
    { cx: -8.05, cy: 1.62, cz: -16.60, w: 1.18, h: 1.18, nx: 0, nz: 1, uv: [0.202148, 0.00293, 0.395508, 0.196289], title: '夜宵大排档烤鱼干杯 #1' },
    { cx: -6.30, cy: 1.62, cz: -16.60, w: 1.18, h: 1.18, nx: 0, nz: 1, uv: [0.401367, 0.00293, 0.594727, 0.196289], title: '夜宵四人组经典合影' },
    { cx: -4.55, cy: 1.62, cz: -16.60, w: 1.18, h: 1.18, nx: 0, nz: 1, uv: [0.600586, 0.00293, 0.793945, 0.196289], title: '夜宵大排档烤鱼干杯 #2' },
    { cx: -2.75, cy: 1.62, cz: -16.60, w: 1.50, h: 0.89, nx: 0, nz: 1, uv: [0.799805, 0.041992, 0.993164, 0.157227], title: '深夜六人连麦 + 植物大战僵尸' },
    // 南墙 z = -5.40, 朝向 -Z (5 幅)
    { cx: -2.75, cy: 1.62, cz: -5.40, w: 0.86, h: 1.32, nx: 0, nz: -1, uv: [0.036133, 0.202148, 0.162598, 0.395508], title: '绿茵操场躺平双人照' },
    { cx: -4.50, cy: 1.62, cz: -5.40, w: 1.18, h: 1.18, nx: 0, nz: -1, uv: [0.202148, 0.202148, 0.395508, 0.395508], title: '二岭路漫步 · 汗湿小翅膀比心' },
    { cx: -6.30, cy: 1.62, cz: -5.40, w: 1.18, h: 1.18, nx: 0, nz: -1, uv: [0.401367, 0.202148, 0.594727, 0.395508], title: '卫生间偷拍整活名场面' },
    { cx: -8.10, cy: 1.62, cz: -5.40, w: 1.18, h: 1.18, nx: 0, nz: -1, uv: [0.600586, 0.202148, 0.793945, 0.395508], title: '五人俯拍眼镜天团' },
    { cx: -9.85, cy: 1.62, cz: -5.40, w: 1.18, h: 1.18, nx: 0, nz: -1, uv: [0.799805, 0.202148, 0.993164, 0.395508], title: '古鲁特烤肉干饭局' },
    // 东墙北段 x = -1.43, 朝向 -X (3 幅)
    { cx: -1.43, cy: 1.62, cz: -15.35, w: 0.76, h: 1.35, nx: -1, nz: 0, uv: [0.04541, 0.401367, 0.153809, 0.594727], title: '阳台草帽瑜伽垫午睡' },
    { cx: -1.43, cy: 1.62, cz: -13.78, w: 1.14, h: 1.14, nx: -1, nz: 0, uv: [0.202148, 0.401367, 0.395508, 0.594727], title: '户外大口啃骨头大餐' },
    { cx: -1.43, cy: 1.62, cz: -12.18, w: 0.96, h: 1.28, nx: -1, nz: 0, uv: [0.425293, 0.401367, 0.570312, 0.594727], title: '经典眯眼微笑特写' },
    // 东墙南段 x = -1.43, 朝向 -X (新补 2 幅)
    { cx: -1.43, cy: 1.62, cz: -8.50, w: 1.18, h: 1.18, nx: -1, nz: 0, uv: [0.600586, 0.401367, 0.793945, 0.594727], title: '寝室围桌三国杀桌游之夜' },
    { cx: -1.43, cy: 1.62, cz: -6.75, w: 1.44, h: 1.08, nx: -1, nz: 0, uv: [0.799805, 0.424805, 0.993164, 0.570801], title: '八人抱臂排排站校园大合照' },
    // 西墙铭牌下方与北角 x = -11.25, 朝向 +X (3 幅)
    { cx: -11.25, cy: 1.48, cz: -11.28, w: 1.06, h: 0.80, nx: 1, nz: 0, uv: [0.00293, 0.624512, 0.196289, 0.769531], title: '银渐层霸气猫砂盆大喵' },
    { cx: -11.25, cy: 1.48, cz: -10.12, w: 0.82, h: 1.10, nx: 1, nz: 0, uv: [0.226074, 0.600586, 0.371094, 0.793945], title: '草帽单肩黑背心西部硬汉' },
    { cx: -11.25, cy: 1.62, cz: -15.75, w: 0.94, h: 1.25, nx: 1, nz: 0, uv: [0.425293, 0.600586, 0.570312, 0.793945], title: '大排档烤鱼兄弟借火 · 2026.11.21' },
    // 中央展厅中岛背面 x = -6.56, 朝向 -X（并排两幅独立大画框！）
    { cx: -6.56, cy: 1.56, cz: -11.78, w: 1.48, h: 1.48, nx: -1, nz: 0, uv: [0.600586, 0.600586, 0.793945, 0.793945], title: '深夜皮卡高举双臂狂欢名场面' },
    { cx: -6.56, cy: 1.56, cz: -9.98, w: 1.14, h: 1.52, nx: -1, nz: 0, uv: [0.824219, 0.600586, 0.968750, 0.793945], title: '冬夜白卫衣与毛领帽兄弟自拍' }
  ];
  for (const g of GALLERY_DATA) {
    addGalleryFrame(g.cx, g.cy, g.cz, g.w, g.h, g.nx, g.nz, g.uv, g.title, false);
  }

  const galleryBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, galleryBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(galleryVerts), gl.STATIC_DRAW);
  const galleryCount = galleryVerts.length / 9;

  const galleryTex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, galleryTex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([36, 32, 28, 255]));
  const galleryImg = new Image();
  galleryImg.onload = () => {
    gl.bindTexture(gl.TEXTURE_2D, galleryTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, galleryImg);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  };
  galleryImg.src = 'data/photos/dorm4142_gallery_atlas.png?v=20261201j';

  /* --- 2h-3. 41#-42# 中央展厅中岛大表框：「你的恨海情天根本影响不了我的意气风发」 --- */
  // 立于大房间中央两根立柱之间 (x = -6.4, z ∈ [-12.83, -8.97])，面向 +X，一推门正对视线！
  const heroX = -6.40, heroZ = -10.90;
  // 中岛深灰展墙底座 + 墙体 + 碰撞体
  addAABB(staticVerts, heroX - 0.16, 0.0, -12.83, heroX + 0.16, 2.72, -8.97, [0.22, 0.24, 0.27], 0, 0);
  addAABB(staticVerts, heroX - 0.18, 0.0, -12.85, heroX + 0.18, 0.12, -8.95, [0.14, 0.15, 0.17], 0, 0);
  wallColliders.push({ x0: heroX - 0.22, z0: -12.88, x1: heroX + 0.22, z1: -8.92 });
  // 巨幅胡桃木大表框 (3.20m × 1.76m，面向 +X) + 顶部双排暖金射灯
  const heroW = 3.20, heroH = 1.76, heroCY = 1.56;
  const heroFaceX = heroX + 0.16;
  addAABB(staticVerts, heroFaceX, heroCY - heroH * 0.5 - 0.07, heroZ - heroW * 0.5 - 0.07, heroFaceX + 0.05, heroCY + heroH * 0.5 + 0.07, heroZ + heroW * 0.5 + 0.07, [0.24, 0.15, 0.08], 0, 0);
  for (const lz of [heroZ - 0.85, heroZ + 0.85]) {
    addAABB(staticVerts, heroFaceX + 0.04, heroCY + heroH * 0.5 + 0.12, lz - 0.36, heroFaceX + 0.16, heroCY + heroH * 0.5 + 0.17, lz + 0.36, [0.16, 0.17, 0.19], 0, 0);
    addAABB(staticVerts, heroFaceX + 0.06, heroCY + heroH * 0.5 + 0.10, lz - 0.30, heroFaceX + 0.14, heroCY + heroH * 0.5 + 0.12, lz + 0.30, [1.0, 0.90, 0.68], 5, 1.0);
  }
  const heroVerts = [];
  (function buildHeroQuad() {
    // 法线 +X => 观众面朝 -X => 右侧向量 = (0, 0, -1)
    const nx = 1, nz = 0, rx = 0, rz = -1;
    const hw = heroW * 0.5, hh = heroH * 0.5, em = 0.45;
    const bx = heroFaceX + 0.056;
    const p0 = [bx, heroCY - hh, heroZ - rz * hw];
    const p1 = [bx, heroCY - hh, heroZ + rz * hw];
    const p2 = [bx, heroCY + hh, heroZ + rz * hw];
    const p3 = [bx, heroCY + hh, heroZ - rz * hw];
    const pushV = (p, u, v) => heroVerts.push(p[0], p[1], p[2], nx, 0, nz, u, v, em);
    pushV(p0, 0, 1); pushV(p1, 1, 1); pushV(p2, 1, 0);
    pushV(p0, 0, 1); pushV(p2, 1, 0); pushV(p3, 0, 0);
  })();
  const heroBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, heroBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(heroVerts), gl.STATIC_DRAW);
  const heroCount = heroVerts.length / 9;

  const heroTex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, heroTex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([22, 20, 20, 255]));
  const heroImg = new Image();
  heroImg.onload = () => {
    gl.bindTexture(gl.TEXTURE_2D, heroTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, heroImg);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  };
  heroImg.src = 'data/photos/dorm4142_hero_frame.png?v=20261201h';

  galleryItems.push({
    x: heroFaceX + 1.35,
    z: heroZ,
    prompt: '按 [E] 瞻仰镇馆大表框 ✨',
    msg: '✨「你的恨海情天根本影响不了我的意气风发」'
  });

  /* --- 2i. 上传室内静态几何 & 室内牌匾缓冲 --- */
  const staticBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, staticBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(staticVerts), gl.STATIC_DRAW);
  const staticCount = staticVerts.length / STRIDE;

  const signBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, signBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(signVerts), gl.STATIC_DRAW);
  const signCount = signVerts.length / 9;

  const dynBuf = gl.createBuffer();

  /* ================================================================
     3. 可交互开关木门（416 作者窝 & 41#-42# 大房间）
     ================================================================ */
  const doors = [
    {
      id: '416',
      name: '416（作者窝）',
      hx: 1.32, hz: -8.97,
      width: 1.06, height: 2.13, thick: 0.055,
      closedAngle: -Math.PI * 0.5,
      openAngle: -Math.PI * 0.5 + 1.58,
      curAngle: -Math.PI * 0.5 + 0.32,
      isOpen: false,
      triggerX: 1.25, triggerZ: -9.50,
      blockBox: { x0: 1.20, z0: -10.05, x1: 1.46, z1: -8.95 }
    },
    {
      id: '4142',
      name: '41#-42#（大房间）',
      hx: -1.32, hz: -9.87,
      width: 1.46, height: 2.23, thick: 0.06,
      closedAngle: -Math.PI * 0.5,
      openAngle: -Math.PI * 0.5 - 1.58,
      curAngle: -Math.PI * 0.5 - 0.24,
      isOpen: false,
      triggerX: -1.25, triggerZ: -10.60,
      blockBox: { x0: -1.46, z0: -11.35, x1: -1.20, z1: -9.85 }
    }
  ];

  function updateDoors(dt) {
    for (const d of doors) {
      const target = d.isOpen ? d.openAngle : (d.id === '416' ? d.closedAngle + 0.32 : d.closedAngle - 0.24);
      d.curAngle += (target - d.curAngle) * Math.min(1, dt * 7.5);
    }
  }

  function buildDynamicBuffer() {
    const dv = [];
    for (const d of doors) {
      addHingedDoor(dv, d.hx, 0.01, d.hz, d.width, d.height, d.thick, d.curAngle, COL_WOOD_DOOR, COL_HANDLE);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, dynBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(dv), gl.DYNAMIC_DRAW);
    return dv.length / STRIDE;
  }

  /* ================================================================
     4. 室内碰撞解析
     ================================================================ */
  function resolveInterior(x, z, radius) {
    const R = radius || 0.34;
    const boxes = wallColliders.slice();
    for (const d of doors) {
      if (!d.isOpen) boxes.push(d.blockBox);
    }
    for (let iter = 0; iter < 5; iter++) {
      let moved = false;
      for (let i = 0; i < boxes.length; i++) {
        const b = boxes[i];
        const cx = x < b.x0 ? b.x0 : (x > b.x1 ? b.x1 : x);
        const cz = z < b.z0 ? b.z0 : (z > b.z1 ? b.z1 : z);
        const dx = x - cx, dz = z - cz;
        const d2 = dx * dx + dz * dz;
        if (d2 < R * R) {
          if (d2 > 1e-8) {
            const dist = Math.sqrt(d2);
            x += (dx / dist) * (R - dist);
            z += (dz / dist) * (R - dist);
          } else {
            const dl = Math.abs(x - b.x0), dr = Math.abs(b.x1 - x);
            const dt = Math.abs(z - b.z0), db = Math.abs(b.z1 - z);
            const m = Math.min(dl, dr, dt, db);
            if (m === dl) x = b.x0 - R;
            else if (m === dr) x = b.x1 + R;
            else if (m === dt) z = b.z0 - R;
            else z = b.z1 + R;
          }
          moved = true;
        }
      }
      if (!moved) break;
    }
    return [x, z];
  }

  /* ================================================================
     5. 室内位置判断 & 互动查询
     ================================================================ */
  function getZoneName(x, z) {
    if (x > 6.65) return '四岭十栋 4F · 416 阳台';
    if (x > 1.35) return '四岭十栋 4F · 416（作者窝）';
    if (x < -1.35) return '四岭十栋 4F · 41#-42# 大房间';
    return '四岭十栋 4F · 秘密走廊';
  }

  function isNearOutdoorEntry(x, z) {
    return Math.hypot(x - entryInfo.x, z - entryInfo.z) < 2.6;
  }

  function findInteriorInteract(x, z) {
    if (Math.hypot(x - 0, z - 0.85) < 1.95) {
      return { type: 'exit', prompt: '按 [E] 离开 4F 秘道，返回四岭十栋后面' };
    }
    for (const d of doors) {
      if (Math.hypot(x - d.triggerX, z - d.triggerZ) < 1.85) {
        return {
          type: 'door',
          door: d,
          prompt: d.isOpen ? ('按 [E] 关上 ' + d.name + ' 的门') : ('按 [E] 推开门进入 ' + d.name)
        };
      }
    }
    // 416 像素画合照互动
    if (Math.hypot(x - 5.95, z - photoCZ) < 1.55) {
      return {
        type: 'easter',
        prompt: '按 [E] 欣赏 416 寝室合照像素画 📸',
        msg: '📸 416 寝室合照（2024.06.02 23:10）— 四岭十栋最珍贵的青春像素画！'
      };
    }
    // 作者 ljl 的床位互动（靠阳台右侧床位）
    if (Math.hypot(x - 5.55, z - (-8.65)) < 1.45) {
      return {
        type: 'easter',
        prompt: '按 [E] 查看作者 ljl 的床位 💻',
        msg: '💻 这里是作者 ljl 的床位！相思湖学院 online 就是在这张书桌上敲出来的 ✨'
      };
    }
    // 41#-42# 像素画廊互动（走近任意画作或预留画位按 E）
    if (x < -1.35) {
      let bestG = null, bestD = 1.65;
      for (const gi of galleryItems) {
        const d = Math.hypot(x - gi.x, z - gi.z);
        if (d < bestD) { bestD = d; bestG = gi; }
      }
      if (bestG) {
        return { type: 'easter', prompt: bestG.prompt, msg: bestG.msg };
      }
    }
    for (const ld of lockedDoors) {
      if (Math.hypot(x - ld.x, z - ld.z) < 1.45) {
        return { type: 'locked', door: ld, prompt: '按 [E] 敲敲 ' + ld.roomNum + ' 的门' };
      }
    }
    return null;
  }

  return {
    entryInfo,
    spawn: { x: 0, y: 1.68, z: 0.15, yaw: 0, pitch: -0.02 },
    staticBuf,
    staticCount,
    signBuf,
    signCount,
    photoBuf,
    photoCount,
    photoTex,
    galleryBuf,
    galleryCount,
    galleryTex,
    heroBuf,
    heroCount,
    heroTex,
    dynBuf,
    doors,
    updateDoors,
    buildDynamicBuffer,
    resolveInterior,
    getZoneName,
    isNearOutdoorEntry,
    findInteriorInteract
  };
};
