'use strict';
/* 真实 3D 山体地形系统：加载 NASA SRTM 30m 高程网格，提供双线性高度/法线采样、
   高密地形网格 + 无缝远山裙边、以及供阴影着色器使用的 16-bit 高度贴图 */
window.XSH = window.XSH || {};

window.XSH.createTerrain = function (hm, sizeM) {
  const [Wm, Hm] = sizeM;
  const hw = Wm * 0.5, hh = Hm * 0.5;
  const cols = hm ? hm.cols : 2;
  const rows = hm ? hm.rows : 2;
  const heights = hm ? new Float32Array(hm.heights) : new Float32Array([0, 0, 0, 0]);
  const minM = hm ? hm.min_m : 0;
  const maxM = hm ? hm.max_m : 1;
  const baseAsl = hm ? hm.base_asl_m : 122.7;

  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function smoothstep(e0, e1, x) {
    const t = clamp((x - e0) / (e1 - e0), 0, 1);
    return t * t * (3 - 2 * t);
  }

  // 田径场 + 东侧齐平篮球场 + 7级观赛楼梯 + 3m高台观景小道与后排羽毛球场 的真实挖方梯田地形修正
  const ST_CX = 11.46, ST_CZ = -73.32;
  const ST_DX = 0.878, ST_DZ = 0.478;   // 看台指向篮球场/观赛阶梯方向（东南）
  const ST_ZX = -0.478, ST_ZZ = 0.878;  // 跑道直道长轴方向（西南）

  function rawGridHeight(x, z) {
    const u = clamp((x + hw) / Wm, 0, 1);
    const v = clamp((z + hh) / Hm, 0, 1);
    const fx = u * (cols - 1);
    const fy = v * (rows - 1);
    const i0 = Math.min(cols - 2, Math.floor(fx));
    const j0 = Math.min(rows - 2, Math.floor(fy));
    const tx = fx - i0, ty = fy - j0;
    const r0 = j0 * cols, r1 = (j0 + 1) * cols;
    const h0 = heights[r0 + i0] * (1 - tx) + heights[r0 + i0 + 1] * tx;
    const h1 = heights[r1 + i0] * (1 - tx) + heights[r1 + i0 + 1] * tx;
    return h0 * (1 - ty) + h1 * ty;
  }

  const ST_BASE_Y = rawGridHeight(ST_CX, ST_CZ);

  function applyStadiumTerrace(x, z, h) {
    const rx = x - ST_CX, rz = z - ST_CZ;
    const lx = rx * ST_DX + rz * ST_DZ;
    const lz = rx * ST_ZX + rz * ST_ZZ;
    if (lx < -72 || lx > 134 || lz < -108 || lz > 108) return h;
    // 主跑道+足球场长轴完整覆盖南北双半圆弯道(lz = ±81m -> 平场至 ±84m，柔坡至 ±106m，彻底杜绝弯道跑道悬空！)；
    // 东侧篮球场/羽毛球场(lx > 46m)保持 ±54m 过渡至 ±74m，避开二岭2-6/2-7栋
    const tEast = smoothstep(42.0, 50.0, lx);
    const zFlat = 84.0 * (1.0 - tEast) + 54.0 * tEast;
    const zFade = 106.0 * (1.0 - tEast) + 74.0 * tEast;
    let wz = 1.0;
    const absZ = Math.abs(lz);
    if (absZ > zFlat) wz = 1.0 - smoothstep(zFlat, zFade, absZ);
    // 沿东西横截面定义精确标高（球场与高台下方预留 0.45m 净空，确保 13.9m 粗网格永不探出球场！）
    // [-56..+44]: 西侧大看台 + 无缝前广场 + 田径场跑道与足球场 (ST_BASE_Y)
    // [+44..+74.5]: 齐平篮球场下方净空 (ST_BASE_Y - 0.45)
    // [+74.5..+83.5]: 7级观赛大台阶下方平滑爬升 (-0.45 -> +2.55m)
    // [+83.5..+110.0]: 高台观景小道 + 全部6片后排羽毛球场及外侧裕量 (+2.55m)
    let targetY = ST_BASE_Y;
    let wx = 1.0;
    if (lx < -56) {
      wx = smoothstep(-72, -56, lx);
      targetY = ST_BASE_Y;
    } else if (lx <= 44.0) {
      wx = 1.0;
      targetY = ST_BASE_Y;
    } else if (lx <= 74.5) {
      wx = 1.0;
      targetY = ST_BASE_Y - 0.45;
    } else if (lx <= 83.5) {
      wx = 1.0;
      targetY = ST_BASE_Y - 0.45 + ((lx - 74.5) / 9.0) * 3.0;
    } else if (lx <= 110.0) {
      wx = 1.0;
      targetY = ST_BASE_Y + 2.55;
    } else {
      wx = 1.0 - smoothstep(110.0, 134.0, lx);
      targetY = ST_BASE_Y + 2.55;
    }
    const w = wx * wz;
    return h * (1 - w) + targetY * w;
  }

  // 四岭学生宿舍区真实人工平场（磨平山坡建楼，告别半山腰高地基与陡坡台阶！）
  // 覆盖 4-1~4-10 栋、四岭配电房、4岭食堂环岛、两处羽毛球场及全部楼间水泥道路，外围 34m 平顺过渡回自然山体
  const SL_CX = 525.0, SL_CZ = -45.0;
  const SL_UX = 0.866, SL_UZ = -0.500;
  const SL_VX = 0.500, SL_VZ = 0.866;
  const SL_BASE_Y = 10.0;

  function applySilingTerrace(x, z, h) {
    const rx = x - SL_CX, rz = z - SL_CZ;
    const lx = rx * SL_UX + rz * SL_UZ;
    const lz = rx * SL_VX + rz * SL_VZ;
    if (lx < -144 || lx > 176 || lz < -84 || lz > 330) return h;
    const tSouth = smoothstep(50.0, 82.0, lz);
    const xMinFlat = -108.0 * (1.0 - tSouth) + (-88.0) * tSouth;
    const xMaxFlat = 138.0 * (1.0 - tSouth) + 86.0 * tSouth;
    const zMinFlat = -46.0;
    const zMaxFlat = 292.0;
    const fade = 34.0;
    let wx = 1.0;
    if (lx < xMinFlat) wx = smoothstep(xMinFlat - fade, xMinFlat, lx);
    else if (lx > xMaxFlat) wx = 1.0 - smoothstep(xMaxFlat, xMaxFlat + fade, lx);
    let wz = 1.0;
    if (lz < zMinFlat) wz = smoothstep(zMinFlat - fade, zMinFlat, lz);
    else if (lz > zMaxFlat) wz = 1.0 - smoothstep(zMaxFlat, zMaxFlat + fade, lz);
    const w = wx * wz;
    if (w <= 0.0) return h;
    return h * (1.0 - w) + SL_BASE_Y * w;
  }

  // 校园中心绿山峰（位于运动场西侧主路与吉贤北侧沥青路环抱的中央山头，自然温和起伏不挡视野！）
  function applyCentralHillPeak(x, z, h) {
    let add = 0;
    // 主山峰 (-138, -134)：两路环抱核心绿山，自然微抬 +7.5m
    const dx1 = (x - (-138.0)) / 44.0, dz1 = (z - (-134.0)) / 36.0;
    const r1 = dx1 * dx1 + dz1 * dz1;
    if (r1 < 1.0) {
      const t1 = 1.0 - r1;
      add += 7.5 * t1 * t1;
    }
    // 岔口前景小峰 (-88, -144)：自然微抬 +4.5m
    const dx2 = (x - (-88.0)) / 24.0, dz2 = (z - (-144.0)) / 20.0;
    const r2 = dx2 * dx2 + dz2 * dz2;
    if (r2 < 1.0) {
      const t2 = 1.0 - r2;
      add += 4.5 * t2 * t2;
    }
    return h + add;
  }

  // 一号新校门内外 + 迎宾大道平整平场台地（以 d=168 校园主路标高为基准，d=162..336, lat=±42 全部平齐无高台挡墙！）
  const G1_OX = 151.85, G1_OZ = -179.20;
  const G1_NWX = -0.494, G1_NWZ = -0.869;
  const G1_RX = 0.869, G1_RZ = -0.494;
  const GATE1_BASE_Y = rawGridHeight(G1_OX + G1_NWX * 168.0, G1_OZ + G1_NWZ * 168.0);
  function applyGate1Terrace(x, z, h) {
    const rx = x - G1_OX, rz = z - G1_OZ;
    const d = rx * G1_NWX + rz * G1_NWZ;
    const lat = Math.abs(rx * G1_RX + rz * G1_RZ);
    if (d < 146.0 || d > 372.0 || lat > 76.0) return h;
    let wd = 1.0;
    if (d < 162.0) wd = smoothstep(146.0, 162.0, d);
    else if (d > 336.0) wd = 1.0 - smoothstep(336.0, 372.0, d);
    let wl = 1.0;
    if (lat > 42.0) wl = 1.0 - smoothstep(42.0, 76.0, lat);
    const w = wd * wl;
    if (w <= 0.0) return h;
    return h * (1.0 - w) + GATE1_BASE_Y * w;
  }

  // 二教(吉贤)前方「科技楼 + 相院商业街 · 青春商场」超大平场台地（完整覆盖 156m x 84m 整块空地，彻底告别草坡穿模！）
  const JF_CX = -54.0, JF_CZ = -310.0;
  const JF_UX = 0.853, JF_UZ = -0.522;
  const JF_VX = 0.522, JF_VZ = 0.853;
  const JF_BASE_Y = rawGridHeight(-36.0, -264.0) - 0.35;
  function applyJixianFrontTerrace(x, z, h) {
    const rx = x - JF_CX, rz = z - JF_CZ;
    const lx = rx * JF_UX + rz * JF_UZ;
    const lz = rx * JF_VX + rz * JF_VZ;
    if (lx < -104.0 || lx > 96.0 || lz < -62.0 || lz > 60.0) return h;
    let wx = 1.0;
    if (lx < -82.0) wx = smoothstep(-104.0, -82.0, lx);
    else if (lx > 74.0) wx = 1.0 - smoothstep(74.0, 96.0, lx);
    let wz = 1.0;
    if (lz < -42.0) wz = smoothstep(-62.0, -42.0, lz);
    else if (lz > 42.0) wz = 1.0 - smoothstep(42.0, 60.0, lz);
    const w = wx * wz;
    if (w <= 0.0) return h;
    return h * (1.0 - w) + JF_BASE_Y * w;
  }

  // 吉芯/吉思三联蓝绿篮球场与环岛之间平场台地（彻底平整，不再起 5m 高台挡土墙！）
  const JC_CX = -127.0, JC_CZ = 43.0;
  const JC_UX = 0.885, JC_UZ = 0.466;
  const JC_VX = -0.466, JC_VZ = 0.885;
  const JC_BASE_Y = rawGridHeight(-116.0, 22.0);
  function applyJixinCourtTerrace(x, z, h) {
    const rx = x - JC_CX, rz = z - JC_CZ;
    const lx = rx * JC_UX + rz * JC_UZ;
    const lz = rx * JC_VX + rz * JC_VZ;
    if (lx < -44.0 || lx > 44.0 || lz < -34.0 || lz > 32.0) return h;
    let wx = 1.0;
    if (lx < -28.0) wx = smoothstep(-44.0, -28.0, lx);
    else if (lx > 28.0) wx = 1.0 - smoothstep(28.0, 44.0, lx);
    let wz = 1.0;
    if (lz < -18.0) wz = smoothstep(-34.0, -18.0, lz);
    else if (lz > 15.0) wz = 1.0 - smoothstep(15.0, 32.0, lz);
    const w = wx * wz;
    if (w <= 0.0) return h;
    return h * (1.0 - w) + JC_BASE_Y * w;
  }

  // 二岭学生宿舍区（2-1~2-7栋 + 2号食堂）整体人工平场：与门前主路完美同高齐平（ST_BASE_Y - 1.5），彻底消除高坡与陡坡引桥！（保留南侧光明顶高山！）
  const EL_BASE_Y = ST_BASE_Y - 1.5;
  function applyErlingTerrace(x, z, h) {
    if (x < -94.0 || x > 208.0 || z < -6.0 || z > 252.0) return h;
    let wx = 1.0;
    if (x < -64.0) wx = smoothstep(-94.0, -64.0, x);
    else if (x > 178.0) wx = 1.0 - smoothstep(178.0, 208.0, x);
    let wz = 1.0;
    if (z < 12.0) wz = smoothstep(-6.0, 12.0, z);
    else if (z > 226.0) wz = 1.0 - smoothstep(226.0, 252.0, z);
    const w = wx * wz;
    if (w <= 0.0) return h;
    return h * (1.0 - w) + EL_BASE_Y * w;
  }

  // 一岭学生宿舍区（1-1~1-7栋 + 宿舍区水泥大道）整体人工平场：彻底铲平山头与高坡，基准贴合 1 号食堂南环岛(-292,98)，走出任意一栋一岭宿舍门平地直达马路！
  const YL_BASE_Y = rawGridHeight(-292.0, 98.0) + 0.8;
  function applyYilingTerrace(x, z, h) {
    if (x < -422.0 || x > -74.0 || z < 60.0 || z > 308.0) return h;
    let wx = 1.0;
    if (x < -390.0) wx = smoothstep(-422.0, -390.0, x);
    else if (x > -102.0) wx = 1.0 - smoothstep(-102.0, -74.0, x);
    let wz = 1.0;
    if (z < 82.0) wz = smoothstep(60.0, 82.0, z);
    else if (z > 276.0) wz = 1.0 - smoothstep(276.0, 308.0, z);
    const w = wx * wz;
    if (w <= 0.0) return h;
    return h * (1.0 - w) + YL_BASE_Y * w;
  }

  // 图书馆与门前主道高台微抬：让二三教通往图书馆的两排中轴大台阶更陡峭高耸（+3.6m），同时在中层广场(d>=92)与三号食堂(lat>=92)前平滑归零
  const LR_OX = 151.85, LR_OZ = -179.20;
  const LR_NWX = -0.494, LR_NWZ = -0.869;
  const LR_RX = 0.869, LR_RZ = -0.494;
  function applyLibRidgeLift(x, z, h) {
    const dx = x - LR_OX, dz = z - LR_OZ;
    const d = dx * LR_NWX + dz * LR_NWZ;
    const lat = dx * LR_RX + dz * LR_RZ;
    if (d < -68.0 || d > 92.0 || lat < -104.0 || lat > 92.0) return h;
    let wd = 1.0;
    if (d < -32.0) wd = smoothstep(-68.0, -32.0, d);
    else if (d > 62.0) wd = 1.0 - smoothstep(62.0, 92.0, d);
    let wl = 1.0;
    if (lat < -60.0) wl = smoothstep(-104.0, -60.0, lat);
    else if (lat > 58.0) wl = 1.0 - smoothstep(58.0, 92.0, lat);
    const w = wd * wl;
    if (w <= 0.0) return h;
    return h + 3.6 * w;
  }

  // 把梯田修正同步烘进网格数组，使 GPU 高度阴影图与地表顶点完全一致
  for (let j = 0; j < rows; j++) {
    const z = (j / Math.max(1, rows - 1)) * Hm - hh;
    for (let i = 0; i < cols; i++) {
      const x = (i / Math.max(1, cols - 1)) * Wm - hw;
      let hy = applyErlingTerrace(x, z, heights[j * cols + i]);
      hy = applyYilingTerrace(x, z, hy);
      hy = applyLibRidgeLift(x, z, hy);
      hy = applyStadiumTerrace(x, z, hy);
      hy = applySilingTerrace(x, z, hy);
      hy = applyCentralHillPeak(x, z, hy);
      hy = applyJixianFrontTerrace(x, z, hy);
      hy = applyGate1Terrace(x, z, hy);
      hy = applyJixinCourtTerrace(x, z, hy);
      heights[j * cols + i] = hy;
    }
  }

  // 全校道路削填平整：innerR 覆盖超过单格对角线半径(9.8m)，并用 roadCeiling 锁定已修路基高度，
  // 彻底防止后修道路抬高先修道路地面或 13.9m 地形三角穿出吃掉路面！
  const roadCeiling = new Float32Array(cols * rows);
  roadCeiling.fill(1e9);
  const buildingCeiling = new Float32Array(cols * rows);
  buildingCeiling.fill(1e9);
  const carvedRoads = [];
  const buildingPads = [];

  function carveRoad(pts, ys, halfW) {
    if (!pts || pts.length < 2) return;
    carvedRoads.push({ pts, ys: new Float32Array(ys), halfW });
    // innerR 严格大于单格对角线(9.8m)，数学保证全校任意一条路绝不被 13.9m 地形三角穿出吃掉！
    const innerR = halfW + 10.8;
    const outerR = halfW + 22.0;
    const dxCell = Wm / Math.max(1, cols - 1);
    const dzCell = Hm / Math.max(1, rows - 1);
    let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
    for (let k = 0; k < pts.length; k++) {
      if (pts[k][0] < minX) minX = pts[k][0];
      if (pts[k][0] > maxX) maxX = pts[k][0];
      if (pts[k][1] < minZ) minZ = pts[k][1];
      if (pts[k][1] > maxZ) maxZ = pts[k][1];
    }
    const iMin = Math.max(0, Math.floor((minX - outerR + hw) / dxCell));
    const iMax = Math.min(cols - 1, Math.ceil((maxX + outerR + hw) / dxCell));
    const jMin = Math.max(0, Math.floor((minZ - outerR + hh) / dzCell));
    const jMax = Math.min(rows - 1, Math.ceil((maxZ + outerR + hh) / dzCell));
    for (let j = jMin; j <= jMax; j++) {
      const gz = j * dzCell - hh;
      for (let i = iMin; i <= iMax; i++) {
        const gx = i * dxCell - hw;
        let bestD2 = outerR * outerR;
        let targetY = 0;
        let hit = false;
        for (let k = 0; k < pts.length - 1; k++) {
          const ax = pts[k][0], az = pts[k][1];
          const bx = pts[k + 1][0], bz = pts[k + 1][1];
          const ex = bx - ax, ez = bz - az;
          const L2 = ex * ex + ez * ez || 1;
          const t = clamp(((gx - ax) * ex + (gz - az) * ez) / L2, 0, 1);
          const px = ax + ex * t, pz = az + ez * t;
          const d2 = (gx - px) * (gx - px) + (gz - pz) * (gz - pz);
          if (d2 < bestD2) {
            bestD2 = d2;
            targetY = ys[k] + (ys[k + 1] - ys[k]) * t - 0.28;
            hit = true;
          }
        }
        if (hit) {
          // 仅保护光明顶礼堂自身基底 (r<13m)，周围道路照常平滑削山通行
          const dGmd = Math.hypot(gx - 7.0, gz - 267.8);
          if (dGmd < 13.0) continue;
          const d = Math.sqrt(bestD2);
          const w = 1.0 - smoothstep(innerR, outerR, d);
          const idx = j * cols + i;
          const blended = heights[idx] * (1 - w) + targetY * w;
          if (d <= innerR + 1.5 && targetY < roadCeiling[idx]) {
            roadCeiling[idx] = targetY;
          }
          heights[idx] = blended < roadCeiling[idx] ? blended : roadCeiling[idx];
        }
      }
    }
  }

  // 建筑山坡平场挖方：把每栋建筑基底及周边缓冲带内高出楼体首层(padY)的陡坡平滑削平，
  // 彻底杜绝山体三角形插进屋顶、墙体或入口门廊（低坡侧保持自然石砌挡土台基）！
  function inPolyXZ(x, z, ring) {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const xi = ring[i][0], zi = ring[i][1], xj = ring[j][0], zj = ring[j][1];
      if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) inside = !inside;
    }
    return inside;
  }

  function carveBuildingPad(ring, padY, opts) {
    if (!ring || ring.length < 3) return;
    const innerR = (opts && opts.innerR) || 10.5; // 覆盖单格对角线(9.8m)防山坡穿楼，且不过度掏空邻栋宿舍底脚！
    const outerR = (opts && opts.outerR) || 20.0;
    const fillOnly = !!(opts && opts.fillOnly);
    if (!fillOnly && opts && opts.supportBase) {
      buildingPads.push({ ring, padY });
    }
    const dxCell = Wm / Math.max(1, cols - 1);
    const dzCell = Hm / Math.max(1, rows - 1);
    let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
    for (let k = 0; k < ring.length; k++) {
      if (ring[k][0] < minX) minX = ring[k][0];
      if (ring[k][0] > maxX) maxX = ring[k][0];
      if (ring[k][1] < minZ) minZ = ring[k][1];
      if (ring[k][1] > maxZ) maxZ = ring[k][1];
    }
    const iMin = Math.max(0, Math.floor((minX - outerR + hw) / dxCell));
    const iMax = Math.min(cols - 1, Math.ceil((maxX + outerR + hw) / dxCell));
    const jMin = Math.max(0, Math.floor((minZ - outerR + hh) / dzCell));
    const jMax = Math.min(rows - 1, Math.ceil((maxZ + outerR + hh) / dzCell));
    const targetY = padY - 0.24;
    const fillTargetY = padY - 0.36;
    for (let j = jMin; j <= jMax; j++) {
      const gz = j * dzCell - hh;
      for (let i = iMin; i <= iMax; i++) {
        const gx = i * dxCell - hw;
        const dGmd = Math.hypot(gx - 7.0, gz - 267.8);
        if (dGmd < 14.0) continue;
        let d = 0;
        if (!inPolyXZ(gx, gz, ring)) {
          let bestD2 = outerR * outerR;
          for (let k = 0; k < ring.length; k++) {
            const a = ring[k], b = ring[(k + 1) % ring.length];
            const ex = b[0] - a[0], ez = b[1] - a[1];
            const L2 = ex * ex + ez * ez || 1;
            const t = clamp(((gx - a[0]) * ex + (gz - a[1]) * ez) / L2, 0, 1);
            const px = a[0] + ex * t, pz = a[1] + ez * t;
            const d2 = (gx - px) * (gx - px) + (gz - pz) * (gz - pz);
            if (d2 < bestD2) bestD2 = d2;
          }
          if (bestD2 >= outerR * outerR) continue;
          d = Math.sqrt(bestD2);
        }
        const idx = j * cols + i;
        if (!fillOnly) {
          // 无论原始地形高低，建筑本体及 innerR 保护带内一律锁定 roadCeiling <= targetY，
          // 彻底杜绝后续修路(carveRoad)反抬山体插进吉贤/教学楼/宿舍墙角！
          if (d <= innerR && targetY < roadCeiling[idx]) {
            roadCeiling[idx] = targetY;
          }
          if (d <= innerR && targetY < buildingCeiling[idx]) {
            buildingCeiling[idx] = targetY;
          }
          if (heights[idx] > targetY) {
            const w = 1.0 - smoothstep(innerR, outerR, d);
            const cutY = heights[idx] * (1 - w) + targetY * w;
            heights[idx] = cutY < heights[idx] ? cutY : heights[idx];
          }
        } else if (heights[idx] < fillTargetY && d < outerR * 0.85) {
          // 山坡宿舍下坡侧柔和填方托底（严格不超过 roadCeiling，绝不掩埋下坡马路与邻栋）
          const wFill = (1.0 - smoothstep(innerR * 0.55, outerR * 0.85, d)) * 0.90;
          const raised = heights[idx] * (1 - wFill) + fillTargetY * wFill;
          const capped = raised < roadCeiling[idx] ? raised : roadCeiling[idx];
          if (capped > heights[idx]) heights[idx] = capped;
        }
      }
    }
  }

  // 所有道路建完后执行一次全局路基下压保底，并抬升两条沥青路之间中心水滴形大山峰（绝不被道路削平、绝不掩埋路面或建筑！）
  function finalizeRoads() {
    for (let idx = 0; idx < heights.length; idx++) {
      if (heights[idx] > roadCeiling[idx]) heights[idx] = roadCeiling[idx];
    }
    // 计算任意地形格点到最近已修道路边缘的净距离
    function minRoadEdgeGap(gx, gz) {
      let best = 1e9;
      for (let r = 0; r < carvedRoads.length; r++) {
        const rd = carvedRoads[r];
        const pts = rd.pts;
        for (let k = 0; k < pts.length - 1; k++) {
          const ax = pts[k][0], az = pts[k][1], bx = pts[k + 1][0], bz = pts[k + 1][1];
          const ex = bx - ax, ez = bz - az;
          const L2 = ex * ex + ez * ez || 1;
          const t = clamp(((gx - ax) * ex + (gz - az) * ez) / L2, 0, 1);
          const d = Math.hypot(gx - (ax + ex * t), gz - (az + ez * t)) - rd.halfW;
          if (d < best) best = d;
        }
      }
      return best;
    }
    // 精准拔高用户截取的两条沥青主道夹角水滴形大山峰（前景尖脊 -> 核心山峰 -> 后方高耸主峰）
    const dxCell = Wm / Math.max(1, cols - 1);
    const dzCell = Hm / Math.max(1, rows - 1);
    const iMin = Math.max(0, Math.floor((-215 + hw) / dxCell));
    const iMax = Math.min(cols - 1, Math.ceil((-45 + hw) / dxCell));
    const jMin = Math.max(0, Math.floor((-195 + hh) / dzCell));
    const jMax = Math.min(rows - 1, Math.ceil((-52 + hh) / dzCell));
    const peaks = [
      { cx: -76.0,  cz: -140.0, rx: 22.0, rz: 20.0, h: 5.5 },  // 岔口水滴尖端前脊（精简降高）
      { cx: -102.0, cz: -134.0, rx: 36.0, rz: 30.0, h: 9.5 },  // 中心小山包（精简降高）
      { cx: -146.0, cz: -122.0, rx: 46.0, rz: 38.0, h: 12.0 }  // 西南山坡（精简降高，不再高耸突兀）
    ];
    for (let j = jMin; j <= jMax; j++) {
      const gz = j * dzCell - hh;
      for (let i = iMin; i <= iMax; i++) {
        const idx = j * cols + i;
        if (buildingCeiling[idx] < 1e8) continue;
        const gx = i * dxCell - hw;
        const gap = minRoadEdgeGap(gx, gz);
        if (gap <= 7.0) continue; // 严守路面 7m 安全净空，保证沥青双道 100% 不被山体吞没！
        const roadSafe = smoothstep(7.0, 17.5, gap);
        let boost = 0;
        for (let p = 0; p < peaks.length; p++) {
          const pk = peaks[p];
          const dx = (gx - pk.cx) / pk.rx, dz = (gz - pk.cz) / pk.rz;
          const r2 = dx * dx + dz * dz;
          if (r2 < 1.0) {
            const t = 1.0 - r2;
            const add = pk.h * t * t;
            if (add > boost) boost = add;
          }
        }
        if (boost > 0) heights[idx] += boost * roadSafe;
      }
    }
  }

  // 全校道路定稿后，对所有低地基建筑(宿舍/食堂等)底脚周边非路面草坡做温和填土护坡托底，
  // 让草坡顺滑贴上建筑低矮墙根(<=1m)，彻底告别被邻近马路掏出的 6~8m 超高灰砖地基悬崖！
  function supportBuildingBases() {
    if (!buildingPads.length) return;
    const dxCell = Wm / Math.max(1, cols - 1);
    const dzCell = Hm / Math.max(1, rows - 1);
    const R = 16.0;
    function minDistToAnyRoad(gx, gz) {
      let bestGap = 1e9;
      for (let r = 0; r < carvedRoads.length; r++) {
        const rd = carvedRoads[r];
        const pts = rd.pts;
        for (let k = 0; k < pts.length - 1; k++) {
          const ax = pts[k][0], az = pts[k][1], bx = pts[k + 1][0], bz = pts[k + 1][1];
          const ex = bx - ax, ez = bz - az;
          const L2 = ex * ex + ez * ez || 1;
          const t = clamp(((gx - ax) * ex + (gz - az) * ez) / L2, 0, 1);
          const d = Math.hypot(gx - (ax + ex * t), gz - (az + ez * t)) - rd.halfW;
          if (d < bestGap) bestGap = d;
        }
      }
      return bestGap;
    }
    for (let pIdx = 0; pIdx < buildingPads.length; pIdx++) {
      const { ring, padY } = buildingPads[pIdx];
      let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
      for (let k = 0; k < ring.length; k++) {
        if (ring[k][0] < minX) minX = ring[k][0];
        if (ring[k][0] > maxX) maxX = ring[k][0];
        if (ring[k][1] < minZ) minZ = ring[k][1];
        if (ring[k][1] > maxZ) maxZ = ring[k][1];
      }
      const iMin = Math.max(0, Math.floor((minX - R + hw) / dxCell));
      const iMax = Math.min(cols - 1, Math.ceil((maxX + R + hw) / dxCell));
      const jMin = Math.max(0, Math.floor((minZ - R + hh) / dzCell));
      const jMax = Math.min(rows - 1, Math.ceil((maxZ + R + hh) / dzCell));
      const goalY = padY - 0.38;
      for (let j = jMin; j <= jMax; j++) {
        const gz = j * dzCell - hh;
        for (let i = iMin; i <= iMax; i++) {
          const gx = i * dxCell - hw;
          const idx = j * cols + i;
          if (heights[idx] >= goalY) continue;
          let d = 0;
          if (!inPolyXZ(gx, gz, ring)) {
            let bestD2 = R * R;
            for (let k = 0; k < ring.length; k++) {
              const a = ring[k], b = ring[(k + 1) % ring.length];
              const ex = b[0] - a[0], ez = b[1] - a[1];
              const L2 = ex * ex + ez * ez || 1;
              const t = clamp(((gx - a[0]) * ex + (gz - a[1]) * ez) / L2, 0, 1);
              const d2 = (gx - (a[0] + ex * t)) * (gx - (a[0] + ex * t)) + (gz - (a[1] + ez * t)) * (gz - (a[1] + ez * t));
              if (d2 < bestD2) bestD2 = d2;
            }
            if (bestD2 >= R * R) continue;
            d = Math.sqrt(bestD2);
          }
          // 严格避开全部已铺道路单格对角线外侧(roadGap > 11.5m)，绝不顶穿任何一条马路！
          const roadGap = minDistToAnyRoad(gx, gz);
          const wRoad = smoothstep(11.5, 16.0, roadGap);
          if (wRoad <= 0.01) continue;
          const wB = 1.0 - smoothstep(4.0, R, d);
          const w = wB * wRoad;
          const lifted = heights[idx] * (1 - w) + goalY * w;
          // 绝不突破道路天花板 roadCeiling 与邻栋天花板 buildingCeiling，永不穿路也不穿楼！
          const cap = roadCeiling[idx] < buildingCeiling[idx] ? roadCeiling[idx] : buildingCeiling[idx];
          const safeY = lifted < cap ? lifted : cap;
          if (safeY > heights[idx]) heights[idx] = safeY;
        }
      }
    }
  }

  // 校区边界之外的柔和连绵远山起伏（广西喀斯特/低山丘陵感）
  function farMountainDelta(x, z, edgeDist) {
    if (edgeDist <= 0) return 0;
    const t = Math.min(1, edgeDist / 480);
    const smooth = t * t * (3 - 2 * t);
    const wave =
      Math.sin(x * 0.0042 + z * 0.0028) * 18.0 +
      Math.cos(x * 0.0021 - z * 0.0049) * 14.0 +
      Math.sin(x * 0.0095 - z * 0.0072) * 7.5 + 16.0;
    return wave * smooth;
  }

  function heightAt(x, z) {
    // 梯田与全校道路削填均已直接烘焙至 heights 网格，避免重复覆盖导致田径场周边马路被山体反吞！
    let h = rawGridHeight(x, z);

    const dx = Math.max(0, Math.abs(x) - hw);
    const dz = Math.max(0, Math.abs(z) - hh);
    if (dx > 0 || dz > 0) {
      h += farMountainDelta(x, z, Math.hypot(dx, dz));
    }
    return h;
  }

  function normalAt(x, z) {
    const eps = 4.0;
    const hL = heightAt(x - eps, z);
    const hR = heightAt(x + eps, z);
    const hD = heightAt(x, z - eps);
    const hU = heightAt(x, z + eps);
    let nx = hL - hR, ny = 2.0 * eps, nz = hD - hU;
    const l = Math.hypot(nx, ny, nz) || 1;
    return [nx / l, ny / l, nz / l];
  }

  // 构建 3D 地形顶点缓冲（主校区高精网格 + 周边 3.2x 连绵远山裙边，完全无缝衔接）
  function buildMeshVerts() {
    const out = [];
    function pushV(x, z) {
      const y = heightAt(x, z);
      const n = normalAt(x, z);
      const u = (x + hw) / Wm;
      const v = (z + hh) / Hm;
      out.push(x, y, z, n[0], n[1], n[2], 1, 1, 1, u, v, 0, 0, 0, 0);
    }
    function emitQuad(x0, z0, x1, z1, x2, z2, x3, z3) {
      pushV(x0, z0); pushV(x1, z1); pushV(x2, z2);
      pushV(x0, z0); pushV(x2, z2); pushV(x3, z3);
    }

    // 1) 主校区网格（与 heightmap 1:1 对齐：144x84 = 约 13.9m 每格）
    const NX = Math.max(2, cols - 1);
    const NZ = Math.max(2, rows - 1);
    for (let j = 0; j < NZ; j++) {
      const z0 = (j / NZ) * Hm - hh;
      const z1 = ((j + 1) / NZ) * Hm - hh;
      for (let i = 0; i < NX; i++) {
        const x0 = (i / NX) * Wm - hw;
        const x1 = ((i + 1) / NX) * Wm - hw;
        emitQuad(x0, z0, x1, z0, x1, z1, x0, z1);
      }
    }

    // 2) 四周远山延展网格（向外再扩 1800m，带柔和山岭起伏）
    const rings = [1.0, 1.18, 1.48, 1.95, 2.65, 3.4];
    const segs = 36;
    for (let r = 0; r < rings.length - 1; r++) {
      const s0 = rings[r], s1 = rings[r + 1];
      // 4 条边
      for (let side = 0; side < 4; side++) {
        for (let k = 0; k < segs; k++) {
          const t0 = -1 + (k / segs) * 2;
          const t1 = -1 + ((k + 1) / segs) * 2;
          const pt = (s, t) => {
            if (side === 0) return [t * hw * s, -hh * s];
            if (side === 1) return [hw * s, t * hh * s];
            if (side === 2) return [-t * hw * s, hh * s];
            return [-hw * s, -t * hh * s];
          };
          const a = pt(s0, t0), b = pt(s0, t1), c = pt(s1, t1), d = pt(s1, t0);
          emitQuad(a[0], a[1], b[0], b[1], c[0], c[1], d[0], d[1]);
        }
      }
    }

    return new Float32Array(out);
  }

  // 生成 16-bit RGBA8 高度贴图供实时阴影着色器贴合山坡（兼容 100% WebGL2 显卡）
  function uploadHeightTexture(gl) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    const span = Math.max(0.01, maxM - minM);
    const data = new Uint8Array(cols * rows * 4);
    for (let i = 0; i < cols * rows; i++) {
      const norm = clamp((heights[i] - minM) / span, 0, 1);
      const q = Math.round(norm * 65535);
      data[i * 4] = (q >> 8) & 255;
      data[i * 4 + 1] = q & 255;
      data[i * 4 + 2] = 0;
      data[i * 4 + 3] = 255;
    }
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, cols, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    // 用 NEAREST 避免 8-bit 进位处线性插值尖刺，着色器内手动双线性解码更精准
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tex;
  }

  return {
    cols, rows, minM, maxM, baseAsl, hw, hh, Wm, Hm,
    heightAt,
    normalAt,
    carveRoad,
    carveBuildingPad,
    finalizeRoads,
    supportBuildingBases,
    aslAt(x, z) { return baseAsl + heightAt(x, z); },
    buildMeshVerts,
    uploadHeightTexture
  };
};
