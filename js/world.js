'use strict';
/* 高精 3D 校园世界构建器（真 3D 凹凸建筑 + 实体广场/沥青路/操场 + 花坛灌木/景石/草坪灯 + 3D中文楼牌 + 互动小橘猫） */
window.XSH = window.XSH || {};

window.XSH.buildWorld = function (scene, terrain, signage) {
  const STRIDE = 15;
  const verts = [];
  const grassVerts = [];     // 3D 草坪草簇（独立绘制，不投射尖刺阴影且零性能压力）
  const aoVerts = [];
  const lightVerts = [];
  const colliders = [];
  const solidColliders = []; // 校门门墩/围墙/花坛/景石等实体防穿墙碰撞体
  const walkSurfaces = [];   // 楼梯/高台/球场等可正常行走抬升表面
  const outdoorSeats = [];   // 室外可坐看台/观赛台阶座位（按 E 坐下观赛）
  const dormDoorPortals = []; // 全校所有实景宿舍大门精准坐标（供 dorm_rooms.js 100% 对齐每个真实门头！）
  const allRoads = [];       // 全校完整道路折线（供大小地图完整可视化）
  const builtRoadSegs = [];  // 已建成路段精确表面注册表（提前声明避免任何 TDZ 报错！）
  const lampPositions = [];
  const bauhiniaSpots = [];
  const parkingBoxes = [];
  const noFoliageBoxes = [];
  const roundaboutZones = [];
  function inAnyRoundabout(x, z, pad) {
    const p = pad || 0;
    for (let i = 0; i < roundaboutZones.length; i++) {
      const r = roundaboutZones[i];
      if (Math.hypot(x - r.cx, z - r.cz) <= r.outerR + p) return true;
    }
    return false;
  }
  function addNoFoliageBox(cx, cz, sx, sz, yaw) {
    noFoliageBoxes.push({ cx, cz, ca: Math.cos(yaw), sa: Math.sin(yaw), hw: sx * 0.5, hd: sz * 0.5 });
  }
  function inNoFoliageZone(x, z, pad) {
    const p = pad || 0;
    if (inAnyParkingLot(x, z, p) || inAnyRoundabout(x, z, p)) return true;
    for (let i = 0; i < noFoliageBoxes.length; i++) {
      const b = noFoliageBoxes[i];
      const dx = x - b.cx, dz = z - b.cz;
      const lx = dx * b.ca + dz * b.sa;
      const lz = -dx * b.sa + dz * b.ca;
      if (Math.abs(lx) <= b.hw + p && Math.abs(lz) <= b.hd + p) return true;
    }
    return false;
  }
  function inAnyParkingLot(x, z, pad) {
    const p = pad || 0;
    for (let i = 0; i < parkingBoxes.length; i++) {
      const b = parkingBoxes[i];
      const dx = x - b.cx, dz = z - b.cz;
      const lx = dx * b.ca + dz * b.sa;
      const lz = -dx * b.sa + dz * b.ca;
      if (Math.abs(lx) <= b.hw + p && Math.abs(lz) <= b.hd + p) return true;
    }
    return false;
  }
  const H = (x, z) => terrain.heightAt(x, z);

  // 高德地图官方「广西民族大学相思湖学院 / 南宁数字科技学院」完整红线范围（实测自 amap_campus_range.jpg）
  const campusBoundary = [
    [-605, -100], [-440, -185], [-210, -310], [20, -430], [278, -558],
    [412, -398], [660, -230], [886, -80], [835, 125], [660, 270],
    [415, 410], [175, 450], [-250, 385], [-505, 350], [-605, 285]
  ];

  // 注册旋转矩形防穿墙碰撞体（addToMain=true 时同时作为建筑物显示在地图与楼名牌中）
  function addSolidBoxCollider(cx, cz, sx, sz, yaw, name, addToMain, baseY, topY) {
    const ca = Math.cos(yaw), sa = Math.sin(yaw);
    const hx = sx * 0.5, hz = sz * 0.5;
    const toW = (lx, lz) => [cx + lx * ca - lz * sa, cz + lx * sa + lz * ca];
    const ring = [toW(-hx, -hz), toW(hx, -hz), toW(hx, hz), toW(-hx, hz)];
    let minx = 1e9, maxx = -1e9, minz = 1e9, maxz = -1e9;
    for (const p of ring) {
      minx = Math.min(minx, p[0]); maxx = Math.max(maxx, p[0]);
      minz = Math.min(minz, p[1]); maxz = Math.max(maxz, p[1]);
    }
    const obj = {
      name: name || '墙体', cat: 'facility', floors: 1, height: (topY || 4) - (baseY || 0),
      baseY: baseY || H(cx, cz), topY: topY || (H(cx, cz) + 4),
      ring, cx, cz, minx, maxx, minz, maxz
    };
    if (addToMain) colliders.push(obj);
    else solidColliders.push(obj);
  }

  // 注册水平可行走台地（球场/广场平台；multiFloor=true 时支持多层建筑 1F/2F 独立行走不吸顶！）
  function addWalkDeck(cx, cz, sx, sz, yaw, yTop, multiFloor) {
    const ca = Math.cos(yaw), sa = Math.sin(yaw);
    walkSurfaces.push({ type: 'deck', cx, cz, hx: sx * 0.5 + 0.35, hz: sz * 0.5 + 0.35, ca, sa, yTop, multiFloor: !!multiFloor });
  }

  // 注册可行走楼梯/坡道/平路（带快速包围盒裁剪，支持 500+ 路段依然 120fps）
  function addWalkRamp(x0, z0, y0, x1, z1, y1, halfW, isRoad) {
    const dx = x1 - x0, dz = z1 - z0;
    const len = Math.hypot(dx, dz) || 1;
    const hw = halfW + (isRoad ? 0.35 : 0.45);
    walkSurfaces.push({
      type: isRoad ? 'road' : 'ramp',
      x0, z0, y0, y1, len, ux: dx / len, uz: dz / len,
      rx: -dz / len, rz: dx / len, halfW: hw,
      minx: Math.min(x0, x1) - hw - 1, maxx: Math.max(x0, x1) + hw + 1,
      minz: Math.min(z0, z1) - hw - 1, maxz: Math.max(z0, z1) + hw + 1
    });
  }

  // 实时查询玩家脚下真实可行走高度（山坡地形 + 平整大马路 + 楼梯 + 广场平台 + 商场多层 1F/2F！）
  function walkHeightAt(x, z, curFootY) {
    let y = H(x, z);
    let roadY = -1e9;
    const hasCur = (curFootY !== undefined);
    for (let i = 0; i < walkSurfaces.length; i++) {
      const s = walkSurfaces[i];
      if (s.type === 'deck') {
        if (s.multiFloor && (!hasCur || s.yTop > curFootY + 1.55)) continue;
        const dx = x - s.cx, dz = z - s.cz;
        const lx = dx * s.ca + dz * s.sa;
        const lz = -dx * s.sa + dz * s.ca;
        if (Math.abs(lx) <= s.hx + 0.25 && Math.abs(lz) <= s.hz + 0.25) {
          if (s.yTop > y) y = s.yTop;
        }
      } else {
        if (x < s.minx - 0.5 || x > s.maxx + 0.5 || z < s.minz - 0.5 || z > s.maxz + 0.5) continue;
        const dx = x - s.x0, dz = z - s.z0;
        const along = dx * s.ux + dz * s.uz;
        if (along >= -0.7 && along <= s.len + 0.7) {
          const lat = dx * s.rx + dz * s.rz;
          const padW = s.type === 'road' ? 0.12 : 0.36;
          if (Math.abs(lat) <= s.halfW + padW) {
            const t = Math.max(0, Math.min(1, along / (s.len || 1)));
            if (s.type === 'road') {
              const ry = s.y0 + (s.y1 - s.y0) * t;
              if (ry > roadY) roadY = ry;
            } else {
              const ry = Math.max(s.y0 + (s.y1 - s.y0) * t, H(x, z) + 0.50);
              if (hasCur && ry > curFootY + 2.2) continue;
              if (ry > y) y = ry;
            }
          }
        }
      }
    }
    const outY = (roadY > -1e8) ? Math.max(roadY, y) : y;
    return Number.isFinite(outY) ? outY : 0;
  }

  // 精确查询已铺设路面高度（路口对接与融合盘专用，不被周边地形高点顶起！）
  function roadHeightAt(x, z) {
    let bestY = -1e9;
    let bestD = 1e9;
    for (let i = 0; i < walkSurfaces.length; i++) {
      const s = walkSurfaces[i];
      if (s.type !== 'road') continue;
      if (x < s.minx - 3 || x > s.maxx + 3 || z < s.minz - 3 || z > s.maxz + 3) continue;
      const dx = x - s.x0, dz = z - s.z0;
      const along = Math.max(0, Math.min(s.len, dx * s.ux + dz * s.uz));
      const lat = Math.abs(dx * s.rx + dz * s.rz);
      const px = s.x0 + s.ux * along, pz = s.z0 + s.uz * along;
      const d = Math.hypot(x - px, z - pz);
      if (d <= s.halfW + 3.0 && d < bestD) {
        bestD = d;
        bestY = s.y0 + (s.y1 - s.y0) * (along / (s.len || 1));
      }
    }
    return bestY > -1e8 ? bestY : walkHeightAt(x, z);
  }

  /* ---------------- 几何基础工具 ---------------- */
  function pointInTri(p, a, b, c) {
    const d1 = (p[0] - b[0]) * (a[1] - b[1]) - (a[0] - b[0]) * (p[1] - b[1]);
    const d2 = (p[0] - c[0]) * (b[1] - c[1]) - (b[0] - c[0]) * (p[1] - c[1]);
    const d3 = (p[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (p[1] - a[1]);
    return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
  }

  function triangulate(ringIn) {
    const n = ringIn.length;
    const pts = ringIn.map(p => [p[0], p[1]]);
    let area = 0;
    for (let i = 0; i < n; i++) {
      const a = pts[i], b = pts[(i + 1) % n];
      area += a[0] * b[1] - b[0] * a[1];
    }
    if (area < 0) pts.reverse();
    const idx = pts.map((_, i) => i);
    const out = [];
    let guard = 0;
    while (idx.length > 3 && guard++ < 2000) {
      let clipped = false;
      for (let i = 0; i < idx.length; i++) {
        const i0 = idx[(i + idx.length - 1) % idx.length];
        const i1 = idx[i];
        const i2 = idx[(i + 1) % idx.length];
        const a = pts[i0], b = pts[i1], c = pts[i2];
        const cross = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
        if (cross <= 1e-7) continue;
        let bad = false;
        for (const k of idx) {
          if (k === i0 || k === i1 || k === i2) continue;
          if (pointInTri(pts[k], a, b, c)) { bad = true; break; }
        }
        if (bad) continue;
        out.push(i0, i1, i2);
        idx.splice(i, 1);
        clipped = true;
        break;
      }
      if (!clipped) break;
    }
    if (idx.length === 3) out.push(idx[0], idx[1], idx[2]);
    return { pts, tris: out };
  }

  function push(arr, p, n, c, uv, wall, param) {
    arr.push(p[0], p[1], p[2], n[0], n[1], n[2], c[0], c[1], c[2], uv[0], uv[1], wall[0], wall[1], param[0], param[1]);
  }
  function tri(arr, p0, p1, p2, n, c0, c1, c2, w0, w1, w2, param) {
    push(arr, p0, n, c0, [0, 0], w0, param);
    push(arr, p1, n, c1, [0, 0], w1, param);
    push(arr, p2, n, c2, [0, 0], w2, param);
  }
  function quad(arr, p0, p1, p2, p3, n, col, param, w0, w1, w2, w3) {
    const z = [0, 0], pr = param || [0, 0];
    tri(arr, p0, p1, p2, n, col, col, col, w0 || z, w1 || z, w2 || z, pr);
    tri(arr, p0, p2, p3, n, col, col, col, w0 || z, w2 || z, w3 || z, pr);
  }
  function addBox(arr, cx, y0, cz, sx, sy, sz, yaw, col, param) {
    const ca = Math.cos(yaw), sa = Math.sin(yaw);
    const hx = sx * 0.5, hz = sz * 0.5;
    const tr = (lx, ly, lz) => [cx + lx * ca - lz * sa, y0 + ly, cz + lx * sa + lz * ca];
    const nr = (nx, ny, nz) => [nx * ca - nz * sa, ny, nx * sa + nz * ca];
    const b0 = tr(-hx, 0, -hz), b1 = tr(hx, 0, -hz), b2 = tr(hx, 0, hz), b3 = tr(-hx, 0, hz);
    const t0 = tr(-hx, sy, -hz), t1 = tr(hx, sy, -hz), t2 = tr(hx, sy, hz), t3 = tr(-hx, sy, hz);
    const topC = [Math.min(1, col[0] * 1.05), Math.min(1, col[1] * 1.05), Math.min(1, col[2] * 1.05)];
    const sideC = [col[0] * 0.92, col[1] * 0.92, col[2] * 0.93];
    quad(arr, t0, t3, t2, t1, [0, 1, 0], topC, param);
    quad(arr, b0, b1, t1, t0, nr(0, 0, -1), sideC, param);
    quad(arr, b2, b3, t3, t2, nr(0, 0, 1), sideC, param);
    quad(arr, b1, b2, t2, t1, nr(1, 0, 0), col, param);
    quad(arr, b3, b0, t0, t3, nr(-1, 0, 0), col, param);
  }
  function addDecalQuad(arr, p0, p1, p2, p3, c0, c1, c2, c3) {
    const p = (v, c) => arr.push(v[0], v[1], v[2], c[0], c[1], c[2], c[3]);
    p(p0, c0); p(p1, c1); p(p2, c2);
    p(p0, c0); p(p2, c2); p(p3, c3);
  }
  function addTerrainDiscDecal(arr, cx, cz, yOff, r, colCenter, colEdge, segs) {
    const N = segs || 10;
    const ctr = [cx, H(cx, cz) + yOff, cz];
    for (let i = 0; i < N; i++) {
      const a0 = (i / N) * Math.PI * 2, a1 = ((i + 1) / N) * Math.PI * 2;
      const x0 = cx + Math.cos(a0) * r, z0 = cz + Math.sin(a0) * r;
      const x1 = cx + Math.cos(a1) * r, z1 = cz + Math.sin(a1) * r;
      arr.push(ctr[0], ctr[1], ctr[2], colCenter[0], colCenter[1], colCenter[2], colCenter[3]);
      arr.push(x0, H(x0, z0) + yOff, z0, colEdge[0], colEdge[1], colEdge[2], colEdge[3]);
      arr.push(x1, H(x1, z1) + yOff, z1, colEdge[0], colEdge[1], colEdge[2], colEdge[3]);
    }
  }

  function inPoly(x, z, ring) {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const xi = ring[i][0], zi = ring[i][1], xj = ring[j][0], zj = ring[j][1];
      if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) inside = !inside;
    }
    return inside;
  }

  function distToPoly(x, z, ring) {
    let minD2 = 1e12;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], c = ring[(i + 1) % ring.length];
      const ex = c[0] - a[0], ez = c[1] - a[1];
      const L2 = ex * ex + ez * ez || 1;
      const t = Math.max(0, Math.min(1, ((x - a[0]) * ex + (z - a[1]) * ez) / L2));
      const dx = a[0] + ex * t - x, dz = a[1] + ez * t - z;
      const d2 = dx * dx + dz * dz;
      if (d2 < minD2) minD2 = d2;
    }
    return Math.sqrt(minD2);
  }

  function addShrubCluster(cx, baseY, cz, rad, colA, colB) {
    const N = 6;
    const h = rad * 0.85;
    const top = [cx, baseY + h, cz], bot = [cx, baseY - 0.12, cz];
    const isGreen = colB[1] > colB[0] * 1.15;
    const leafSeed = Math.abs(Math.sin(cx * 0.17 + cz * 0.31));
    const pr = isGreen ? [11, leafSeed] : [0, 0];
    for (let i = 0; i < N; i++) {
      const a0 = (i / N) * Math.PI * 2, a1 = ((i + 1) / N) * Math.PI * 2;
      const p0 = [cx + Math.cos(a0) * rad, baseY + h * 0.42, cz + Math.sin(a0) * rad];
      const p1 = [cx + Math.cos(a1) * rad, baseY + h * 0.42, cz + Math.sin(a1) * rad];
      const nx = Math.cos((a0 + a1) * 0.5), nz = Math.sin((a0 + a1) * 0.5);
      const cc = i % 2 ? colA : colB;
      tri(verts, p0, p1, top, [nx * 0.7, 0.7, nz * 0.7], cc, cc, colB, [0, 0], [0, 0], [0, 0], pr);
      tri(verts, p1, p0, bot, [nx * 0.8, -0.5, nz * 0.8], colA, colA, colA, [0, 0], [0, 0], [0, 0], pr);
    }
  }

  /* ---------------- 实拍配色与楼牌映射 ---------------- */
  function classifyBuilding(name) {
    if (name.includes('食堂')) return { cat: 'canteen', style: 3, col: [0.91, 0.85, 0.74], roof: [0.46, 0.44, 0.41], trim: [0.78, 0.68, 0.54], goldLed: true };
    if (name.includes('一岭') || name.includes('二岭') || name.includes('三岭') || name.includes('四岭')) {
      return { cat: 'dorm', style: 2, col: [0.91, 0.84, 0.72], roof: [0.42, 0.41, 0.40], trim: [0.78, 0.69, 0.56], goldLed: false };
    }
    if (name.includes('体育场')) return { cat: 'stadium', style: 4, col: [0.90, 0.91, 0.93], roof: [0.88, 0.90, 0.94], trim: [0.22, 0.48, 0.76], goldLed: false };
    if (name.includes('校门')) return { cat: 'gate', style: 4, col: [0.90, 0.84, 0.73], roof: [0.76, 0.68, 0.54], trim: [0.85, 0.75, 0.56], goldLed: true };
    if (name.includes('吉星')) return { cat: 'library', style: 12, col: [0.92, 0.86, 0.75], roof: [0.45, 0.43, 0.41], trim: [0.82, 0.72, 0.56], goldLed: true };
    if (name.includes('吉') || name.includes('教学')) return { cat: 'academic', style: 1, col: [0.87, 0.81, 0.72], roof: [0.36, 0.37, 0.39], trim: [0.76, 0.70, 0.61], goldLed: true };
    return { cat: 'service', style: 3, col: [0.88, 0.85, 0.78], roof: [0.45, 0.44, 0.44], trim: [0.68, 0.64, 0.58], goldLed: false };
  }

  function signSlotForBuilding(name) {
    if (name.startsWith('吉星')) return 'v_jixing';
    if (name.startsWith('吉美')) return 'v_jimei';
    if (name.startsWith('吉贤')) return 'v_jixian';
    if (name.startsWith('吉智')) return 'v_jizhi';
    if (name.startsWith('吉芯')) return 'v_jixin';
    if (name.startsWith('吉思')) return 'v_jisi';
    if (name.startsWith('1号食堂')) return 'v_c1';
    if (name.startsWith('2号食堂')) return 'v_c2';
    if (name.startsWith('3号食堂')) return 'v_c3';
    if (name.startsWith('4号食堂')) return 'v_c4';
    if (name === '一岭1-1栋' || name === '一岭1-3栋') return 'v_d1';
    if (name === '二岭2-4栋' || name === '二岭2-6栋') return 'v_d2';
    if (name === '三岭3-4栋' || name === '三岭3-2栋') return 'v_d3';
    if (name === '四岭4-10栋' || name === '四岭4-1栋') return 'v_d4';
    return null;
  }

  /* ---------------- 48 栋建筑统一先算低矮标高再执行两遍平场（绝不互相掏空底脚，全校告别超高灰砖地基！） ---------------- */
  // 1号食堂略微缩小（0.86x）；四岭配电房缩小（0.62x）并微南移；教学附属A/B改为单层(1F)建筑
  for (const b of scene.buildings) {
    if (b.name === '1号食堂' && b.ring && b.ring.length >= 3) {
      let cx = 0, cz = 0;
      for (const p of b.ring) { cx += p[0]; cz += p[1]; }
      cx /= b.ring.length; cz /= b.ring.length;
      const sc = 0.86;
      b.ring = b.ring.map(p => [cx + (p[0] - cx) * sc, cz + (p[1] - cz) * sc]);
    } else if (b.name === '四岭配电房' && b.ring && b.ring.length >= 3) {
      let cx = 0, cz = 0;
      for (const p of b.ring) { cx += p[0]; cz += p[1]; }
      cx /= b.ring.length; cz /= b.ring.length;
      const sc = 0.62, dzShift = 4.5;
      b.ring = b.ring.map(p => [cx + (p[0] - cx) * sc, cz + dzShift + (p[1] - cz) * sc]);
      if (b.center) b.center = [cx, cz + dzShift];
    } else if (b.name === '教学附属A' || b.name === '教学附属B') {
      b.floors = 1;
      b.height = 4.2;
    } else if (b.name === '四岭配套A') {
      b.name = '风雨球馆';
    } else if (b.name === '二岭2-5栋' && b.ring && b.ring.length >= 3) {
      // 二岭5栋整体向后（东北/北侧）移出，腾出宽敞院落空间
      const dxS = 4.5, dzS = -9.5;
      b.ring = b.ring.map(p => [p[0] + dxS, p[1] + dzS]);
      if (b.center) b.center = [b.center[0] + dxS, b.center[1] + dzS];
    } else if (b.name === '二岭2-4栋' && b.ring && b.ring.length >= 3) {
      // 二岭4栋整体向后（东北/北侧）移至原拆除路基处，与5栋整齐呼应
      const dxS = 4.0, dzS = -13.0;
      b.ring = b.ring.map(p => [p[0] + dxS, p[1] + dzS]);
      if (b.center) b.center = [b.center[0] + dxS, b.center[1] + dzS];
    }
  }
  const preBaseY = new Map();
  const pendingDoorSteps = [];
  const pendingPlinths = [];
  const pendingGarageEntrances = [];
  if (terrain.carveBuildingPad) {
    // Pass 0：在地形尚未被任意挖方改动前，统一计算所有建筑的低矮贴地首层标高（参考建筑底脚+周边外圈最低坡面）
    for (const b of scene.buildings) {
      const ring = b.ring;
      let cx = 0, cz = 0, minY = 1e9, maxY = -1e9;
      for (const p of ring) {
        cx += p[0]; cz += p[1];
        const py = H(p[0], p[1]);
        if (py < minY) minY = py;
        if (py > maxY) maxY = py;
      }
      cx /= ring.length; cz /= ring.length;
      const cY = H(cx, cz);
      if (cY < minY) minY = cY;
      // 同时探测墙外 5m / 11m / 17m 周边坡脚与门前马路标高，让所有山坡宿舍真正降下山坡与马路齐平！
      let periMinY = minY;
      for (const p of ring) {
        const vx = p[0] - cx, vz = p[1] - cz;
        const vl = Math.hypot(vx, vz) || 1;
        for (const distOut of [5.0, 11.0, 17.0]) {
          const py2 = H(p[0] + (vx / vl) * distOut, p[1] + (vz / vl) * distOut);
          if (py2 < periMinY) periMinY = py2;
        }
      }
      const isPodium23Pre = b.name.startsWith('吉贤') || b.name.startsWith('吉智');
      const isDormPre = b.name.includes('一岭') || b.name.includes('二岭') || b.name.includes('三岭') || b.name.includes('四岭');
      const yilingRoadSnap = {
        '一岭1-1栋': [-318, 125],
        '一岭1-2栋': [-326, 205],
        '一岭1-3栋': [-236, 124],
        '一岭1-4栋': [-252, 114],
        '一岭1-5栋': [-212, 186],
        '一岭1-6栋': [-186, 192],
        '一岭1-7栋': [-160, 226]
      };
      let by;
      if (isPodium23Pre) {
        by = minY + Math.min(1.8, (maxY - minY) * 0.24) + 0.20;
      } else if (b.name.startsWith('吉星')) {
        // 图书馆正门高出门前斑马线马路约 5.0m（站在图书馆前广场刚好越过马路完整俯瞰整个一号新校门与吉山景石！）
        by = H(125.17, -226.13) + 5.25;
      } else if (b.name.startsWith('4号食堂')) {
        // 4号食堂1层正门与门口马路中段标高齐平（不高出路面形成翘台，也不沉在坑里！）
        by = (H(531.2, -112.5) + H(514.0, -141.9)) * 0.5 + 0.12;
      } else if (yilingRoadSnap[b.name]) {
        // 一岭前排 1-1~1-4 栋直接下移锁平至门前水泥马路标高，彻底告别住山上与陡坡引桥！
        const [rx, rz] = yilingRoadSnap[b.name];
        by = H(rx, rz) + 0.14;
      } else if (isDormPre) {
        by = Math.max(minY - 4.2, Math.min(minY + 0.15, periMinY + 0.25));
      } else {
        by = minY + Math.min(0.65, (maxY - minY) * 0.10) + 0.14;
      }
      preBaseY.set(b, by);
    }
    // Pass 1：全校建筑平滑削平高坡并锁定 buildingCeiling / roadCeiling
    for (const b of scene.buildings) {
      const isPodium23Pre = b.name.startsWith('吉贤') || b.name.startsWith('吉智');
      const isLibPre = b.name.startsWith('吉星');
      const isYilingPre = b.name.includes('一岭');
      terrain.carveBuildingPad(b.ring, preBaseY.get(b), isPodium23Pre
        ? { innerR: 14.5, outerR: 28.0, supportBase: false }
        : (isYilingPre
          ? { innerR: 14.5, outerR: 26.0, supportBase: true }
          : { innerR: 10.5, outerR: 20.0, supportBase: !isLibPre }));
    }
    // Pass 2：山坡宿舍与 4 号食堂下坡侧柔和填方托底（保证 4 号食堂门口与环岛马路严丝合缝齐平！）
    for (const b of scene.buildings) {
      if (b.name.includes('一岭') || b.name.includes('二岭') || b.name.includes('三岭') || b.name.includes('四岭') || b.name.startsWith('4号食堂')) {
        terrain.carveBuildingPad(b.ring, preBaseY.get(b), { fillOnly: true, innerR: 12.5, outerR: 24.0 });
      }
    }
  }

  // 通用 3D 实体建筑门口生成器（铝合金门框 + 双开玻璃门 + 不锈钢拉手 + 门头雨棚 + 暖色门灯 + 接地入户台阶）
  function addBuildingDoor(x, baseY, z, nx, nz, edgeYaw, opts) {
    const dw = (opts && opts.w) || 2.8;
    const dh = (opts && opts.h) || 2.75;
    const canopyD = (opts && opts.canopyD) || 1.55;
    const frameCol = [0.16, 0.19, 0.23];
    const glassCol = [0.14, 0.25, 0.36];
    const handleCol = [0.88, 0.90, 0.92];
    const canopyCol = (opts && opts.canopyCol) || [0.84, 0.80, 0.72];
    const stepCol = [0.76, 0.74, 0.69];
    const trimCol = (opts && opts.trimCol) || null;
    const dirX = -nz, dirZ = nx; // 沿墙横向切线

    // 1) 外突铝合金门框与玻璃门扇（稍微贴出墙面 0.16m，清晰立体绝不 Z-fighting）
    const fx = x + nx * 0.18, fz = z + nz * 0.18;
    addBox(verts, fx, baseY, fz, dw + 0.28, dh + 0.16, 0.26, edgeYaw, frameCol, [0, 0]);
    // 门洞玻璃与内厅暖光透视
    addBox(verts, fx + nx * 0.04, baseY + 0.08, fz + nz * 0.04, dw - 0.10, dh - 0.12, 0.14, edgeYaw, glassCol, [0, 0]);
    // 门内微暖灯光条（夜晚一眼看出每个入口位置！）
    addBox(verts, fx + nx * 0.07, baseY + dh - 0.36, fz + nz * 0.07, dw - 0.24, 0.22, 0.08, edgeYaw, [1.0, 0.92, 0.72], [5, 0.95]);
    // 中缝立框 + 双开不锈钢竖拉手
    addBox(verts, fx + nx * 0.10, baseY + 0.06, fz + nz * 0.10, 0.08, dh - 0.10, 0.08, edgeYaw, frameCol, [0, 0]);
    for (const s of [-0.18, 0.18]) {
      addBox(verts, fx + nx * 0.14 + dirX * s, baseY + 0.95, fz + nz * 0.14 + dirZ * s, 0.05, 0.56, 0.07, edgeYaw, handleCol, [0, 0]);
    }
    // 2) 门头悬挑雨棚 + 食堂/特色门眉色带 + 门廊顶灯
    const cx = x + nx * (canopyD * 0.5 + 0.10), cz = z + nz * (canopyD * 0.5 + 0.10);
    addBox(verts, cx, baseY + dh + 0.12, cz, dw + 1.0, 0.24, canopyD, edgeYaw, canopyCol, [0, 0]);
    if (trimCol) {
      addBox(verts, cx + nx * (canopyD * 0.5 + 0.02), baseY + dh + 0.14, cz + nz * (canopyD * 0.5 + 0.02), dw + 1.04, 0.30, 0.10, edgeYaw, trimCol, [0, 0]);
    }
    addBox(verts, cx, baseY + dh + 0.04, cz, 0.52, 0.07, 0.52, edgeYaw, [1.0, 0.94, 0.76], [5, 1.2]);
    // 3) 门前接地入户石板台阶/宿舍连路推迟到全校道路与护坡定稿后统一生成，彻底杜绝任何楼梯悬空半空！
    if (!(opts && opts.noSteps)) {
      pendingDoorSteps.push({ x, baseY, z, nx, nz, edgeYaw, dw, stepCol, connectRoad: !!(opts && opts.connectRoad) });
    }
  }

  // 三岭宿舍 1-4 栋标志性侧开式宿舍大门（四柱宽雨棚门厅 + 蓝金宿舍门眉 + 宽大双开玻璃大堂门 + 暖色顶灯）
  function addSideDormGate(x, baseY, z, nx, nz, edgeYaw, noSteps) {
    const dirX = -nz, dirZ = nx;
    const pw = 6.2, pd = 2.8, ph = 3.55;
    const pcx = x + nx * (pd * 0.5 + 0.08), pcz = z + nz * (pd * 0.5 + 0.08);
    const stone = [0.89, 0.85, 0.77], blueTrim = [0.16, 0.42, 0.70], gold = [0.96, 0.82, 0.44];
    addBox(verts, pcx, baseY + ph, pcz, pw, 0.52, pd, edgeYaw, stone, [0, 0]);
    addBox(verts, pcx + nx * (pd * 0.5 + 0.04), baseY + ph + 0.08, pcz + nz * (pd * 0.5 + 0.04), pw + 0.12, 0.36, 0.14, edgeYaw, blueTrim, [0, 0]);
    addBox(verts, pcx + nx * (pd * 0.5 + 0.06), baseY + ph + 0.44, pcz + nz * (pd * 0.5 + 0.06), pw + 0.16, 0.09, 0.10, edgeYaw, gold, [7, 1.1]);
    for (const tC of [-0.43, 0.43]) {
      const cx = pcx + dirX * (pw * tC) + nx * (pd * 0.36);
      const cz = pcz + dirZ * (pw * tC) + nz * (pd * 0.36);
      addBox(verts, cx, baseY - 0.15, cz, 0.44, ph + 0.22, 0.44, edgeYaw, stone, [0, 0]);
    }
    for (const tL of [-0.24, 0.24]) {
      const lx = pcx + dirX * (pw * tL), lz = pcz + dirZ * (pw * tL);
      addBox(verts, lx, baseY + ph - 0.08, lz, 0.55, 0.08, 0.55, edgeYaw, [1.0, 0.92, 0.72], [5, 1.25]);
    }
    addTerrainDiscDecal(lightVerts, pcx + nx * 1.2, pcz + nz * 1.2, 0.22, 8.5, [1.0, 0.84, 0.52, 0.38], [1.0, 0.68, 0.30, 0.0], 10);
    addBuildingDoor(x, baseY, z, nx, nz, edgeYaw, { w: 3.8, h: 3.05, canopyD: 0.55, trimCol: blueTrim, noSteps: !!noSteps });
  }

  /* ---------------- 49 栋建筑：低地基贴地 + 真 3D 立柱 + 阳台护栏 + 每栋专属实体门口 + 3D 中文楼牌 ---------------- */
  for (const b of scene.buildings) {
    if (b.name === '风雨球馆') continue; // 风雨球馆改为全通透可步入式开放球馆（见 buildFengyuSportsPavilion）
    const ring = b.ring, h = b.height, floors = b.floors;
    const info = classifyBuilding(b.name);
    let hHash = 0;
    for (let i = 0; i < b.name.length; i++) hHash = (hHash * 131 + b.name.charCodeAt(i)) >>> 0;
    const tint = 0.97 + ((hHash % 7) - 3) * 0.01;
    const col = info.col.map(c => Math.min(1, c * tint));
    const trim = info.trim;
    const colStone = [col[0] * 0.97, col[1] * 0.95, col[2] * 0.92];
    const railCol = [0.22, 0.24, 0.27];

    let cx = 0, cz = 0, minY = 1e9, maxY = -1e9, sumY = 0;
    for (const p of ring) {
      cx += p[0]; cz += p[1];
      const py = H(p[0], p[1]);
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
      sumY += py;
    }
    cx /= ring.length; cz /= ring.length;
    const cY = H(cx, cz);
    const avgY = (sumY + cY) / (ring.length + 1);
    // 二教(吉贤)与三教(吉智)底部含 1 层架空/半地下停车场（+3.0m 拔高），其余建筑严格采用两遍平场后的低矮地基！
    const isPodium23 = b.name.startsWith('吉贤') || b.name.startsWith('吉智');
    const isCanteen3Dorm1 = b.name.startsWith('3号食堂');
    const isSanlingSideGate = (b.name === '三岭3-2栋' || b.name === '三岭3-3栋' || b.name === '三岭3-4栋');
    const padY = preBaseY.has(b) ? preBaseY.get(b) : (minY + 0.35);
    const baseY = isPodium23 ? (padY + 3.0) : padY;
    const topY = baseY + h;
    const plinthBot = Math.min(minY, padY) - 3.6;

    let signedArea = 0;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], c = ring[(i + 1) % ring.length];
      signedArea += a[0] * c[1] - c[0] * a[1];
    }
    const ccw = signedArea > 0;

    let longYaw = 0, maxEdge = -1, bestEdgeIdx = 0, secondEdgeIdx = -1, secondEdge = -1;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], c = ring[(i + 1) % ring.length];
      const len = Math.hypot(c[0] - a[0], c[1] - a[1]);
      if (len > maxEdge) {
        secondEdge = maxEdge; secondEdgeIdx = bestEdgeIdx;
        maxEdge = len; longYaw = Math.atan2(c[1] - a[1], c[0] - a[0]); bestEdgeIdx = i;
      } else if (len > secondEdge) {
        secondEdge = len; secondEdgeIdx = i;
      }
    }
    let doorsPlaced = 0;

    // 体育场看台：跳过平顶楼体挤出，改建为真正由前向后逐级抬升的 9 级彩虹阶梯露天大看台 + 白色波浪张拉膜大棚！（绝不凹陷吞没座椅！）
    if (info.cat === 'stadium') {
      const yaw = longYaw;
      const cY = Math.cos(yaw), sY = Math.sin(yaw);
      const fX = 0.878, fZ = 0.478; // 指向操场跑道方向（东南）
      // 严格对齐田径场跑道中心标高 sy，彻底消除看台前广场与红跑道之间的高差断崖与缝隙！
      const standBase = H(cx + fX * 49.0, cz + fZ * 49.0);
      // 深入地基至 -9.5m，彻底封堵看台西侧/底部与斜坡马路之间的所有缝隙与悬空漏洞！
      const botY = Math.min(minY, standBase) - 9.5;
      const tiers = 9;
      const stepD = 0.96, stepH = 0.58;
      const sections = [
        { off: -39.5, len: 19.2, col: [0.94, 0.78, 0.16], name: '北侧亮黄观赛区' },
        { off: -19.8, len: 19.2, col: [0.22, 0.62, 0.92], name: '中北天蓝观赛区' },
        { off: 0.0,   len: 19.6, col: [0.88, 0.24, 0.22], name: '中央主看台红区' },
        { off: 19.8,  len: 19.2, col: [0.22, 0.62, 0.92], name: '中南天蓝观赛区' },
        { off: 39.5,  len: 19.2, col: [0.94, 0.78, 0.16], name: '南侧亮黄观赛区' }
      ];
      const seatFaceYaw = Math.atan2(fX, -fZ);
      const trackApronY = standBase + 0.255; // 与跑道(sy+0.26)和白道牙(sy+0.29)完全齐平，零台阶零缝隙！
      // 0) 看台与田径场跑道外缘白道牙(fOff=6.9)之间无缝齐平混凝土前广场（fOff=4.4..7.3）+ 锁定下方地形绝不穿出草角
      const apA = [cx + cY * -51.5 + fX * 4.4, cz + sY * -51.5 + fZ * 4.4];
      const apB = [cx + cY * 51.5 + fX * 4.4,  cz + sY * 51.5 + fZ * 4.4];
      const apC = [cx + cY * 51.5 + fX * 7.6,  cz + sY * 51.5 + fZ * 7.6];
      const apD = [cx + cY * -51.5 + fX * 7.6, cz + sY * -51.5 + fZ * 7.6];
      if (terrain.carveBuildingPad) {
        terrain.carveBuildingPad([apA, apB, apC, apD], standBase - 0.15, { innerR: 11.5, outerR: 20.0 });
      }
      addNoFoliageBox(cx + fX * 5.8, cz + fZ * 5.8, 104.0, 5.0, yaw);
      addNoFoliageBox(cx, cz, 106.0, 15.0, yaw);
      addBox(verts, cx + fX * 5.85, botY, cz + fZ * 5.85, 103.6, trackApronY - botY, 3.0, yaw, [0.82, 0.81, 0.78], [8, 0]);
      addWalkDeck(cx + fX * 5.85, cz + fZ * 5.85, 103.8, 3.2, yaw, trackApronY + 0.02);
      // 1) 底部全封闭实心大基座 + 分段前缘矮墙（在 -29.6 / 0 / +29.6 三处留出 3.8m 宽无障碍登台入口阶梯，不再一堵死墙挡路！）
      addBox(verts, cx + fX * 0.1, botY, cz + fZ * 0.1, 102.6, (standBase + 1.06) - botY, 9.9, yaw, [0.82, 0.82, 0.80], [0, 0]);
      const wallSegs = [[-51.1, -31.5], [-27.7, -1.9], [1.9, 27.7], [31.5, 51.1]];
      for (const [s0, s1] of wallSegs) {
        const sm = (s0 + s1) * 0.5, sl = s1 - s0;
        addBox(verts, cx + cY * sm + fX * 4.75, botY, cz + sY * sm + fZ * 4.75, sl, (standBase + 1.16) - botY, 0.56, yaw, [0.92, 0.92, 0.90], [0, 0]);
      }
      // 3 处从跑道前广场直登第一排看台的实体混凝土阶梯 + 平滑斜坡
      for (const aOff of [-29.6, 0.0, 29.6]) {
        for (let st = 0; st < 4; st++) {
          const t = (st + 1) / 4;
          const sf = 6.25 - st * 0.48;
          const syStep = trackApronY + t * ((standBase + 1.08) - trackApronY);
          const sx = cx + cY * aOff + fX * sf, sz = cz + sY * aOff + fZ * sf;
          addBox(verts, sx, botY, sz, 3.8, syStep - botY, 0.56, yaw, [0.88, 0.87, 0.84], [0, 0]);
        }
        const e0x = cx + cY * aOff + fX * 6.6, e0z = cz + sY * aOff + fZ * 6.6;
        const e1x = cx + cY * aOff + fX * 4.3, e1z = cz + sY * aOff + fZ * 4.3;
        addWalkRamp(e0x, e0z, trackApronY + 0.03, e1x, e1z, standBase + 1.10, 2.0, true);
      }
      // 2) 9 级逐级向后升高实体阶梯混凝土主体 + 顶部彩色座椅面（重叠 0.16m 零缝隙！）+ 注册全部可坐观赛座位
      for (let t = 0; t < tiers; t++) {
        const fOff = 4.2 - t * stepD;
        const yTop = standBase + 1.05 + t * stepH;
        const rx = cx + fX * fOff, rz = cz + fZ * fOff;
        // 实心混凝土阶梯底座
        addBox(verts, rx, botY, rz, 102.2, yTop - botY, stepD + 0.16, yaw, [0.86, 0.86, 0.84], [0, 0]);
        // 5 大彩虹分区座椅带 + 可互动落座点
        for (const sec of sections) {
          const sx = rx + cY * sec.off, sz = rz + sY * sec.off;
          addBox(verts, sx, yTop, sz, sec.len - 0.6, 0.24, 0.66, yaw, sec.col, [0, 0]);
          const halfSpan = (sec.len - 2.2) * 0.5;
          for (let u = -halfSpan; u <= halfSpan + 0.1; u += 3.2) {
            outdoorSeats.push({
              x: sx + cY * u + fX * 0.08,
              y: yTop - 0.20,
              z: sz + sY * u + fZ * 0.08,
              yaw: seatFaceYaw,
              label: '体育场看台 · ' + sec.name + ' 第' + (t + 1) + '排'
            });
          }
        }
      }
      // 3) 后排高耸观景走廊填实顶板 + 1.15m 后背安全护栏墙 + 南北两端实心封口挡墙（零缺口、不掉坑！）
      const rearTop = standBase + 1.05 + (tiers - 1) * stepH;
      addBox(verts, cx - fX * 3.95, botY, cz - fZ * 3.95, 102.6, rearTop - botY, 1.85, yaw, [0.86, 0.86, 0.84], [0, 0]);
      addBox(verts, cx - fX * 4.65, botY, cz - fZ * 4.65, 102.8, (rearTop + 1.18) - botY, 0.68, yaw, [0.90, 0.89, 0.86], [0, 0]);
      addSolidBoxCollider(cx - fX * 4.65, cz - fZ * 4.65, 102.8, 0.72, yaw, '体育场看台后墙');
      for (const endS of [-51.1, 51.1]) {
        const ex = cx + cY * endS, ez = cz + sY * endS;
        addBox(verts, ex, botY, ez, 0.72, (rearTop + 1.18) - botY, 9.9, yaw, [0.88, 0.87, 0.84], [0, 0]);
        addSolidBoxCollider(ex, ez, 0.76, 9.9, yaw, '体育场看台侧墙');
      }
      // 注册看台整幅 9 级阶梯 + 顶层走廊防掉坑平滑行走面（可自由走上任意一排任意一个座位！）
      addWalkDeck(cx - fX * 3.95, cz - fZ * 3.95, 102.0, 1.9, yaw, rearTop + 0.04);
      addWalkRamp(cx + fX * 4.3, cz + fZ * 4.3, standBase + 1.12, cx - fX * 3.8, cz - fZ * 3.8, rearTop + 0.20, 50.6, true);
      // 5) 标志性中央 44m 高挑白色张拉膜遮阳大棚 + 5 根斜撑白钢主桅柱 + 棚下球场暖白灯条
      const roofY = rearTop + 4.3;
      addBox(verts, cx + fX * 0.4, roofY, cz + fZ * 0.4, 44.0, 0.42, 12.2, yaw, [0.97, 0.98, 1.0], [0, 0]);
      addBox(verts, cx + fX * 0.6, roofY + 0.42, cz + fZ * 0.6, 39.0, 0.34, 8.6, yaw, [1.0, 1.0, 1.0], [0, 0]);
      for (const sOff of [-20, -10, 0, 10, 20]) {
        const px = cx + cY * sOff - fX * 4.35, pz = cz + sY * sOff - fZ * 4.35;
        addBox(verts, px, rearTop, pz, 0.44, 4.6, 0.44, yaw, [0.88, 0.90, 0.93], [0, 0]);
        const lx = cx + cY * sOff + fX * 3.8, lz = cz + sY * sOff + fZ * 3.8;
        addBox(verts, lx, roofY - 0.14, lz, 2.2, 0.10, 0.35, yaw, [1.0, 0.97, 0.88], [5, 1.4]);
      }
      let minx = 1e9, maxx = -1e9, minz = 1e9, maxz = -1e9;
      for (const p of ring) {
        minx = Math.min(minx, p[0]); maxx = Math.max(maxx, p[0]);
        minz = Math.min(minz, p[1]); maxz = Math.max(maxz, p[1]);
      }
      // noBlock: true 让玩家可直接从田径场走上看台并落座观赛，后墙与两侧仍由实体围墙防穿出
      colliders.push({
        name: b.name, cat: info.cat, floors: 2, height: rearTop + 4.8 - standBase,
        baseY: standBase, topY: rearTop + 4.8, ring, cx, cz, minx, maxx, minz, maxz, noBlock: true
      });
      continue;
    }

    // 图书馆（吉星）：严格 1:1 对照实拍图定制新古典 U 形阶梯体量 ——
    // 两侧前凸 22.8m 塔楼（四道通高竖条窄窗 + 顶层四联小方窗 + 叠级石材挑檐）+ 外翼退进 20.6m 大格子窗翼楼（屋顶铁艺栏杆）
    // + 中间后撤退低 12.0m 主厅（一层突出玻璃门厅 + 顶层高窗 + 「圖 書 館」金匾额）！
    if (info.cat === 'library') {
      const L_OX = 151.85, L_OZ = -179.20;
      const L_NWX = -0.494, L_NWZ = -0.869;
      const L_RX = 0.869, L_RZ = -0.494;
      const L_YAW = Math.atan2(L_RZ, L_RX);
      const lPt = (d, lat) => [L_OX + L_NWX * d + L_RX * lat, L_OZ + L_NWZ * d + L_RZ * lat];

      const stMain = [0.92, 0.84, 0.70];   // 暖砂岩金米色新古典主墙（实拍日光与暮色皆温润厚重）
      const stLt   = [0.96, 0.89, 0.77];   // 浅米金叠级挑檐与深挑壁柱
      const stDk   = [0.79, 0.71, 0.57];   // 暖深砂岩腰线与窗档
      const stBase = [0.72, 0.64, 0.51];   // 暖色块石贴面台基（实拍底部粗面石砖裙座！）
      const glBlue = [0.10, 0.24, 0.37];   // 通透晴空蓝玻璃幕墙
      const glDark = [0.08, 0.14, 0.22];   // 窗内深影玻璃
      const frameDk = [0.16, 0.19, 0.23];  // 深炭黑铝合金窗框与屋顶栏杆
      const roofCol = [0.46, 0.44, 0.41];
      const goldLed = [1.0, 0.86, 0.50];

      // 通用辅助：在 (d0..d1, lat0..lat1) 建实心石材体块（自动向下延伸至 plinthBot 绝不浮空）
      const addLibBlock = (d0, d1, lat0, lat1, yBot, yTop, cWall, cCap) => {
        const [bx, bz] = lPt((d0 + d1) * 0.5, (lat0 + lat1) * 0.5);
        const bw = Math.abs(lat1 - lat0), bd = Math.abs(d1 - d0);
        addBox(verts, bx, yBot, bz, bw, yTop - yBot, bd, L_YAW, cWall, [0, 0]);
        if (cCap) addBox(verts, bx, yTop, bz, bw - 0.8, 0.18, bd - 0.8, L_YAW, cCap, [0, 0]);
      };
      // 辅助：在面朝 NW (+d) 的墙面 dFace 上画 3x3 精细分格大窗
      const addGridWinNW = (dFace, latC, y0, w, h) => {
        const [wx, wz] = lPt(dFace + 0.06, latC);
        addBox(verts, wx, y0, wz, w, h, 0.14, L_YAW, frameDk, [0, 0]);
        const [gx, gz] = lPt(dFace + 0.12, latC);
        addBox(verts, gx, y0 + 0.12, gz, w - 0.22, h - 0.22, 0.08, L_YAW, glBlue, [0, 0]);
        // 3x3 窗棂（2 竖 2 横）
        for (const f of [-1 / 6, 1 / 6]) {
          const [vx, vz] = lPt(dFace + 0.16, latC + w * f);
          addBox(verts, vx, y0 + 0.08, vz, 0.08, h - 0.16, 0.08, L_YAW, frameDk, [0, 0]);
        }
        for (const f of [1 / 3, 2 / 3]) {
          const [hx, hz] = lPt(dFace + 0.16, latC);
          addBox(verts, hx, y0 + h * f - 0.04, hz, w - 0.16, 0.08, 0.08, L_YAW, frameDk, [0, 0]);
        }
      };

      const H_CEN = 12.2;    // 中间「圖 書 館」主厅高度（明显退低，留出开阔天空！）
      const H_REAR = 15.6;   // 后段退台翼楼高度（自然衔接前塔楼与后门大道）
      const H_WING = 20.6;   // 左右外翼大格子窗翼楼高度
      const H_TOWER = 22.8;  // 左右内侧前凸塔楼高度（全馆最高制高点！）
      const skirtBot = Math.min(plinthBot, baseY - 12.0);

      // ---------- 1) 中间「圖 書 館」主厅 (d ∈ [-14.0, +0.3], 退低 12.2m 留出正面开阔天空) + 东南后立面连体翼楼 (d ∈ [-26.8, -14.0], 高 18.4m 对齐实拍背面！) ----------
      const H_BACK = 18.4;
      addLibBlock(-26.8, 0.3, -17.6, 17.6, skirtBot, baseY, stBase, null);
      addLibBlock(-14.2, 0.3, -17.6, 17.6, baseY, baseY + H_CEN, stMain, roofCol);
      // 东南后立面主连体翼楼（宽度覆盖全馆左右外翼 [-56.6, +61.6]，彻底封实后角空隙！）
      addLibBlock(-26.8, -14.0, -56.6, 61.6, skirtBot, baseY, stBase, null);
      addLibBlock(-26.8, -14.0, -56.6, 61.6, baseY, baseY + H_BACK, stMain, roofCol);
      // 突出一层全落地蓝玻大门厅 (d ∈ [0.3, +5.4], lat ∈ [-14.2, +14.2], 高 5.6m)
      addLibBlock(0.3, 5.4, -14.2, 14.2, baseY - 0.8, baseY + 5.65, stMain, roofCol);
      // 门厅正面通高玻璃幕墙与厚实石柱
      const [fgx, fgz] = lPt(5.46, 0);
      addBox(verts, fgx, baseY + 0.15, fgz, 25.0, 4.75, 0.16, L_YAW, glBlue, [0, 0]);
      for (const pLat of [-13.3, -9.2, -3.5, 3.5, 9.2, 13.3]) {
        const [px, pz] = lPt(5.48, pLat);
        addBox(verts, px, baseY, pz, (Math.abs(pLat) > 12 ? 1.85 : 1.05), 5.65, 0.52, L_YAW, stLt, [0, 0]);
      }
      // 门厅内部玻璃横竖格栅
      for (const mLat of [-11.2, -6.35, -1.6, 1.6, 6.35, 11.2]) {
        const [mx, mz] = lPt(5.54, mLat);
        addBox(verts, mx, baseY + 0.15, mz, 0.09, 4.72, 0.08, L_YAW, frameDk, [0, 0]);
      }
      const [mhx, mhz] = lPt(5.54, 0);
      addBox(verts, mhx, baseY + 3.25, mhz, 24.8, 0.12, 0.10, L_YAW, frameDk, [0, 0]);
      // 门厅顶厚重叠级檐口
      const [fcx, fcz] = lPt(2.9, 0);
      addBox(verts, fcx, baseY + 5.35, fcz, 29.2, 0.42, 5.65, L_YAW, stLt, [0, 0]);
      addBox(verts, fcx, baseY + 5.75, fcz, 29.7, 0.34, 5.95, L_YAW, stMain, [0, 0]);
      // 中厅二层小方高窗列 (y = baseY + 6.5..7.9)
      for (let wi = 0; wi < 11; wi++) {
        const wLat = -14.0 + wi * 2.8;
        const [wx, wz] = lPt(0.38, wLat);
        addBox(verts, wx, baseY + 6.45, wz, 1.38, 1.35, 0.16, L_YAW, frameDk, [0, 0]);
        addBox(verts, wx + L_NWX * 0.06, baseY + 6.55, wz + L_NWZ * 0.06, 1.18, 1.15, 0.08, L_YAW, glDark, [0, 0]);
      }
      // 中厅上檐叠级新古典额枋 + 顶线金光灯带（预留平坦石面挂「圖 書 館」金匾！）
      const [ccx, ccz] = lPt(0.55, 0);
      addBox(verts, ccx, baseY + 8.35, ccz, 35.6, 0.36, 0.65, L_YAW, stLt, [0, 0]);
      addBox(verts, ccx, baseY + H_CEN - 0.65, ccz, 35.8, 0.46, 0.80, L_YAW, stLt, [0, 0]);
      addBox(verts, ccx, baseY + H_CEN - 0.15, ccz, 36.2, 0.56, 1.05, L_YAW, stMain, [0, 0]);
      addBox(verts, ccx + L_NWX * 0.55, baseY + H_CEN + 0.35, ccz + L_NWZ * 0.55, 36.0, 0.14, 0.12, L_YAW, goldLed, [7, 1.15]);
      // 东南后立面 (d = -26.8)：实拍同款三层柱廊大窗 + 顶层小方窗列 + 叠级石檐 + 顶沿金光灯带！
      const [bcx, bcz] = lPt(-27.0, 2.5);
      addBox(verts, bcx, baseY + 13.6, bcz, 99.6, 0.44, 0.72, L_YAW, stLt, [0, 0]);
      addBox(verts, bcx, baseY + H_BACK - 0.7, bcz, 100.0, 0.50, 0.90, L_YAW, stLt, [0, 0]);
      addBox(verts, bcx, baseY + H_BACK - 0.15, bcz, 100.4, 0.45, 1.05, L_YAW, stMain, [0, 0]);
      addBox(verts, bcx - L_NWX * 0.55, baseY + H_BACK + 0.15, bcz - L_NWZ * 0.55, 99.0, 0.14, 0.12, L_YAW, goldLed, [7, 1.25]);
      for (let bi = 0; bi < 14; bi++) {
        const bLat = -44.0 + bi * 7.1;
        const [bx, bz] = lPt(-26.86, bLat);
        for (let fl = 0; fl < 3; fl++) {
          addBox(verts, bx, baseY + 0.8 + fl * 4.2, bz, 4.4, 3.25, 0.16, L_YAW, glBlue, [0, 0]);
        }
        // 后立面顶层每跨双小窗 + 竖向壁柱
        for (const sOff of [-1.45, 1.45]) {
          const [ax, az] = lPt(-26.88, bLat + sOff);
          addBox(verts, ax, baseY + 14.55, az, 1.15, 2.25, 0.16, L_YAW, glDark, [0, 0]);
        }
        const [px, pz] = lPt(-26.95, bLat - 3.55);
        addBox(verts, px, baseY, pz, 0.92, H_BACK - 0.6, 0.42, L_YAW, stLt, [0, 0]);
      }

      // ---------- 2) 左右对称两翼：前内双塔 + 外侧大窗翼楼 + 东西长侧面双角塔与凹进阅览柱廊（1:1 对照操场夜景实拍！） ----------
      for (const side of [-1, 1]) {
        const tIn = (side < 0) ? -15.8 : 16.0;
        const tOut = (side < 0) ? -34.2 : 34.4;
        const wOut = (side < 0) ? -56.6 : 61.6;
        const tLat0 = Math.min(tIn, tOut), tLat1 = Math.max(tIn, tOut);
        const wLat0 = Math.min(tOut, wOut), wLat1 = Math.max(tOut, wOut);
        const tLatC = (tLat0 + tLat1) * 0.5;
        const tW = tLat1 - tLat0; // ~18.4m
        const wLatC = (wLat0 + wLat1) * 0.5;
        const wW = wLat1 - wLat0; // ~22.4m (左) / 27.2m (右)
        const innerN = -side; // 面向中庭的 lat 方向
        const outerN = side;  // 面向外侧操场/三食堂的 lat 方向

        // 2a. 内侧中庭退台连廊 + 左右翼中腹填实体块 (d ∈ [-14.5, +26.2], 完整填补左右两翼内部空地与天井！)
        const mLat0 = Math.min(tIn, wOut), mLat1 = Math.max(tIn, wOut);
        addLibBlock(-14.5, 26.2, mLat0, mLat1, skirtBot, baseY, stBase, null);
        addLibBlock(-14.5, 26.2, mLat0, mLat1, baseY, baseY + H_REAR, stMain, roofCol);
        // 后段面向中庭的内侧壁柱与落地大窗 (lat = tIn)
        for (let di = 0; di < 5; di++) {
          const dW = 3.2 + di * 4.6;
          const [ix, iz] = lPt(dW, tIn + innerN * 0.08);
          addBox(verts, ix, baseY + 0.5, iz, 0.16, 11.4, 2.35, L_YAW, glBlue, [0, 0]);
          const [px, pz] = lPt(dW - 2.3, tIn + innerN * 0.18);
          addBox(verts, px, baseY, pz, 0.45, H_REAR, 0.72, L_YAW, stLt, [0, 0]);
        }
        const [rcx, rcz] = lPt(13.0, tIn + innerN * 0.25);
        addBox(verts, rcx, baseY + H_REAR - 0.6, rcz, 0.72, 0.55, 26.6, L_YAW, stLt, [0, 0]);
        addBox(verts, rcx, baseY + H_REAR - 0.1, rcz, 0.96, 0.45, 27.0, L_YAW, stMain, [0, 0]);

        // 2b. 前凸内侧双塔楼 (d ∈ [25.6, 49.8], 高 H_TOWER = 22.8m，正面最具标志性的左右双塔！)
        addLibBlock(25.6, 49.8, tLat0, tLat1, skirtBot, baseY, stBase, null);
        addLibBlock(25.6, 49.8, tLat0, tLat1, baseY, baseY + H_TOWER, stMain, roofCol);

        // 塔楼正面 (d = 49.8) 实拍 1:1 构图：4 条三层通高窄长蓝玻竖窗 + 5 根宽厚砂岩壁柱 + 顶层 4 个对应窄方窗！
        const nSlit = 4;
        const slitSpan = tW - 4.6;
        for (let si = 0; si < nSlit; si++) {
          const sLat = tLatC - slitSpan * 0.5 + (si + 0.5) * (slitSpan / nSlit);
          const [sx, sz] = lPt(49.85, sLat);
          addBox(verts, sx, baseY + 0.6, sz, 1.48, 13.9, 0.22, L_YAW, frameDk, [0, 0]);
          addBox(verts, sx + L_NWX * 0.08, baseY + 0.72, sz + L_NWZ * 0.08, 1.18, 13.66, 0.10, L_YAW, glBlue, [0, 0]);
          for (const fy of [4.8, 9.6]) {
            addBox(verts, sx + L_NWX * 0.13, baseY + fy, sz + L_NWZ * 0.13, 1.38, 0.44, 0.14, L_YAW, stDk, [0, 0]);
          }
          addBox(verts, sx, baseY + 16.0, sz, 1.42, 3.0, 0.22, L_YAW, frameDk, [0, 0]);
          addBox(verts, sx + L_NWX * 0.08, baseY + 16.12, sz + L_NWZ * 0.08, 1.14, 2.76, 0.10, L_YAW, glBlue, [0, 0]);
        }
        for (let pi = 0; pi <= nSlit; pi++) {
          const pLat = tLatC - slitSpan * 0.5 + pi * (slitSpan / nSlit);
          const isCorner = (pi === 0 || pi === nSlit);
          const pW = isCorner ? 2.15 : 1.35;
          const pLatAdj = isCorner ? (pLat + (pi === 0 ? -0.55 : 0.55)) : pLat;
          const [px, pz] = lPt(49.94, pLatAdj);
          addBox(verts, px, baseY, pz, pW, 19.8, 0.48, L_YAW, stLt, [0, 0]);
        }
        for (let di = 0; di < 5; di++) {
          const dS = 28.4 + di * 4.55;
          const [ix, iz] = lPt(dS, tIn + innerN * 0.06);
          addBox(verts, ix, baseY + 0.6, iz, 0.22, 13.9, 1.42, L_YAW, frameDk, [0, 0]);
          addBox(verts, ix + L_RX * innerN * 0.08, baseY + 0.72, iz + L_RZ * innerN * 0.08, 0.10, 13.66, 1.14, L_YAW, glBlue, [0, 0]);
          addBox(verts, ix, baseY + 16.0, iz, 0.22, 3.0, 1.36, L_YAW, frameDk, [0, 0]);
          addBox(verts, ix + L_RX * innerN * 0.08, baseY + 16.12, iz + L_RZ * innerN * 0.08, 0.10, 2.76, 1.10, L_YAW, glBlue, [0, 0]);
          const [px, pz] = lPt(dS - 2.25, tIn + innerN * 0.18);
          addBox(verts, px, baseY, pz, 0.46, 19.8, 1.25, L_YAW, stLt, [0, 0]);
        }
        const [tcx, tcz] = lPt(37.7, tLatC);
        addBox(verts, tcx, baseY + 14.55, tcz, tW + 1.05, 0.48, 25.15, L_YAW, stLt, [0, 0]);
        addBox(verts, tcx, baseY + 15.03, tcz, tW + 1.45, 0.44, 25.55, L_YAW, stMain, [0, 0]);
        addBox(verts, tcx, baseY + 15.47, tcz, tW + 0.90, 0.28, 25.00, L_YAW, stDk, [0, 0]);
        addBox(verts, tcx, baseY + 19.45, tcz, tW + 1.10, 0.42, 25.25, L_YAW, stDk, [0, 0]);
        addBox(verts, tcx, baseY + 19.87, tcz, tW + 1.65, 0.56, 25.80, L_YAW, stLt, [0, 0]);
        addBox(verts, tcx, baseY + 20.43, tcz, tW + 0.95, 1.55, 25.05, L_YAW, stMain, [0, 0]);
        addBox(verts, tcx, baseY + 21.98, tcz, tW + 1.50, 0.44, 25.60, L_YAW, stLt, [0, 0]);
        addBox(verts, tcx, baseY + 22.42, tcz, tW + 0.72, 0.65, 24.82, L_YAW, stMain, [0, 0]);
        const [tlx, tlz] = lPt(50.58, tLatC);
        addBox(verts, tlx, baseY + 22.22, tlz, tW + 1.4, 0.16, 0.14, L_YAW, goldLed, [7, 1.38]);
        addBox(verts, tlx, baseY + 20.08, tlz, tW + 1.5, 0.14, 0.14, L_YAW, goldLed, [7, 1.28]);
        // 2026实拍还原：图书馆两翼前塔顶檐横排书法大字「吉星」
        if (signage) {
          const [jx, jz] = lPt(50.45, tLatC);
          signage.addSignQuad(jx, baseY + 21.20, jz, 5.2, 1.45, L_NWX, L_NWZ, 'h_jixing', 0.12);
        }
        // 塔楼正面左右包角 + 壁柱「通高竖向暖金 LED 灯条」（从 20m 檐口笔直亮到地面，夜间轮廓璀璨挺拔！）
        for (const vLat of [tLat0 + 0.15, tLatC, tLat1 - 0.15]) {
          const [vlx, vlz] = lPt(50.28, vLat);
          addBox(verts, vlx, baseY + 0.5, vlz, 0.16, 19.65, 0.16, L_YAW, goldLed, [7, 1.42]);
        }
        // 塔楼面向中庭的内侧面 (lat = tIn)：同步延伸双道水平金光灯带 + 首尾 3 道通高竖向金光灯条！
        const [ilx, ilz] = lPt(37.7, tIn + innerN * 0.72);
        addBox(verts, ilx, baseY + 22.22, ilz, 0.14, 0.16, 25.0, L_YAW, goldLed, [7, 1.35]);
        addBox(verts, ilx, baseY + 20.08, ilz, 0.14, 0.14, 25.2, L_YAW, goldLed, [7, 1.25]);
        for (const vD of [26.2, 37.7, 49.4]) {
          const [ivx, ivz] = lPt(vD, tIn + innerN * 0.52);
          addBox(verts, ivx, baseY + 0.5, ivz, 0.16, 19.65, 0.16, L_YAW, goldLed, [7, 1.38]);
        }
        // 中庭后段退台走廊外缘竖向小灯条与顶线灯带
        const [clx, clz] = lPt(13.0, tIn + innerN * 0.62);
        addBox(verts, clx, baseY + H_REAR + 0.22, clz, 0.14, 0.14, 26.2, L_YAW, goldLed, [7, 1.25]);
        for (const cD of [1.2, 13.0, 24.8]) {
          const [cvx, cvz] = lPt(cD, tIn + innerN * 0.45);
          addBox(verts, cvx, baseY + 0.5, cvz, 0.14, H_REAR - 0.8, 0.14, L_YAW, goldLed, [7, 1.30]);
        }

        // 2c. 外侧退进大格子窗前翼楼 (d ∈ [25.6, 48.5]，高 H_WING = 20.6m，正面大 3x3 蓝玻格子窗 + 屋顶铁艺护栏！)
        addLibBlock(25.6, 48.5, wLat0, wLat1, skirtBot, baseY, stBase, null);
        addLibBlock(25.6, 48.5, wLat0, wLat1, baseY, baseY + H_WING, stMain, roofCol);

        const nBays = (side < 0) ? 4 : 5;
        const bayW = (wW - 1.8) / nBays;
        for (let bi = 0; bi < nBays; bi++) {
          const bLat = wLat0 + 0.9 + (bi + 0.5) * bayW;
          const winW = Math.min(3.85, bayW - 1.35);
          for (let fl = 0; fl < 3; fl++) {
            addGridWinNW(48.5, bLat, baseY + 0.75 + fl * 4.55, winW, 3.65);
          }
          for (const sOff of [-0.26, 0.26]) {
            const [ax, az] = lPt(48.58, bLat + bayW * sOff);
            addBox(verts, ax, baseY + 15.85, az, 1.12, 2.35, 0.20, L_YAW, frameDk, [0, 0]);
            addBox(verts, ax + L_NWX * 0.08, baseY + 15.96, az + L_NWZ * 0.08, 0.88, 2.12, 0.10, L_YAW, glBlue, [0, 0]);
          }
        }
        for (let pi = 0; pi <= nBays; pi++) {
          const pLat = wLat0 + 0.9 + pi * bayW;
          const [px, pz] = lPt(48.62, pLat);
          addBox(verts, px, baseY, pz, 0.95, 18.6, 0.34, L_YAW, stLt, [0, 0]);
        }
        for (const fy of [4.85, 9.40]) {
          const [fx, fz] = lPt(48.60, wLatC);
          addBox(verts, fx, baseY + fy, fz, wW + 0.3, 0.32, 0.36, L_YAW, stDk, [0, 0]);
        }
        const [wcx, wcz] = lPt(37.05, wLatC);
        addBox(verts, wcx, baseY + 14.35, wcz, wW + 0.95, 0.44, 23.7, L_YAW, stLt, [0, 0]);
        addBox(verts, wcx, baseY + 14.79, wcz, wW + 1.25, 0.38, 24.0, L_YAW, stMain, [0, 0]);
        addBox(verts, wcx, baseY + 18.45, wcz, wW + 1.05, 0.42, 23.8, L_YAW, stDk, [0, 0]);
        addBox(verts, wcx, baseY + 18.87, wcz, wW + 1.45, 0.50, 24.2, L_YAW, stLt, [0, 0]);
        addBox(verts, wcx, baseY + 19.37, wcz, wW + 0.85, 1.05, 23.5, L_YAW, stMain, [0, 0]);
        addBox(verts, wcx, baseY + 20.42, wcz, wW + 1.20, 0.30, 23.9, L_YAW, stLt, [0, 0]);
        const [rlx, rlz] = lPt(48.45, wLatC);
        addBox(verts, rlx, baseY + H_WING + 0.82, rlz, wW - 0.6, 0.08, 0.08, L_YAW, frameDk, [0, 0]);
        // 外翼正面顶檐双道暖金灯带 + 两侧及中跨通高竖向暖金 LED 灯条！
        const [wlx, wlz] = lPt(49.18, wLatC);
        addBox(verts, wlx, baseY + 20.52, wlz, wW + 1.1, 0.15, 0.14, L_YAW, goldLed, [7, 1.35]);
        addBox(verts, wlx, baseY + 19.04, wlz, wW + 1.2, 0.14, 0.14, L_YAW, goldLed, [7, 1.25]);
        for (let pi = 0; pi <= nBays; pi += 2) {
          const pLat = wLat0 + 0.9 + pi * bayW;
          const [wvx, wvz] = lPt(48.88, pLat);
          addBox(verts, wvx, baseY + 0.5, wvz, 0.15, 18.6, 0.15, L_YAW, goldLed, [7, 1.36]);
        }
        const nRailP = Math.max(6, Math.floor(wW / 2.2));
        for (let ri = 0; ri <= nRailP; ri++) {
          const rLat = wLat0 + 0.5 + (ri / nRailP) * (wW - 1.0);
          const [rpx, rpz] = lPt(48.45, rLat);
          addBox(verts, rpx, baseY + H_WING + 0.05, rpz, 0.06, 0.80, 0.06, L_YAW, frameDk, [0, 0]);
        }

        // 2d. 东西长侧面全立面（1:1 复刻田径场视角夜景实拍图！）：
        //     前后两端各凸出 22.8m 高角塔（通高窄竖窗 + 顶层竖窗 + 双道暖金勾边灯带 + 后角通高竖直金光灯带！）
        //     中间段凹进 1.2m、高 20.6m 宏伟阅览柱廊（三层内透暖光大玻璃窗 + 连续顶层阁楼小窗 + 阶梯折线双道暖金灯带！）
        const sideInLat = (side < 0) ? -45.5 : 50.5;
        const sideMidLat = wOut;                 // 中间凹进段外墙面 (-56.6 / +61.6)
        const sidePavLat = wOut + outerN * 1.15; // 前后两座外角塔凸出外墙面 (-57.75 / +62.75)

        // 中间凹进长侧面主体：上层阁楼微退(sideMidLat)，下三层宏伟柱廊外凸 +0.75m 形成实拍标志性两阶退台！
        const sm0 = Math.min(sideInLat, sideMidLat), sm1 = Math.max(sideInLat, sideMidLat);
        addLibBlock(-4.5, 31.5, sm0, sm1, skirtBot, baseY + 1.55, stBase, null);
        addLibBlock(-4.5, 31.5, sm0, sm1, baseY + 1.55, baseY + H_WING, stMain, roofCol);
        // 下三层外凸柱廊裙房顶檐 (d ∈ [-1.5, +28.5], 外凸 +0.78m, 高 14.8m，复刻黄昏实拍右侧退台檐口！)
        const [lpcx, lpcz] = lPt(13.5, sideMidLat + outerN * 0.42);
        addBox(verts, lpcx, baseY + 14.30, lpcz, 1.48, 0.55, 30.8, L_YAW, stLt, [0, 0]);
        addBox(verts, lpcx, baseY + 14.85, lpcz, 1.72, 0.46, 31.2, L_YAW, stMain, [0, 0]);
        addBox(verts, lpcx, baseY + 15.31, lpcz, 1.38, 0.28, 30.5, L_YAW, stDk, [0, 0]);
        // 中间段 6 跨三层阅览室深凹柱廊大窗（带夜间柔和暖光内透窗格！）+ 12 个连续顶层退进阁楼窄窗
        for (let di = 0; di < 6; di++) {
          const dBay = -1.2 + di * 5.65;
          for (let fl = 0; fl < 3; fl++) {
            const [ox, oz] = lPt(dBay, sideMidLat + outerN * 0.08);
            addBox(verts, ox, baseY + 1.35 + fl * 4.30, oz, 0.22, 3.65, 4.15, L_YAW, frameDk, [0, 0]);
            // 夜间柔和阅读室内透光（2/3层窗格透出温暖微光，1:1 还原操场望去的图书馆夜色！）
            const litWin = (fl >= 1 && (di % 2 === 0 || fl === 1));
            addBox(verts, ox + L_RX * outerN * 0.08, baseY + 1.49 + fl * 4.30, oz + L_RZ * outerN * 0.08, 0.10, 3.35, 3.85, L_YAW,
              litWin ? [0.22, 0.31, 0.36] : glBlue, litWin ? [5, 0.22] : [0, 0]);
            if (litWin) {
              addBox(verts, ox + L_RX * outerN * 0.11, baseY + 4.38 + fl * 4.30, oz + L_RZ * outerN * 0.11, 0.06, 0.14, 3.4, L_YAW, [0.95, 0.92, 0.78], [5, 0.75]);
            }
          }
          // 每跨顶部 2 个连续小竖窗 (y = baseY + 15.95..18.45) + 退进层间细壁柱
          for (const dOff of [-1.4, 1.4]) {
            const [ax, az] = lPt(dBay + dOff, sideMidLat + outerN * 0.08);
            addBox(verts, ax, baseY + 15.95, az, 0.20, 2.50, 1.15, L_YAW, frameDk, [0, 0]);
            addBox(verts, ax + L_RX * outerN * 0.08, baseY + 16.07, az + L_RZ * outerN * 0.08, 0.10, 2.25, 0.92, L_YAW, glDark, [0, 0]);
          }
          // 下三层深挑 1.15m 粗壮方柱廊壁柱（产生实拍强烈纵向阴影凹槽！）
          const [px, pz] = lPt(dBay - 2.82, sideMidLat + outerN * 0.56);
          addBox(verts, px, baseY, pz, 1.15, 14.35, 1.22, L_YAW, stLt, [0, 0]);
          // 顶层阁楼对应深壁柱
          const [apx, apz] = lPt(dBay - 2.82, sideMidLat + outerN * 0.24);
          addBox(verts, apx, baseY + 15.5, apz, 0.52, 3.4, 0.96, L_YAW, stLt, [0, 0]);
        }
        // 中间凹进段顶冠双叠挑檐 + 实拍同款双道连续暖金夜景 LED 灯带！
        const [smcx, smcz] = lPt(13.5, sideMidLat + outerN * 0.32);
        addBox(verts, smcx, baseY + 18.85, smcz, 1.08, 0.50, 36.4, L_YAW, stLt, [0, 0]);
        addBox(verts, smcx, baseY + 20.32, smcz, 1.24, 0.46, 36.4, L_YAW, stLt, [0, 0]);
        const [smLx, smLz] = lPt(13.5, sideMidLat + outerN * 0.90);
        addBox(verts, smLx, baseY + 20.52, smLz, 0.16, 0.16, 36.2, L_YAW, goldLed, [7, 1.45]);
        addBox(verts, smLx, baseY + 19.05, smLz, 0.16, 0.14, 36.2, L_YAW, goldLed, [7, 1.30]);

        // 前后两座凸出外角塔楼（前外角塔 d ∈ [31.5, 48.5] + 后外角塔 d ∈ [-26.8, -4.5]，均高 H_TOWER = 22.8m！）
        const sp0 = Math.min(sideInLat, sidePavLat), sp1 = Math.max(sideInLat, sidePavLat);
        const sideTowers = [
          { d0: 31.5, d1: 48.5, nSl: 5, isRear: false },
          { d0: -26.8, d1: -4.5, nSl: 6, isRear: true }
        ];
        for (const st of sideTowers) {
          const stD = st.d1 - st.d0, stDC = (st.d0 + st.d1) * 0.5;
          const stW2 = sp1 - sp0, stLatC2 = (sp0 + sp1) * 0.5;
          // 粗石贴面裙座 (1.55m) + 暖砂岩高耸塔身
          addLibBlock(st.d0, st.d1, sp0, sp1, skirtBot, baseY + 1.55, stBase, null);
          addLibBlock(st.d0, st.d1, sp0, sp1, baseY + 1.55, baseY + H_TOWER, stMain, roofCol);

          // 角塔侧面 1:1 复刻黄昏近景实拍：5~6 道极深凹窄竖条窗 + 深挑 1.15m 雕塑感宽石翼壁柱 + 顶层对应深凹窄窗！
          const spanD = stD - 4.2;
          for (let si = 0; si < st.nSl; si++) {
            const sD = stDC - spanD * 0.5 + (si + 0.5) * (spanD / st.nSl);
            const [sx, sz] = lPt(sD, sidePavLat + outerN * 0.06);
            addBox(verts, sx, baseY + 1.45, sz, 0.22, 13.15, 1.36, L_YAW, frameDk, [0, 0]);
            addBox(verts, sx + L_RX * outerN * 0.08, baseY + 1.55, sz + L_RZ * outerN * 0.08, 0.10, 12.95, 1.10, L_YAW, glBlue, [0, 0]);
            for (const fy of [5.4, 10.0]) {
              addBox(verts, sx + L_RX * outerN * 0.13, baseY + fy, sz + L_RZ * outerN * 0.13, 0.14, 0.36, 1.26, L_YAW, stDk, [0, 0]);
            }
            // 偶有微微外推的透气亮窗扇（黄昏实拍中灵动的小细节！）
            if (si === 2 || si === 3) {
              addBox(verts, sx + L_RX * outerN * 0.32, baseY + (si === 2 ? 7.2 : 10.8), sz + L_RZ * outerN * 0.32, 0.34, 1.05, 0.42, L_YAW, [0.82, 0.86, 0.90], [0, 0]);
            }
            addBox(verts, sx, baseY + 15.95, sz, 0.22, 3.20, 1.32, L_YAW, frameDk, [0, 0]);
            addBox(verts, sx + L_RX * outerN * 0.08, baseY + 16.07, sz + L_RZ * outerN * 0.08, 0.10, 2.95, 1.06, L_YAW, glDark, [0, 0]);
          }
          // 雕塑感 1.15m 深挑立柱翼墙（从 1.55m 石裙座直通 19.6m 顶檐，造就实拍极具辨识度的深竖影律动！）
          for (let pi = 0; pi <= st.nSl; pi++) {
            const pD = stDC - spanD * 0.5 + pi * (spanD / st.nSl);
            const isEnd = (pi === 0 || pi === st.nSl);
            const [px, pz] = lPt(pD, sidePavLat + outerN * 0.55);
            addBox(verts, px, baseY + 1.45, pz, 1.12, 18.15, isEnd ? 2.25 : 1.18, L_YAW, stLt, [0, 0]);
            // 石裙座下方延续粗石柱墩
            addBox(verts, px, skirtBot, pz, 1.18, (baseY + 1.55) - skirtBot, isEnd ? 2.32 : 1.24, L_YAW, stBase, [6, 0]);
          }
          // 后角塔南立面 (d = -26.8) 同步配深挑壁柱与竖条窗，转角如雕塑般立体！
          if (st.isRear) {
            for (let ri = 0; ri < 4; ri++) {
              const rLat = sp0 + 1.8 + (ri + 0.5) * ((stW2 - 3.6) / 4);
              const [rx, rz] = lPt(-26.88, rLat);
              addBox(verts, rx, baseY + 1.45, rz, 1.28, 13.15, 0.22, L_YAW, glBlue, [0, 0]);
              addBox(verts, rx, baseY + 15.95, rz, 1.22, 3.20, 0.22, L_YAW, glDark, [0, 0]);
              const [rpx, rpz] = lPt(-27.32, sp0 + 1.8 + ri * ((stW2 - 3.6) / 4));
              addBox(verts, rpx, baseY + 1.45, rpz, 1.05, 18.15, 0.96, L_YAW, stLt, [0, 0]);
            }
          }
          // 角塔四面环绕式深挑双叠腰檐与多层重檐冠顶（精准包住 1.12m 深挑石翼！）
          const [ptcx, ptcz] = lPt(stDC, stLatC2 + outerN * 0.45);
          addBox(verts, ptcx, baseY + 14.55, ptcz, stW2 + 1.65, 0.50, stD + 1.15, L_YAW, stLt, [0, 0]);
          addBox(verts, ptcx, baseY + 15.05, ptcz, stW2 + 1.95, 0.44, stD + 1.45, L_YAW, stMain, [0, 0]);
          addBox(verts, ptcx, baseY + 19.35, ptcz, stW2 + 1.70, 0.44, stD + 1.20, L_YAW, stDk, [0, 0]);
          addBox(verts, ptcx, baseY + 19.79, ptcz, stW2 + 2.25, 0.56, stD + 1.75, L_YAW, stLt, [0, 0]);
          addBox(verts, ptcx, baseY + 20.35, ptcz, stW2 + 1.45, 1.60, stD + 1.05, L_YAW, stMain, [0, 0]);
          addBox(verts, ptcx, baseY + 21.95, ptcz, stW2 + 2.10, 0.46, stD + 1.60, L_YAW, stLt, [0, 0]);
          addBox(verts, ptcx, baseY + 22.41, ptcz, stW2 + 1.25, 0.65, stD + 0.85, L_YAW, stMain, [0, 0]);

          // 实拍灵魂细节：角塔顶部与腰部双道璀璨暖金勾边 LED 灯带 + 后外角通高垂直金光灯柱！
          const [ptLx, ptLz] = lPt(stDC, sidePavLat + outerN * 1.56);
          addBox(verts, ptLx, baseY + 22.24, ptLz, 0.16, 0.16, stD + 1.55, L_YAW, goldLed, [7, 1.50]);
          addBox(verts, ptLx, baseY + 20.04, ptLz, 0.16, 0.15, stD + 1.68, L_YAW, goldLed, [7, 1.38]);
          const stepD = st.isRear ? st.d1 : st.d0;
          const [jLx, jLz] = lPt(stepD, sidePavLat + outerN * 1.56);
          addBox(verts, jLx, baseY + 20.48, jLz, 0.16, 1.82, 0.16, L_YAW, goldLed, [7, 1.45]);
          // 角塔前后端转角均配通高竖直金色灯条（左右两侧夜间立体层次拉满！）
          const outerEdgeD = st.isRear ? (st.d0 - 0.80) : (st.d1 + 0.45);
          const [vLx, vLz] = lPt(outerEdgeD, sidePavLat + outerN * 1.56);
          addBox(verts, vLx, baseY + 0.4, vLz, 0.18, 19.75, 0.18, L_YAW, goldLed, [7, 1.50]);
          const [vInX, vInZ] = lPt(stepD, sidePavLat + outerN * 1.20);
          addBox(verts, vInX, baseY + 0.4, vInZ, 0.16, 19.65, 0.16, L_YAW, goldLed, [7, 1.38]);
          if (st.isRear) {
            const [rLx, rLz] = lPt(st.d0 - 0.85, stLatC2 + outerN * 0.45);
            addBox(verts, rLx, baseY + 22.24, rLz, stW2 + 1.95, 0.16, 0.16, L_YAW, goldLed, [7, 1.45]);
            addBox(verts, rLx, baseY + 20.04, rLz, stW2 + 2.10, 0.15, 0.16, L_YAW, goldLed, [7, 1.35]);
          }
        }
      }

      let minx = 1e9, maxx = -1e9, minz = 1e9, maxz = -1e9;
      for (const p of ring) {
        minx = Math.min(minx, p[0]); maxx = Math.max(maxx, p[0]);
        minz = Math.min(minz, p[1]); maxz = Math.max(maxz, p[1]);
      }
      colliders.push({
        name: b.name, cat: info.cat, floors: 6, height: H_CEN,
        baseY, topY: baseY + H_CEN, ring, cx, cz, minx, maxx, minz, maxz
      });
      continue;
    }

    // 综合楼（吉美）：1:1 复刻实拍图新古典三段式建筑体量 ——
    // 东翼主楼(6层 18.6m + 粗壮转角石墩 + 细密竖柱 + 1F/5F双道突出腰线 + 屋顶空调机组)
    // + 中央架空过街连桥(底净空 6.2m，顶高 16.4m，正中通高深蓝灰落地大玻璃幕墙 + 两侧细密竖柱)
    // + 西翼主楼(6层 18.6m + 屋顶高挑玻璃采光天窗棚 + 空调机组阵列 + 靠中庭转角竖排「综合楼」石碑)
    if (b.name === '吉美' && ring.length === 12) {
      const H_WING = 18.6;
      const H_BRIDGE_BOT = 6.2;
      const H_BRIDGE_TOP = 16.4;
      const wingCol = [0.91, 0.86, 0.75];
      const podiumCol = [0.80, 0.78, 0.74];
      const roofCol = [0.34, 0.36, 0.39];
      const trimCol = [0.95, 0.91, 0.82];
      const parapetCol = [0.89, 0.84, 0.73];
      const goldLed = [1.0, 0.88, 0.54];
      const botBuried = Math.min(minY, baseY) - 6.5;

      function buildJimeiWing(p0, p1, p2, p3, hasSkylight, wingTag) {
        const wPts = [p0, p1, p2, p3];
        const wCx = (p0[0] + p1[0] + p2[0] + p3[0]) * 0.25;
        const wCz = (p0[1] + p1[1] + p2[1] + p3[1]) * 0.25;
        const uDx = p3[0] - p0[0], uDz = p3[1] - p0[1];
        const uLen = Math.hypot(uDx, uDz) || 1;
        const vDx = p1[0] - p0[0], vDz = p1[1] - p0[1];
        const vLen = Math.hypot(vDx, vDz) || 1;
        const ux = uDx / uLen, uz = uDz / uLen;
        const vx = vDx / vLen, vz = vDz / vLen;
        const wYaw = Math.atan2(uz, ux);
        const atW = (lu, lv) => [wCx + ux * lu + vx * lv, wCz + uz * lu + vz * lv];

        // 1) 外扩 2.4m 实心抬高台地基座
        addBox(verts, wCx, botBuried, wCz, uLen + 4.8, (baseY + 0.12) - botBuried, vLen + 4.8, wYaw, podiumCol, [6, 0]);
        addBox(verts, wCx, baseY + 0.08, wCz, uLen + 4.9, 0.14, vLen + 4.9, wYaw, [0.86, 0.84, 0.80], [0, 0]);

        // 2) 四周 6 层新古典立面（粗壮转角石墩 + 2.6m 细密通高竖柱 + 1F/5F 突出双腰线 + 顶层女儿墙挑檐）
        const wTop = baseY + H_WING;
        let uAcc = 0;
        for (let i = 0; i < 4; i++) {
          const a = wPts[i], c = wPts[(i + 1) % 4];
          let nx = c[1] - a[1], nz = -(c[0] - a[0]);
          const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
          if ((a[0] + c[0]) * 0.5 * nx + (a[1] + c[1]) * 0.5 * nz < wCx * nx + wCz * nz) { nx = -nx; nz = -nz; }
          const segL = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
          const dx = (c[0] - a[0]) / segL, dz = (c[1] - a[1]) / segL;
          const eYaw = Math.atan2(dz, dx);
          const u0 = uAcc, u1 = uAcc + segL; uAcc = u1;
          const cBot = [wingCol[0] * 0.89, wingCol[1] * 0.88, wingCol[2] * 0.86];
          const cTop = [wingCol[0] * 1.02, wingCol[1] * 1.02, wingCol[2] * 1.00];
          const n = [nx, 0, nz], pr = [1, 6];
          tri(verts, [a[0], baseY, a[1]], [c[0], baseY, c[1]], [c[0], wTop, c[1]], n, cBot, cBot, cTop, [u0, 0], [u1, 0], [u1, H_WING], pr);
          tri(verts, [a[0], baseY, a[1]], [c[0], wTop, c[1]], [a[0], wTop, a[1]], n, cBot, cTop, cTop, [u0, 0], [u1, H_WING], [u0, H_WING], pr);

          // 两端粗壮转角宽石墩（1:1 复刻实拍图厚重框柱！）
          for (const endOff of [1.2, segL - 1.2]) {
            const px = a[0] + dx * endOff + nx * 0.24;
            const pz = a[1] + dz * endOff + nz * 0.24;
            addBox(verts, px, baseY, pz, 2.25, H_WING + 0.55, 0.56, eYaw, wingCol, [1, 0]);
          }
          // 中间细密均匀排列的通高窄石材竖柱（每 ~2.6m 一根，实拍图最具辨识度的韵律感！）
          const innerSpan = Math.max(4, segL - 4.8);
          const pilN = Math.max(3, Math.round(innerSpan / 2.65));
          for (let k = 0; k <= pilN; k++) {
            const dPos = 2.4 + (k / pilN) * innerSpan;
            const px = a[0] + dx * dPos + nx * 0.20;
            const pz = a[1] + dz * dPos + nz * 0.20;
            addBox(verts, px, baseY, pz, 0.36, H_WING + 0.35, 0.44, eYaw, wingCol, [1, 0]);
          }
          // 实拍同款两道突出水平石材腰线（1F 顶部 + 5F/6F 分隔腰线）+ 顶部厚重双层挑檐 + 夜景金灯带
          const mx = (a[0] + c[0]) * 0.5, mz = (a[1] + c[1]) * 0.5;
          addBox(verts, mx + nx * 0.32, baseY + 3.55, mz + nz * 0.32, segL + 0.4, 0.42, 0.68, eYaw, trimCol, [1, 0]);
          addBox(verts, mx + nx * 0.36, baseY + 14.75, mz + nz * 0.36, segL + 0.5, 0.52, 0.76, eYaw, trimCol, [1, 0]);
          addBox(verts, mx + nx * 0.38, wTop - 0.12, mz + nz * 0.38, segL + 0.6, 0.56, 0.84, eYaw, trimCol, [1, 0]);
          addBox(verts, mx + nx * 0.12, wTop + 0.40, mz + nz * 0.12, segL + 0.2, 0.82, 0.44, eYaw, parapetCol, [0, 0]);
          addBox(verts, mx + nx * 0.62, wTop + 0.14, mz + nz * 0.62, segL + 0.3, 0.14, 0.14, eYaw, goldLed, [7, 1.35]);
        }

        // 3) 屋顶（西翼按实拍加高挑双坡玻璃采光天窗棚 + 两侧屋顶白色中央空调机组与设备间！）
        const rY = wTop + 0.05;
        quad(verts,
          [p0[0], rY, p0[1]], [p3[0], rY, p3[1]], [p2[0], rY, p2[1]], [p1[0], rY, p1[1]],
          [0, 1, 0], roofCol, [0, 0]
        );
        if (hasSkylight) {
          // 实拍同款高出屋面约 2.0m 的透明蓝灰玻璃采光天窗棚（带银灰铝合金钢构框架！）
          const skW = 16.5, skD = 11.5, skH = 1.85;
          const [skX, skZ] = atW(2.0, -6.0);
          // 玻璃天窗四周半透明感蓝灰玻璃立面 + 略微拱起玻璃顶面
          addBox(verts, skX, rY, skZ, skW, skH, skD, wYaw, [0.46, 0.64, 0.78], [8, 0]);
          addBox(verts, skX, rY + skH, skZ, skW + 0.3, 0.26, skD + 0.3, wYaw, [0.58, 0.74, 0.86], [8, 0]);
          // 银灰铝合金网格框架骨肋
          const alCol = [0.76, 0.80, 0.84];
          for (let gi = -3; gi <= 3; gi++) {
            const [gx, gz] = atW(2.0 + (gi / 3) * (skW * 0.49), -6.0);
            addBox(verts, gx, rY, gz, 0.16, skH + 0.32, skD + 0.35, wYaw, alCol, [0, 0]);
          }
          for (let gj = -2; gj <= 2; gj++) {
            const [gx, gz] = atW(2.0, -6.0 + (gj / 2) * (skD * 0.49));
            addBox(verts, gx, rY + skH + 0.14, gz, skW + 0.35, 0.16, 0.16, wYaw, alCol, [0, 0]);
          }
        }
        // 屋顶实拍同款白色中央空调机组阵列与设备间
        const [phX, phZ] = atW(-8.0, 12.0);
        addBox(verts, phX, rY, phZ, 8.5, 2.4, 6.2, wYaw, parapetCol, [0, 0]);
        for (let hi = -2; hi <= 2; hi++) {
          const [hx, hz] = atW(hi * 4.8, -vLen * 0.34);
          addBox(verts, hx, rY, hz, 2.8, 1.35, 2.1, wYaw, [0.90, 0.92, 0.94], [0, 0]);
          addBox(verts, hx, rY + 1.35, hz, 2.5, 0.12, 1.8, wYaw, [0.36, 0.40, 0.45], [0, 0]);
        }

        // 实拍同款：在西翼靠近中央隧道口的宽大转角石柱正面挂竖排「综合楼」石碑！
        if (signage && wingTag === 'west') {
          const px = p3[0] - ux * 1.4 - vx * 0.62;
          const pz = p3[1] - uz * 1.4 - vz * 0.62;
          signage.addSignQuad(px, baseY + 10.6, pz, 1.35, 5.2, -vx, -vz, 'v_jimei', 0.12);
        }

        let wMinx = 1e9, wMaxx = -1e9, wMinz = 1e9, wMaxz = -1e9;
        for (const p of wPts) {
          wMinx = Math.min(wMinx, p[0]); wMaxx = Math.max(wMaxx, p[0]);
          wMinz = Math.min(wMinz, p[1]); wMaxz = Math.max(wMaxz, p[1]);
        }
        colliders.push({
          name: wingTag === 'west' ? '吉美' : '吉美(东翼)',
          cat: info.cat, floors: 6, height: H_WING,
          baseY, topY: wTop, ring: wPts, cx: wCx, cz: wCz,
          minx: wMinx, maxx: wMaxx, minz: wMinz, maxz: wMaxz
        });
      }

      // 1) 西翼（带屋顶高挑玻璃采光天窗棚 + 转角「综合楼」竖牌） & 东翼
      buildJimeiWing(ring[0], ring[1], ring[2], ring[11], true, 'west');
      buildJimeiWing(ring[8], ring[5], ring[6], ring[7], false, 'east');

      // 2) 中央架空过街连桥（1:1 复刻特写实拍图：
      //    底部双层厚重过梁 + 中段正中 3 层通高拱券大玻璃幕墙(带半圆钢拱架与4x6格栅) + 左右宽厚实心主墩柱 +
      //    每侧3根宽厚石材柱夹深暗窄缝 + 5F 突出双层腰线 + 顶层全排宽石材短柱夹窄缝 + 顶部深灰檐顶！）
      const b0 = ring[10], b1 = ring[3], b2 = ring[4], b3 = ring[9];
      const brCx = (b0[0] + b1[0] + b2[0] + b3[0]) * 0.25;
      const brCz = (b0[1] + b1[1] + b2[1] + b3[1]) * 0.25;
      const buDx = b3[0] - b0[0], buDz = b3[1] - b0[1];
      const buLen = Math.hypot(buDx, buDz) || 1;
      const bvDx = b1[0] - b0[0], bvDz = b1[1] - b0[1];
      const bvLen = Math.hypot(bvDx, bvDz) || 1;
      const bux = buDx / buLen, buz = buDz / buLen;
      const bvx = bvDx / bvLen, bvz = bvDz / bvLen;
      const brYaw = Math.atan2(buz, bux);
      const brBotY = baseY + H_BRIDGE_BOT;
      const midTopY = brBotY + 7.4;    // 中段 2F-4F 顶高
      const brTopY = midTopY + 3.0;    // 顶层 5F 顶高 (= baseY + 16.6)
      const brH = brTopY - brBotY;
      const darkRecess = [0.16, 0.20, 0.24];
      const glassBlue  = [0.18, 0.34, 0.44];
      const mullCol    = [0.22, 0.27, 0.32];

      // 连桥内缩深暗背景主体盒（用来衬托外侧厚重暖米石材柱之间的深暗窄缝阴影！）
      addBox(verts, brCx, brBotY, brCz, buLen + 0.6, brH, bvLen - 0.55, brYaw, darkRecess, [0, 0]);
      // 底部厚重双层水平过梁 + 中段/顶层之间突出双层腰线 + 顶部双层挑檐 + 深灰金属屋顶压顶
      addBox(verts, brCx, brBotY - 0.14, brCz, buLen + 1.4, 0.52, bvLen + 0.85, brYaw, trimCol, [1, 0]);
      addBox(verts, brCx, brBotY + 0.36, brCz, buLen + 1.2, 0.24, bvLen + 0.55, brYaw, wingCol, [1, 0]);
      addBox(verts, brCx, midTopY - 0.14, brCz, buLen + 1.4, 0.48, bvLen + 0.88, brYaw, trimCol, [1, 0]);
      addBox(verts, brCx, midTopY + 0.32, brCz, buLen + 1.2, 0.24, bvLen + 0.56, brYaw, wingCol, [1, 0]);
      addBox(verts, brCx, brTopY - 0.14, brCz, buLen + 1.5, 0.52, bvLen + 0.92, brYaw, trimCol, [1, 0]);
      addBox(verts, brCx, brTopY + 0.36, brCz, buLen + 1.1, 0.55, bvLen + 0.35, brYaw, parapetCol, [0, 0]);
      addBox(verts, brCx, brTopY + 0.88, brCz, buLen - 0.4, 0.36, bvLen - 0.6, brYaw, [0.22, 0.26, 0.30], [0, 0]);

      // 连桥前后两面 1:1 复刻特写立面
      for (const sideV of [-1, 1]) {
        const faceD = bvLen * 0.5;
        const fx = brCx + bvx * (sideV * faceD), fz = brCz + bvz * (sideV * faceD);
        const outX = bvx * sideV, outZ = bvz * sideV;
        const putF = (uOff, y0, wU, hY, dOut, colB, prB) => {
          addBox(verts, fx + bux * uOff + outX * (dOut * 0.5 - 0.22), y0, fz + buz * uOff + outZ * (dOut * 0.5 - 0.22), wU, hY, dOut, brYaw, colB, prB || [1, 0]);
        };

        // A. 正中宏伟通高深蓝灰落地大玻璃幕墙（宽 7.8m x 高 6.85m）+ 内部精细 4x6 网格 + 标志性顶部半圆拱券钢架！
        const gW = 7.8, gH = 6.85, gY0 = brBotY + 0.55;
        putF(0, gY0, gW, gH, 0.22, glassBlue, [8, 0]);
        // 5 根竖向细钢梃 + 2 道粗层间水平横梁 + 4 道细横梃
        for (let gi = -2; gi <= 2; gi++) {
          putF(gi * (gW * 0.24), gY0, 0.12, gH, 0.30, mullCol, [0, 0]);
        }
        for (const hy of [1.9, 4.35]) {
          putF(0, gY0 + hy, gW + 0.1, 0.26, 0.34, [0.36, 0.44, 0.50], [0, 0]);
        }
        for (const hy of [0.95, 3.1, 5.55]) {
          putF(0, gY0 + hy, gW, 0.10, 0.28, mullCol, [0, 0]);
        }
        // 照片最核心特征：大玻璃上半部优雅半圆形拱券钢架（12 段圆弧精确拟合！）
        const archR = 3.25, archCY = gY0 + 3.55;
        for (let ai = 0; ai < 12; ai++) {
          const a0 = (ai / 12) * Math.PI, a1 = ((ai + 1) / 12) * Math.PI;
          const am = (a0 + a1) * 0.5;
          const au = Math.cos(am) * archR;
          const ay = archCY + Math.sin(am) * archR;
          putF(au, ay, 0.62, 0.24, 0.36, mullCol, [0, 0]);
        }

        // B. 中段左右对称厚重石材柱廊（紧贴大玻璃的 2.45m 超宽主墩柱 + 外侧 3 根 1.55m 宽柱夹 0.55m 深暗窄缝！）
        for (const sU of [-1, 1]) {
          putF(sU * 5.20, brBotY + 0.50, 2.45, 6.85, 0.68, wingCol, [1, 0]); // 紧贴大玻璃的宽厚主墩柱
          for (let k = 0; k < 3; k++) {
            const uPos = sU * (7.95 + k * 2.15);
            putF(uPos, brBotY + 0.50, 1.55, 6.85, 0.62, wingCol, [1, 0]);
          }
          // 最外端封边实心墙柱
          putF(sU * (buLen * 0.5 - 0.8), brBotY + 0.50, 2.2, 6.85, 0.66, wingCol, [1, 0]);
        }

        // C. 顶层 5F 阁楼层全排宽厚石材短柱夹深暗窄缝（与下层完美对齐：中央 4 短柱 + 左右宽主柱 + 外侧 3 短柱！）
        const attY0 = midTopY + 0.52, attH = 2.42;
        for (const cu of [-2.85, -0.95, 0.95, 2.85]) {
          putF(cu, attY0, 1.38, attH, 0.60, wingCol, [1, 0]);
        }
        for (const sU of [-1, 1]) {
          putF(sU * 5.20, attY0, 2.45, attH, 0.66, wingCol, [1, 0]);
          for (let k = 0; k < 3; k++) {
            putF(sU * (7.95 + k * 2.15), attY0, 1.55, attH, 0.60, wingCol, [1, 0]);
          }
          putF(sU * (buLen * 0.5 - 0.8), attY0, 2.2, attH, 0.64, wingCol, [1, 0]);
        }

        // 夜景金色檐口灯带
        addBox(verts, fx + outX * 0.56, brTopY + 0.14, fz + outZ * 0.56, buLen + 0.8, 0.14, 0.14, brYaw, goldLed, [7, 1.35]);
      }
      // 连桥底板天花 + 隧道暖白照明灯带 + 两侧支撑方柱
      addBox(verts, brCx, brBotY - 0.26, brCz, buLen + 1.0, 0.28, bvLen + 0.2, brYaw, [0.78, 0.78, 0.76], [0, 0]);
      for (const lv of [-9.5, 0, 9.5]) {
        const lx = brCx + bvx * lv, lz = brCz + bvz * lv;
        addBox(verts, lx, brBotY - 0.34, lz, 6.5, 0.10, 0.42, brYaw, [1.0, 0.96, 0.86], [5, 1.45]);
      }
      for (const sideU of [-12.5, 12.5]) {
        for (const lv of [-13.0, -4.5, 4.5, 13.0]) {
          const px = brCx + bux * sideU + bvx * lv;
          const pz = brCz + buz * sideU + bvz * lv;
          addBox(verts, px, botBuried, pz, 1.05, brBotY - botBuried, 1.05, brYaw, [0.84, 0.81, 0.76], [0, 0]);
        }
      }
      continue;
    }

    let acc = 0;
    const parapetH = floors >= 2 ? 1.05 : 0.45;
    let placedVSign = false;
    const vSlot = signSlotForBuilding(b.name);

    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], c = ring[(i + 1) % ring.length];
      let nx = c[1] - a[1], nz = -(c[0] - a[0]);
      if (!ccw) { nx = -nx; nz = -nz; }
      const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
      const segLen = Math.hypot(c[0] - a[0], c[1] - a[1]);
      const dirX = (c[0] - a[0]) / (segLen || 1), dirZ = (c[1] - a[1]) / (segLen || 1);
      const edgeYaw = Math.atan2(dirZ, dirX);
      const u0 = acc, u1 = acc + segLen;
      acc = u1;

      const cBot = [col[0] * 0.88, col[1] * 0.87, col[2] * 0.86];
      const cTop = [col[0] * 1.02, col[1] * 1.02, col[2] * 1.01];
      const p00 = [a[0], baseY, a[1]], p01 = [c[0], baseY, c[1]];
      const p10 = [a[0], topY, a[1]], p11 = [c[0], topY, c[1]];
      const n = [nx, 0, nz], pr = [info.style, floors];

      // 吉美(综合楼) 底层架空穿楼隧道口（i===3 东南口 / i===9 西北口，留出 13.8m 宽 x 6.0m 高净空隧道洞口！）
      const isJimeiPortal = (b.name === '吉美' && (i === 3 || i === 9));
      const portalTop = baseY + 6.0;
      if (isJimeiPortal) {
        const t0 = 0.30, t1 = 0.70;
        const mA = [a[0] + (c[0] - a[0]) * t0, a[1] + (c[1] - a[1]) * t0];
        const mB = [a[0] + (c[0] - a[0]) * t1, a[1] + (c[1] - a[1]) * t1];
        const uA = u0 + segLen * t0, uB = u0 + segLen * t1;
        // 左侧实墙 (0..0.30)
        tri(verts, p00, [mA[0], baseY, mA[1]], [mA[0], topY, mA[1]], n, cBot, cBot, cTop, [u0, 0], [uA, 0], [uA, h], pr);
        tri(verts, p00, [mA[0], topY, mA[1]], p10, n, cBot, cTop, cTop, [u0, 0], [uA, h], [u0, h], pr);
        // 右侧实墙 (0.70..1.0)
        tri(verts, [mB[0], baseY, mB[1]], p01, p11, n, cBot, cBot, cTop, [uB, 0], [u1, 0], [u1, h], pr);
        tri(verts, [mB[0], baseY, mB[1]], p11, [mB[0], topY, mB[1]], n, cBot, cTop, cTop, [uB, 0], [u1, h], [uB, h], pr);
        // 隧道洞口上方 2-6 层连体楼身 (portalTop..topY)
        const hOver = topY - portalTop;
        tri(verts, [mA[0], portalTop, mA[1]], [mB[0], portalTop, mB[1]], [mB[0], topY, mB[1]], n, cBot, cBot, cTop, [uA, 6.0], [uB, 6.0], [uB, h], pr);
        tri(verts, [mA[0], portalTop, mA[1]], [mB[0], topY, mB[1]], [mA[0], topY, mA[1]], n, cBot, cTop, cTop, [uA, 6.0], [uB, h], [uA, h], pr);
        // 仅在洞口左右两侧建石砌台基，洞口正下方完全敞开可通行！
        const skCol = [0.56, 0.53, 0.48], skH = baseY - plinthBot;
        tri(verts, [a[0], plinthBot, a[1]], [mA[0], plinthBot, mA[1]], [mA[0], baseY, mA[1]], n, skCol, skCol, skCol, [u0, 0], [uA, 0], [uA, skH], [6, 0]);
        tri(verts, [a[0], plinthBot, a[1]], [mA[0], baseY, mA[1]], p00, n, skCol, skCol, skCol, [u0, 0], [uA, skH], [u0, skH], [6, 0]);
        tri(verts, [mB[0], plinthBot, mB[1]], [c[0], plinthBot, c[1]], p01, n, skCol, skCol, skCol, [uB, 0], [u1, 0], [u1, skH], [6, 0]);
        tri(verts, [mB[0], plinthBot, mB[1]], p01, [mB[0], baseY, mB[1]], n, skCol, skCol, skCol, [uB, 0], [u1, skH], [uB, skH], [6, 0]);
      } else if (isCanteen3Dorm1) {
        // 3号食堂(下 2 层 6.6m) + 三岭1栋学生宿舍(上 6 层 18.6m) 叠建综合体！
        const cH = 6.6, cTopY = baseY + cH, dH = h - cH;
        const pc0 = [a[0], cTopY, a[1]], pc1 = [c[0], cTopY, c[1]];
        tri(verts, p00, p01, pc1, n, cBot, cBot, cTop, [u0, 0], [u1, 0], [u1, cH], [3, 2]);
        tri(verts, p00, pc1, pc0, n, cBot, cTop, cTop, [u0, 0], [u1, cH], [u0, cH], [3, 2]);
        tri(verts, pc0, pc1, p11, n, cBot, cBot, cTop, [u0, 0], [u1, 0], [u1, dH], [2, 6]);
        tri(verts, pc0, p11, p10, n, cBot, cTop, cTop, [u0, 0], [u1, dH], [u0, dH], [2, 6]);
      } else if (info.cat === 'library') {
        // 图书馆大格子窗精确对齐实体立柱（每跨 6.2m，两层合一 5.425m 通高大格子幕墙！）
        const libBays = (segLen >= 10) ? Math.max(2, Math.floor(segLen / 6.2)) : Math.max(1, Math.round(segLen / 6.2));
        const uLib1 = libBays * 6.2;
        tri(verts, p00, p01, p11, n, cBot, cBot, cTop, [0, 0], [uLib1, 0], [uLib1, h], pr);
        tri(verts, p00, p11, p10, n, cBot, cTop, cTop, [0, 0], [uLib1, h], [0, h], pr);
      } else {
        tri(verts, p00, p01, p11, n, cBot, cBot, cTop, [u0, 0], [u1, 0], [u1, h], pr);
        tri(verts, p00, p11, p10, n, cBot, cTop, cTop, [u0, 0], [u1, h], [u0, h], pr);
      }

      // 屋顶女儿墙压顶 + 实体外挑檐口（告别纸片盒子轮廓）
      const pt0 = [a[0], topY + parapetH, a[1]], pt1 = [c[0], topY + parapetH, c[1]];
      tri(verts, p10, p11, pt1, n, trim, trim, trim, [0, 0], [0, 0], [0, 0], [0, 0]);
      tri(verts, p10, pt1, pt0, n, trim, trim, trim, [0, 0], [0, 0], [0, 0], [0, 0]);
      const inX = -nx * 0.45, inZ = -nz * 0.45;
      quad(verts, pt0, pt1, [c[0] + inX, topY + parapetH, c[1] + inZ], [a[0] + inX, topY + parapetH, a[1] + inZ], [0, 1, 0], trim, [0, 0]);

      const midX = (a[0] + c[0]) * 0.5, midZ = (a[1] + c[1]) * 0.5;
      const trimParam = info.cat === 'academic' ? [1, 0] : [0, 0];
      if (floors >= 2 && segLen >= 6) {
        // 顶檐实体外挑线条（教学楼还原实拍双阶古典挑檐 + 顶层下方一道清晰腰线！）
        const corniceD = info.cat === 'academic' ? 0.58 : 0.46;
        addBox(verts, midX + nx * (corniceD * 0.5), topY + parapetH - 0.18, midZ + nz * (corniceD * 0.5), segLen + 0.48, 0.30, corniceD, edgeYaw, colStone, trimParam);
        addBox(verts, midX + nx * 0.22, topY - 0.16, midZ + nz * 0.22, segLen + 0.4, 0.34, 0.46, edgeYaw, colStone, trimParam);
        if (info.cat === 'academic' && floors >= 4) {
          // 实拍吉贤同款：顶层下方突出石材腰线（分割顶层与中段立柱！）
          addBox(verts, midX + nx * 0.24, topY - 3.15, midZ + nz * 0.24, segLen + 0.44, 0.34, 0.48, edgeYaw, colStone, trimParam);
        }
        if (info.cat === 'library') {
          // 图书馆大格子窗层间实体石材腰线（每 5.425m 一道，绝不横切玻璃大窗！）
          for (let lt = 1; lt <= 3; lt++) {
            addBox(verts, midX + nx * 0.20, baseY + lt * 5.425 - 0.18, midZ + nz * 0.20, segLen + 0.32, 0.36, 0.44, edgeYaw, colStone, [0, 0]);
          }
        } else {
          // 一层顶实体腰线（隧道口位置抬至 portalTop 处作为洞口眉梁；3号食堂+三岭1栋在 2 层顶 6.6m 加粗分界檐口）
          addBox(verts, midX + nx * 0.22, isJimeiPortal ? portalTop - 0.12 : baseY + 3.08, midZ + nz * 0.22, segLen + 0.36, 0.34, 0.46, edgeYaw, colStone, trimParam);
          if (isCanteen3Dorm1) {
            addBox(verts, midX + nx * 0.32, baseY + 6.50, midZ + nz * 0.32, segLen + 0.55, 0.48, 0.68, edgeYaw, trim, [0, 0]);
          }
        }
      }

      // 真 3D 立面实体构件：教学楼/图书馆柱廊 vs 宿舍楼挑出阳台与铁艺护栏（吉美隧道口跳过立柱；3号食堂上方三岭1栋加 6 层宿舍阳台！）
      if (isCanteen3Dorm1) {
        // 下 2 层三号食堂立柱 + 上 6 层三岭1栋学生宿舍挑出阳台板与深色护栏
        if (segLen >= 10) {
          const nPil = Math.max(2, Math.floor(segLen / 6.2));
          for (let k = 0; k <= nPil; k++) {
            const t = k / nPil;
            const px = a[0] + (c[0] - a[0]) * t + nx * 0.18;
            const pz = a[1] + (c[1] - a[1]) * t + nz * 0.18;
            addBox(verts, px, baseY, pz, 0.54, 6.6, 0.36, edgeYaw, colStone, [0, 0]);
          }
        }
        if (segLen >= 16) {
          for (let fl = 0; fl < 6; fl++) {
            const fy = baseY + 6.6 + fl * 3.1;
            addBox(verts, midX + nx * 0.28, fy, midZ + nz * 0.28, segLen - 1.2, 0.18, 0.58, edgeYaw, colStone, [0, 0]);
            addBox(verts, midX + nx * 0.54, fy + 0.96, midZ + nz * 0.54, segLen - 1.4, 0.08, 0.08, edgeYaw, railCol, [0, 0]);
          }
          const nDiv = Math.max(2, Math.floor(segLen / 6.8));
          for (let k = 0; k <= nDiv; k++) {
            const t = k / nDiv;
            const px = a[0] + (c[0] - a[0]) * t + nx * 0.26;
            const pz = a[1] + (c[1] - a[1]) * t + nz * 0.26;
            addBox(verts, px, baseY + 6.6, pz, 0.28, h - 6.6, 0.54, edgeYaw, colStone, [0, 0]);
          }
        }
      } else if (!isJimeiPortal && (info.cat === 'library' || info.cat === 'academic' || info.cat === 'canteen') && floors >= 2 && segLen >= 10) {
        const isAcad = info.cat === 'academic';
        const pilStep = isAcad ? 4.4 : 6.2;
        const pilW = isAcad ? 0.72 : 0.56;
        const pilD = isAcad ? 0.52 : 0.38;
        const nPil = Math.max(2, Math.floor(segLen / pilStep));
        for (let k = 0; k <= nPil; k++) {
          const t = k / nPil;
          const isCornerPil = (k === 0 || k === nPil);
          const wCur = (isAcad && isCornerPil) ? 1.15 : pilW;
          const px = a[0] + (c[0] - a[0]) * t + nx * (pilD * 0.46);
          const pz = a[1] + (c[1] - a[1]) * t + nz * (pilD * 0.46);
          addBox(verts, px, baseY, pz, wCur, h + parapetH, pilD, edgeYaw, colStone, isAcad ? [1, 0] : [0, 0]);
        }
      } else if (info.cat === 'dorm' && floors >= 3 && segLen >= 16) {
        // 宿舍楼每层实体挑出阳台板 + 深色铁艺栏杆横杆 + 竖向分隔翼板
        for (let fl = 2; fl <= floors; fl++) {
          const fy = baseY + (fl - 1) * 3.1;
          addBox(verts, midX + nx * 0.28, fy, midZ + nz * 0.28, segLen - 1.2, 0.18, 0.58, edgeYaw, colStone, [0, 0]);
          addBox(verts, midX + nx * 0.54, fy + 0.96, midZ + nz * 0.54, segLen - 1.4, 0.08, 0.08, edgeYaw, railCol, [0, 0]);
        }
        const nDiv = Math.max(2, Math.floor(segLen / 6.8));
        for (let k = 0; k <= nDiv; k++) {
          const t = k / nDiv;
          const px = a[0] + (c[0] - a[0]) * t + nx * 0.26;
          const pz = a[1] + (c[1] - a[1]) * t + nz * 0.26;
          addBox(verts, px, baseY + 3.1, pz, 0.28, h - 3.1, 0.54, edgeYaw, colStone, [0, 0]);
        }
      }

      // 招牌夜景暖金双道横檐 + 转角竖向轮廓 LED 灯带（1:1 复刻吉贤/教学楼夜景实拍！）
      if (info.goldLed) {
        const out = info.cat === 'academic' ? 0.60 : 0.44;
        const gx0 = a[0] + nx * out, gz0 = a[1] + nz * out;
        const gx1 = c[0] + nx * out, gz1 = c[1] + nz * out;
        const goldCol = [1.0, 0.85, 0.48];
        quad(verts, [gx0, topY + parapetH - 0.18, gz0], [gx1, topY + parapetH - 0.18, gz1],
          [gx1, topY + parapetH + 0.08, gz1], [gx0, topY + parapetH + 0.08, gz0], n, goldCol, [7, 1.15]);
        if (floors >= 3) {
          const beltY = (info.cat === 'academic' && floors >= 4) ? (topY - 2.86) : (topY - 0.14);
          quad(verts, [gx0, beltY, gz0], [gx1, beltY, gz1],
            [gx1, beltY + 0.20, gz1], [gx0, beltY + 0.20, gz0], n, goldCol, [7, 0.98]);
        }
        const vw = Math.min(0.22, segLen * 0.12);
        quad(verts, [gx0, baseY + 3.1, gz0], [gx0 + dirX * vw, baseY + 3.1, gz0 + dirZ * vw],
          [gx0 + dirX * vw, topY + parapetH, gz0 + dirZ * vw], [gx0, topY + parapetH, gz0], n, goldCol, [7, 0.92]);
      }

      // 3D 实体入口柱廊门厅（1号食堂专门挂在西南正立面 i===0；教学附属A/B为一层建筑不建大门厅！）
      const isAnnex1F = (b.name === '教学附属A' || b.name === '教学附属B');
      const isGarageEdge = (b.name.startsWith('吉贤') && i === 7) || (b.name.startsWith('吉智') && i === 0);
      const isMainPorticoEdge = (b.name === '1号食堂') ? (i === 0) : (!isAnnex1F && !isCanteen3Dorm1 && !isPodium23 && info.cat !== 'library' && i === bestEdgeIdx);
      if (isMainPorticoEdge && (info.cat === 'library' || info.cat === 'academic' || info.cat === 'canteen') && segLen >= 22) {
        const pw = info.cat === 'library' ? 18 : (b.name === '1号食堂' ? 16.5 : 12);
        const pd = b.name === '1号食堂' ? 3.8 : 4.2;
        const ph = info.cat === 'library' ? 4.8 : (b.name === '1号食堂' ? 4.1 : 3.9);
        const pcx = midX + nx * (pd * 0.5 + 0.1), pcz = midZ + nz * (pd * 0.5 + 0.1);
        // 门厅顶盖 + 金色檐线
        addBox(verts, pcx, baseY + ph, pcz, pw, 0.72, pd, edgeYaw, colStone, [0, 0]);
        if (info.goldLed) addBox(verts, pcx + nx * (pd * 0.5 + 0.05), baseY + ph + 0.58, pcz + nz * (pd * 0.5 + 0.05), pw + 0.2, 0.14, 0.12, edgeYaw, [1.0, 0.86, 0.5], [7, 1.1]);
        // 1号食堂正大门实拍同款红底金字「一 食 堂」门头大匾 + 门前平整石板广场直连水泥马路！
        if (b.name === '1号食堂') {
          const bx = pcx + nx * (pd * 0.5 + 0.08), bz = pcz + nz * (pd * 0.5 + 0.08);
          addBox(verts, bx, baseY + ph - 0.12, bz, pw + 0.3, 1.35, 0.22, edgeYaw, [0.76, 0.12, 0.15], [0, 0]);
          if (signage) {
            signage.addSignQuad(bx + nx * 0.16, baseY + ph + 0.55, bz + nz * 0.16, pw - 0.6, 1.25, nx, nz, 'canteen1_sign', 0.45);
          }
          // 铺设连接一号食堂大门至前方水泥马路的平整宽阔石板进出广场（配深埋 4.2m 实心毛石基座托底，绝不浮空！）
          const ax = midX + nx * 6.2, az = midZ + nz * 6.2;
          const ay = Math.max(H(ax, az) + 0.28, baseY - 0.18);
          const aBot = Math.min(H(ax, az), H(ax + nx * 6.0, az + nz * 6.0), ay) - 3.8;
          addBox(verts, ax, aBot, az, 25.0, (ay - 0.10) - aBot, 12.0, edgeYaw, [0.60, 0.58, 0.54], [6, 0]);
          addBox(verts, ax, ay - 0.12, az, 25.4, 0.16, 12.4, edgeYaw, [0.78, 0.76, 0.71], [8, 0]);
          addWalkDeck(ax, az, 25.6, 12.6, edgeYaw, ay + 0.04);
        }
        // 4 根立柱 + 入口踏步 + 门廊暖色顶灯
        for (const tCol of [-0.44, -0.16, 0.16, 0.44]) {
          const sx = pcx + dirX * (pw * tCol) + nx * (pd * 0.36);
          const sz = pcz + dirZ * (pw * tCol) + nz * (pd * 0.36);
          addBox(verts, sx, baseY - 0.5, sz, 0.55, ph + 0.6, 0.55, edgeYaw, colStone, [0, 0]);
        }
        addBox(verts, pcx, baseY - 0.12, pcz, pw + 1.2, 0.34, pd + 1.4, edgeYaw, [0.74, 0.72, 0.68], [0, 0]);
        // 门廊内暖色吸顶灯（参考 yuwwww 00:18 走廊顶灯）
        for (const tL of [-0.28, 0, 0.28]) {
          const lx = pcx + dirX * (pw * tL), lz = pcz + dirZ * (pw * tL);
          addBox(verts, lx, baseY + ph - 0.10, lz, 0.75, 0.10, 0.75, edgeYaw, [1.0, 0.90, 0.66], [5, 1.25]);
        }
        addTerrainDiscDecal(lightVerts, pcx, pcz, 0.20, 12.0, [1.0, 0.80, 0.45, 0.42], [1.0, 0.65, 0.30, 0.0], 12);

        // 门廊内居中补一扇宽敞双开玻璃正门，让门廊下真有门可进！
        if (info.cat === 'academic' || info.cat === 'library') {
          addBuildingDoor(midX, baseY, midZ, nx, nz, edgeYaw, { w: 4.2, h: 3.1, canopyD: 0.6 });
          doorsPlaced++;
        }
      }

      // 每栋建筑精准配齐实体门口：
      if (isCanteen3Dorm1) {
        // 3号食堂·三岭1栋：西侧短边(i===3，直连跨路人行连接桥！)放「三岭1栋侧开宿舍大门」+「3号食堂西大门」；北侧(i===0)放「3号食堂主大门」
        if (i === 3) {
          const dDormX = a[0] + (c[0] - a[0]) * 0.65, dDormZ = a[1] + (c[1] - a[1]) * 0.65;
          addSideDormGate(dDormX, baseY, dDormZ, nx, nz, edgeYaw, true);
          dormDoorPortals.push({ buildingName: '三岭1栋', floors: 6, x: dDormX, z: dDormZ, nx, nz });
          const dCanX = a[0] + (c[0] - a[0]) * 0.26, dCanZ = a[1] + (c[1] - a[1]) * 0.26;
          addBuildingDoor(dCanX, baseY, dCanZ, nx, nz, edgeYaw, { w: 4.0, h: 3.1, canopyD: 1.9, trimCol: [0.80, 0.16, 0.16], noSteps: true });
          doorsPlaced += 2;
        } else if (i === 0) {
          const dCan2X = a[0] + (c[0] - a[0]) * 0.24, dCan2Z = a[1] + (c[1] - a[1]) * 0.24;
          addBuildingDoor(dCan2X, baseY, dCan2Z, nx, nz, edgeYaw, { w: 4.4, h: 3.15, canopyD: 2.0, trimCol: [0.80, 0.16, 0.16] });
          doorsPlaced++;
        }
      } else if (isSanlingSideGate) {
        // 三岭宿舍 2、3、4 栋：标志性「侧着的大门」统一建在朝向三岭主路的西侧短边(i===3)，2/3栋由连接桥直通马路！
        if (i === 3) {
          addSideDormGate(midX, baseY, midZ, nx, nz, edgeYaw, b.name === '三岭3-2栋' || b.name === '三岭3-3栋');
          dormDoorPortals.push({ buildingName: b.name, floors: b.floors || 6, x: midX, z: midZ, nx, nz });
          doorsPlaced++;
        }
      } else if (!isJimeiPortal && info.cat === 'canteen') {
        // 1) 其余食堂：每座配 2 个宽敞双开大门（1号食堂在面向马路的西南正立面 i===0 放双大门）
        const isCanteenFront = (b.name === '1号食堂') ? (i === 0) : (i === bestEdgeIdx);
        if (isCanteenFront && segLen >= 22) {
          for (const tD of (b.name === '1号食堂' ? [0.43, 0.57] : [0.28, 0.72])) {
            const dx = a[0] + (c[0] - a[0]) * tD, dz = a[1] + (c[1] - a[1]) * tD;
            addBuildingDoor(dx, baseY, dz, nx, nz, edgeYaw, { w: 4.0, h: 3.1, canopyD: b.name === '1号食堂' ? 0.6 : 1.85, trimCol: [0.80, 0.16, 0.16] });
            doorsPlaced++;
          }
        } else if (b.name !== '1号食堂' && i === secondEdgeIdx && doorsPlaced < 2 && segLen >= 10) {
          addBuildingDoor(midX, baseY, midZ, nx, nz, edgeYaw, { w: 3.6, h: 2.95, canopyD: 1.75, trimCol: [0.80, 0.16, 0.16] });
          doorsPlaced++;
        }
      } else if (isAnnex1F) {
        // 教学附属A / 教学附属B（单层建筑）：每栋只开 1 个简洁正门，不通马路！
        if (i === bestEdgeIdx && doorsPlaced === 0) {
          addBuildingDoor(midX, baseY, midZ, nx, nz, edgeYaw, { w: 2.8, h: 2.65, canopyD: 1.25, connectRoad: false });
          doorsPlaced++;
        }
      } else if (!isJimeiPortal && info.cat === 'dorm') {
        // 2) 四岭实景朝向指定：4-2栋(i===1)与4-3栋(i===3)正大门严格正对；4-8/4-9栋(i===3)与4-10栋(i===1)正对楼间大道！（全部 dorm 门自动直连大马路！）
        const silingDoorEdge = {
          '四岭4-2栋': 1, '四岭4-3栋': 3,
          '四岭4-8栋': 3, '四岭4-9栋': 3, '四岭4-10栋': 1
        };
        if (silingDoorEdge[b.name] !== undefined) {
          if (i === silingDoorEdge[b.name]) {
            addBuildingDoor(midX, baseY, midZ, nx, nz, edgeYaw, { w: 4.2, h: 3.05, canopyD: 2.1, trimCol: [0.22, 0.44, 0.68], connectRoad: true });
            dormDoorPortals.push({ buildingName: b.name, floors: b.floors || 6, x: midX, z: midZ, nx, nz });
            doorsPlaced++;
          }
        } else if (i === bestEdgeIdx && segLen >= 12) {
          // 其余宿舍楼：正面大堂门口（长立面配 1-2 个标准学生公寓入口门头与玻璃门！）
          const ts = segLen >= 46 ? [0.28, 0.72] : [0.5];
          for (const tD of ts) {
            const dx = a[0] + (c[0] - a[0]) * tD, dz = a[1] + (c[1] - a[1]) * tD;
            addBuildingDoor(dx, baseY, dz, nx, nz, edgeYaw, { w: 3.2, h: 2.85, canopyD: 1.7, trimCol: [0.22, 0.44, 0.68], connectRoad: true });
            dormDoorPortals.push({ buildingName: b.name, floors: b.floors || (b.name.startsWith('一岭') ? 9 : 6), x: dx, z: dz, nx, nz });
            doorsPlaced++;
          }
        } else if (i === secondEdgeIdx && segLen >= 28 && doorsPlaced < 2) {
          addBuildingDoor(midX, baseY, midZ, nx, nz, edgeYaw, { w: 2.8, h: 2.75, canopyD: 1.5, trimCol: [0.22, 0.44, 0.68], connectRoad: true });
          doorsPlaced++;
        }
      } else if (!isJimeiPortal && info.cat === 'academic') {
        // 3) 教学楼：二三教跳过车库侧、临空陡坡侧及已被中层石板广场(midPlazaY)覆盖的内侧低标高墙根！
        const inMidPlazaBuried = (px, pz) => {
          const adx = px - 151.85, adz = pz + 179.20;
          const ad = adx * (-0.494) + adz * (-0.869);
          const alat = Math.abs(adx * 0.869 + adz * (-0.494));
          return ad >= 96.0 && ad <= 166.0 && alat <= 36.5;
        };
        if (!isPodium23 || !isGarageEdge) {
          if (i === bestEdgeIdx && segLen >= 34) {
            for (const tD of [0.18, 0.82]) {
              const dx = a[0] + (c[0] - a[0]) * tD, dz = a[1] + (c[1] - a[1]) * tD;
              if (isPodium23 && (inMidPlazaBuried(dx, dz) || baseY - H(dx + nx * 2.2, dz + nz * 2.2) > 1.85)) continue;
              addBuildingDoor(dx, baseY, dz, nx, nz, edgeYaw, { w: 2.35, h: 2.65, canopyD: 1.35 });
              doorsPlaced++;
            }
          } else if (segLen >= 16 && doorsPlaced < 5) {
            const ts = (i === secondEdgeIdx && segLen >= 34) ? [0.30, 0.70] : [0.5];
            for (const tD of ts) {
              if (doorsPlaced >= 5) break;
              const dx = a[0] + (c[0] - a[0]) * tD, dz = a[1] + (c[1] - a[1]) * tD;
              if (isPodium23 && (inMidPlazaBuried(dx, dz) || baseY - H(dx + nx * 2.2, dz + nz * 2.2) > 1.85)) continue;
              addBuildingDoor(dx, baseY, dz, nx, nz, edgeYaw, { w: 2.35, h: 2.65, canopyD: 1.35 });
              doorsPlaced++;
            }
          }
        }
      } else if (!isJimeiPortal && i === bestEdgeIdx && segLen >= 6) {
        // 4) 其余每一栋建筑保底至少 1 个实体入户门口
        addBuildingDoor(midX, baseY, midZ, nx, nz, edgeYaw, { w: Math.min(3.0, segLen * 0.36), h: 2.7, canopyD: 1.4 });
        doorsPlaced++;
      }

      // 挂建筑转角竖排中文楼名牌（3号食堂·三岭1栋在楼顶挂三岭宿舍牌、楼腰挂3号食堂牌！）
      if (!placedVSign && vSlot && signage && floors >= 3 && segLen >= 16) {
        const sx = a[0] + dirX * 2.2 + nx * 0.48;
        const sz = a[1] + dirZ * 2.2 + nz * 0.48;
        if (isCanteen3Dorm1) {
          signage.addSignQuad(sx, topY - 4.2, sz, 1.55, 6.2, nx, nz, 'v_d3', 0.12);
          signage.addSignQuad(sx + dirX * 3.2, baseY + 5.2, sz + dirZ * 3.2, 1.45, 5.2, nx, nz, 'v_c3', 0.15);
        } else {
          signage.addSignQuad(sx, topY - Math.min(4.8, h * 0.36), sz, 1.55, 6.2, nx, nz, vSlot, 0.12);
        }
        placedVSign = true;
      }

      // 石砌挡土护坡台基（推迟至全校道路定稿后按最终真实地面高度生成：灰石台基严格压低 <=0.95m，陡坡下侧自动续接真实带窗底层/负一楼外墙，彻底告别超高灰砖城堡地基！）
      if (!isJimeiPortal) {
        if (isPodium23) {
          const skCol = [0.68, 0.66, 0.62];
          const skH = baseY - plinthBot;
          tri(verts, [a[0], plinthBot, a[1]], [c[0], plinthBot, c[1]], p01, n, skCol, skCol, skCol, [u0, 0], [u1, 0], [u1, skH], [6, 0]);
          tri(verts, [a[0], plinthBot, a[1]], p01, p00, n, skCol, skCol, skCol, [u0, 0], [u1, skH], [u0, skH], [6, 0]);
        } else {
          pendingPlinths.push({
            ax: a[0], az: a[1], cx: c[0], cz: c[1],
            u0, u1, baseY, n, cBot, colStone, edgeYaw, segLen,
            style: isCanteen3Dorm1 ? 3 : info.style
          });
        }
        // 二教(吉贤 i===7)与三教(吉智 i===0) 底层车库出入口推迟至全校道路与 finalizeRoads 定稿后再精准贴路生成，彻底杜绝车库板浮空压马路！
        if (isGarageEdge) {
          pendingGarageEntrances.push({ midX, midZ, nx, nz, dirX, dirZ, edgeYaw, baseY });
        }
      }

      const aoW = Math.min(3.2, 1.5 + floors * 0.24);
      const ax2 = a[0] + nx * aoW, az2 = a[1] + nz * aoW;
      const cx2 = c[0] + nx * aoW, cz2 = c[1] + nz * aoW;
      addDecalQuad(
        aoVerts,
        [a[0], H(a[0], a[1]) + 0.14, a[1]], [c[0], H(c[0], c[1]) + 0.14, c[1]],
        [cx2, H(cx2, cz2) + 0.14, cz2], [ax2, H(ax2, az2) + 0.14, az2],
        [0.02, 0.04, 0.07, 0.40], [0.02, 0.04, 0.07, 0.40],
        [0.02, 0.04, 0.07, 0.0], [0.02, 0.04, 0.07, 0.0]
      );
    }

    // 屋顶主体
    const roofCol = info.roof.map(c => c * tint);
    const { pts, tris } = triangulate(ring);
    for (let i = 0; i < tris.length; i += 3) {
      const A = pts[tris[i]], B = pts[tris[i + 1]], Cc = pts[tris[i + 2]];
      tri(verts, [A[0], topY, A[1]], [B[0], topY, B[1]], [Cc[0], topY, Cc[1]], [0, 1, 0],
        roofCol, roofCol, roofCol, [0, h], [0, h], [0, h], [0, floors]);
    }

    // 严格在屋顶实面内部的设备间 & 宿舍屋顶光伏板阵列（参考航拍实拍 #71）
    if (floors >= 3 && b.area > 700) {
      const roofCands = [];
      if (inPoly(cx, cz, ring)) roofCands.push([cx, cz, distToPoly(cx, cz, ring)]);
      for (let i = 0; i < tris.length; i += 3) {
        const A = pts[tris[i]], B = pts[tris[i + 1]], Cc = pts[tris[i + 2]];
        const tx = (A[0] + B[0] + Cc[0]) / 3, tz = (A[1] + B[1] + Cc[1]) / 3;
        if (inPoly(tx, tz, ring)) roofCands.push([tx, tz, distToPoly(tx, tz, ring)]);
      }
      roofCands.sort((p, q) => q[2] - p[2]);
      if (roofCands.length > 0 && roofCands[0][2] > 3.6) {
        const [rx, rz, clr] = roofCands[0];
        const maxSide = Math.min(9.5, (clr - 1.4) * 1.15);
        const bw = Math.max(3.0, maxSide), bd = Math.max(2.6, maxSide * 0.72);
        const bh = 2.2 + (hHash % 3) * 0.4;
        addBox(verts, rx, topY, rz, bw, bh, bd, longYaw, [col[0] * 0.90, col[1] * 0.90, col[2] * 0.90], [0, 0]);
        if ((info.cat === 'dorm' || isCanteen3Dorm1) && clr > 3.6) {
          // 宿舍屋顶密排深蓝斜置太阳能集热/光伏板阵列（还原航拍图 #2/#3/#7/#9 标志性蓝色光伏阵）
          const pvBlue = [0.10, 0.28, 0.58];
          const pvFrame = [0.78, 0.82, 0.86];
          const cL = Math.cos(longYaw), sL = Math.sin(longYaw);
          const nX = -sL, nZ = cL;
          for (let r = -6; r <= 6; r++) {
            for (const rowOff of [-3.4, 3.4]) {
              const ox = rx + cL * (r * 4.4) + nX * rowOff;
              const oz = rz + sL * (r * 4.4) + nZ * rowOff;
              if (Math.hypot(ox - rx, oz - rz) < Math.max(bw, bd) * 0.58 + 1.4) continue;
              if (inPoly(ox, oz, ring) && distToPoly(ox, oz, ring) > 2.4) {
                addBox(verts, ox, topY + 0.05, oz, 3.6, 0.22, 2.3, longYaw, pvFrame, [0, 0]);
                addBox(verts, ox, topY + 0.28, oz, 3.4, 0.34, 2.05, longYaw, pvBlue, [0, 0]);
              }
            }
          }
        }
      }
    }

    // 西侧辅门建筑（OSM 标注校门建筑位于西端，主大门“一号校门”另按卫星图建在二三教正前方 d=260m）
    if (info.cat === 'gate') {
      const yaw = longYaw;
      addBox(verts, cx, baseY + h + 0.3, cz, 26, 1.4, 5.5, yaw, [0.90, 0.84, 0.74], [0, 0]);
    }

    // （体育场看台已升级为独立 9 级逐级抬升彩虹阶梯大看台，避免被平顶楼体吞没！）

    if (b.name === '吉美' && ring.length === 12) {
      // 吉美拆分为西翼/东翼两块碰撞体，中间留出 13.8m 宽架空穿楼隧道供行人、电驴、校车畅行！
      const lpt = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
      const wings = [
        { label: '吉美', wRing: [ring[0], ring[1], ring[2], ring[3], lpt(ring[3], ring[4], 0.30), lpt(ring[9], ring[10], 0.70), ring[10], ring[11]] },
        { label: '吉美(东翼)', wRing: [lpt(ring[3], ring[4], 0.70), ring[4], ring[5], ring[6], ring[7], ring[8], ring[9], lpt(ring[9], ring[10], 0.30)] }
      ];
      for (const w of wings) {
        let wMinx = 1e9, wMaxx = -1e9, wMinz = 1e9, wMaxz = -1e9, wCx = 0, wCz = 0;
        for (const p of w.wRing) {
          wMinx = Math.min(wMinx, p[0]); wMaxx = Math.max(wMaxx, p[0]);
          wMinz = Math.min(wMinz, p[1]); wMaxz = Math.max(wMaxz, p[1]);
          wCx += p[0]; wCz += p[1];
        }
        colliders.push({
          name: w.label, cat: info.cat, floors, height: h, baseY, topY,
          ring: w.wRing, cx: wCx / w.wRing.length, cz: wCz / w.wRing.length,
          minx: wMinx, maxx: wMaxx, minz: wMinz, maxz: wMaxz
        });
      }
    } else {
      let minx = 1e9, maxx = -1e9, minz = 1e9, maxz = -1e9;
      for (const p of ring) {
        minx = Math.min(minx, p[0]); maxx = Math.max(maxx, p[0]);
        minz = Math.min(minz, p[1]); maxz = Math.max(maxz, p[1]);
      }
      colliders.push({
        name: b.name, cat: info.cat, floors, height: h, baseY, topY,
        ring, cx, cz, minx, maxx, minz, maxz
      });
    }
  }

  function findB(prefix) { return colliders.find(b => b.name.indexOf(prefix) === 0); }

  /* ---------------- 3D 空中连廊（参考 yuwwww 00:02/00:16，连接教学附属A-B与图书馆中庭） ---------------- */
  function buildSkybridge(x0, z0, x1, z1, bridgeY) {
    const dx = x1 - x0, dz = z1 - z0;
    const len = Math.hypot(dx, dz);
    if (len < 4) return;
    const yaw = Math.atan2(dz, dx);
    const mx = (x0 + x1) * 0.5, mz = (z0 + z1) * 0.5;
    const nx = -dz / len, nz = dx / len;
    const stone = [0.90, 0.85, 0.76], dark = [0.22, 0.25, 0.29];
    // 桥面、顶盖、两侧栏杆、廊下暖灯
    addBox(verts, mx, bridgeY, mz, len, 0.42, 4.2, yaw, stone, [0, 0]);
    addBox(verts, mx, bridgeY + 3.2, mz, len, 0.36, 4.6, yaw, stone, [0, 0]);
    addBox(verts, mx + nx * 1.95, bridgeY + 0.42, mz + nz * 1.95, len, 1.05, 0.12, yaw, dark, [0, 0]);
    addBox(verts, mx - nx * 1.95, bridgeY + 0.42, mz - nz * 1.95, len, 1.05, 0.12, yaw, dark, [0, 0]);
    const nPost = Math.max(3, Math.floor(len / 4.5));
    for (let k = 0; k <= nPost; k++) {
      const t = k / nPost;
      const px = x0 + dx * t, pz = z0 + dz * t;
      addBox(verts, px + nx * 1.95, bridgeY + 0.4, pz + nz * 1.95, 0.22, 2.85, 0.22, yaw, stone, [0, 0]);
      addBox(verts, px - nx * 1.95, bridgeY + 0.4, pz - nz * 1.95, 0.22, 2.85, 0.22, yaw, stone, [0, 0]);
      if (k > 0 && k < nPost) {
        addBox(verts, px, bridgeY + 3.08, pz, 0.55, 0.10, 0.55, yaw, [1.0, 0.86, 0.56], [5, 1.2]);
      }
    }
    // 桥下立柱直达地面
    for (const tP of [0.25, 0.75]) {
      const px = x0 + dx * tP, pz = z0 + dz * tP;
      const gy = H(px, pz) - 0.5;
      addBox(verts, px + nx * 1.6, gy, pz + nz * 1.6, 0.55, bridgeY - gy, 0.55, yaw, stone, [0, 0]);
      addBox(verts, px - nx * 1.6, gy, pz - nz * 1.6, 0.55, bridgeY - gy, 0.55, yaw, stone, [0, 0]);
    }
  }
  // 教学附属A/B已改为单层建筑，移除原高架空中连廊
  // 一岭四栋北端外墙实拍标志性深灰竖格栅金字标语：「走进校园 / 是为了更好地走向社会」+ 转角「一岭四栋」立柱牌！
  (function buildYiling4Slogan() {
    const d4 = findB('一岭1-4栋');
    if (!d4 || !d4.ring || d4.ring.length < 6) return;
    // 北端朝向一食堂与小环岛的外立面：ring[5](-249.85,128.36) -> ring[0](-272.85,121.18)
    const pA = d4.ring[5], pB = d4.ring[0];
    const dx = pB[0] - pA[0], dz = pB[1] - pA[1];
    const len = Math.hypot(dx, dz) || 1;
    const ux = dx / len, uz = dz / len;
    let nx = -uz, nz = ux;
    const mx = (pA[0] + pB[0]) * 0.5, mz = (pA[1] + pB[1]) * 0.5;
    if ((mx - d4.cx) * nx + (mz - d4.cz) * nz < 0) { nx = -nx; nz = -nz; }
    const fYaw = Math.atan2(uz, ux);
    const baseY = d4.baseY;
    const panelH = 19.6;
    const panelBot = baseY + 6.4;
    // 右侧深灰金属格栅背板 + 竖排金字标语（实拍同位置：3F~8F 靠右侧外墙）
    const sx = pA[0] + dx * 0.72 + nx * 0.24;
    const sz = pA[1] + dz * 0.72 + nz * 0.24;
    addBox(verts, sx, panelBot, sz, 7.6, panelH, 0.34, fYaw, [0.16, 0.19, 0.22], [0, 0]);
    if (signage) {
      signage.addSignQuad(sx + nx * 0.22, panelBot + panelH * 0.5, sz + nz * 0.22, 7.3, panelH - 0.4, nx, nz, 'yiling4_slogan', 0.58);
    }
    // 左侧转角深灰立柱装饰板 + 「一岭四栋」竖字
    const cx = pA[0] + dx * 0.14 + nx * 0.28;
    const cz = pA[1] + dz * 0.14 + nz * 0.28;
    addBox(verts, cx, panelBot, cz, 3.4, panelH, 0.42, fYaw, [0.18, 0.21, 0.25], [0, 0]);
    if (signage) {
      signage.addSignQuad(cx + nx * 0.26, panelBot + panelH * 0.5, cz + nz * 0.26, 3.1, panelH - 0.6, nx, nz, 'yiling4_corner', 0.24);
    }
  })();

  /* ---------------- 光明顶 · 白色尖顶礼堂（实拍 #61/#62/#63，修复前景石板广场与入口阶梯深埋接地 + 背面观景暗台） ---------------- */
  const gmdX = 7.0, gmdZ = 267.8;
  const gmdY = H(gmdX, gmdZ);
  const gmdYaw = -0.35;
  const gmdFrontX = gmdX - (-13.2) * Math.sin(gmdYaw);
  const gmdFrontZ = gmdZ + (-13.2) * Math.cos(gmdYaw);
  (function buildGuangmingding(cx, baseY, cz) {
    const yaw = gmdYaw;
    const ca = Math.cos(yaw), sa = Math.sin(yaw);
    const toW = (lx, ly, lz) => [cx + lx * ca - lz * sa, baseY + ly, cz + lx * sa + lz * ca];
    const white = [0.93, 0.95, 0.97], shadeW = [0.80, 0.84, 0.88], stone = [0.76, 0.75, 0.72];

    // 1) 光明顶前景山巅抛光石板广场（收回山巅平缓脊线 lz=-13.2，四角采样深埋毛石挡土台基，彻底根治 11.8m 悬空与草坡穿模！）
    const psTopY = baseY - 0.58;
    const pSlab = toW(0, 0, -13.2);
    const psW = 13.6, psD = 8.8;
    const psC = [toW(-psW * 0.5, 0, -13.2 - psD * 0.5), toW(psW * 0.5, 0, -13.2 - psD * 0.5), toW(psW * 0.5, 0, -13.2 + psD * 0.5), toW(-psW * 0.5, 0, -13.2 + psD * 0.5)];
    const psMinH = Math.min(H(pSlab[0], pSlab[2]), H(psC[0][0], psC[0][2]), H(psC[1][0], psC[1][2]), H(psC[2][0], psC[2][2]), H(psC[3][0], psC[3][2])) - 4.8;
    addBox(verts, pSlab[0], psMinH, pSlab[2], psW + 0.6, (psTopY - 0.14) - psMinH, psD + 0.6, yaw, [0.60, 0.58, 0.54], [6, 0]);
    addBox(verts, pSlab[0], psTopY - 0.16, pSlab[2], psW, 0.18, psD, yaw, [0.66, 0.68, 0.70], [8, 0]);
    addWalkDeck(pSlab[0], pSlab[2], psW + 0.4, psD + 0.4, yaw, psTopY + 0.04);
    // 前景广场北/西临崖安全低矮石栏杆（东侧留出登山红道与石阶衔接入口）
    for (const [lxR, lzR, sxR, szR] of [[0, -13.2 - psD * 0.5 + 0.18, psW, 0.28], [-psW * 0.5 + 0.18, -13.2, 0.28, psD]]) {
      const rp = toW(lxR, 0, lzR);
      addBox(verts, rp[0], psTopY + 0.02, rp[2], sxR, 0.68, szR, yaw, [0.84, 0.83, 0.80], [0, 0]);
    }
    // 东侧衔接环山红道终点 [12, 256] 的接地登山石阶坡道
    const trEnd = [12.0, 256.0], trEndY = Math.max(H(12.0, 256.0) + 0.26, psTopY - 2.6);
    const trStart = toW(psW * 0.5 - 0.3, 0, -13.2);
    const nTr = 8;
    const trYaw = Math.atan2(trEnd[1] - trStart[2], trEnd[0] - trStart[0]);
    for (let k = 0; k < nTr; k++) {
      const f = (k + 0.5) / nTr;
      const sx = trStart[0] + (trEnd[0] - trStart[0]) * f;
      const sz = trStart[2] + (trEnd[1] - trStart[2]) * f;
      const sy = psTopY + (trEndY - psTopY) * f;
      const sb = Math.min(psMinH, H(sx, sz) - 2.4);
      addBox(verts, sx, sb, sz, 1.35, sy - sb, 3.2, trYaw, [0.78, 0.76, 0.72], [0, 0]);
    }
    addWalkRamp(trStart[0], trStart[2], psTopY + 0.04, trEnd[0], trEnd[1], trEndY + 0.04, 1.8, false);

    // 2) 礼堂主体深埋石砌台基 + 实心接地 5 级入口台阶（无缝从 psTopY 拾级登堂至 baseY+0.80！）
    addBox(verts, cx, baseY - 14.5, cz, 14.4, 15.3, 18.4, yaw, stone, [6, 0]);
    addWalkDeck(cx, cz, 14.0, 18.0, yaw, baseY + 0.82);
    for (let st = 0; st < 5; st++) {
      const frac = (5 - st) / 5;
      const stepTop = psTopY + frac * ((baseY + 0.80) - psTopY);
      const p = toW(0, 0, -9.15 - st * 0.52);
      addBox(verts, p[0], psTopY - 1.5, p[2], 6.8, stepTop - (psTopY - 1.5), 0.62, yaw, [0.84, 0.83, 0.79], [0, 0]);
    }
    const stTopP = toW(0, 0, -8.9), stBotP = toW(0, 0, -11.6);
    addWalkRamp(stBotP[0], stBotP[2], psTopY + 0.04, stTopP[0], stTopP[2], baseY + 0.82, 3.5, false);

    // 3) 礼堂背面隐蔽观景石台（南侧悬崖畔 lz=+11.0，由东侧石板小栈道连通，供漫步观景与隐藏探索）
    const rearP = toW(0, 0, 11.0);
    const rearTopY = baseY - 0.35;
    const rearBot = Math.min(baseY - 12.0, H(rearP[0], rearP[2]) - 4.5);
    addBox(verts, rearP[0], rearBot, rearP[2], 8.6, rearTopY - rearBot, 4.8, yaw, stone, [6, 0]);
    addBox(verts, rearP[0], rearTopY - 0.12, rearP[2], 8.8, 0.16, 5.0, yaw, [0.72, 0.73, 0.75], [8, 0]);
    addWalkDeck(rearP[0], rearP[2], 8.8, 5.2, yaw, rearTopY + 0.04);
    const rearRail = toW(0, 0, 13.25);
    addBox(verts, rearRail[0], rearTopY + 0.02, rearRail[2], 8.6, 0.72, 0.26, yaw, [0.86, 0.85, 0.82], [0, 0]);
    // 东侧沿礼堂外墙连接前广场与后观景台的隐蔽石板栈道
    const sideWalkP = toW(6.2, 0, -1.0);
    addBox(verts, sideWalkP[0], rearBot, sideWalkP[2], 2.2, (psTopY + 0.15) - rearBot, 21.5, yaw, stone, [6, 0]);
    addWalkRamp(toW(6.2, 0, -10.5)[0], toW(6.2, 0, -10.5)[2], psTopY + 0.04, toW(6.2, 0, 9.8)[0], toW(6.2, 0, 9.8)[2], rearTopY + 0.04, 1.3, false);

    // 2b) 青春记忆馆 1:1 实拍五重尖拱立面（含标志性中央垂直采光缝隙！对照实拍图 14fb27de / f0e756ff）
    for (let layer = 0; layer < 5; layer++) {
      const lz = -7.0 + layer * 0.72;
      const w = 7.8 - layer * 0.80;
      const hEave = 8.0 - layer * 0.56;
      const hPeak = 14.6 - layer * 0.96;
      const thick = 0.44;
      const slitHalf = 0.085; // 中央标志性贯穿缝隙
      const col = layer % 2 === 0 ? white : shadeW;
      const lP = toW(-w * 0.44, 0.8, lz), rP = toW(w * 0.44, 0.8, lz);
      addBox(verts, lP[0], baseY + 0.8, lP[2], w * 0.22, hEave, thick, yaw, col, [0, 0]);
      addBox(verts, rP[0], baseY + 0.8, rP[2], w * 0.22, hEave, thick, yaw, col, [0, 0]);
      // 左右对称尖顶山花（中缝留空 0.17m，精准复刻实拍阳光透缝剪影！）
      const yBase = 0.8 + hEave * 0.85, yTop = 0.8 + hPeak;
      const pL = toW(-w * 0.55, yBase, lz), pTL = toW(-slitHalf, yTop, lz), pML = toW(-slitHalf, yBase + (yTop - yBase) * 0.36, lz);
      const pLB = toW(-w * 0.55, yBase, lz + thick), pTLB = toW(-slitHalf, yTop, lz + thick), pMLB = toW(-slitHalf, yBase + (yTop - yBase) * 0.36, lz + thick);
      const pR = toW(w * 0.55, yBase, lz), pTR = toW(slitHalf, yTop, lz), pMR = toW(slitHalf, yBase + (yTop - yBase) * 0.36, lz);
      const pRB = toW(w * 0.55, yBase, lz + thick), pTRB = toW(slitHalf, yTop, lz + thick), pMRB = toW(slitHalf, yBase + (yTop - yBase) * 0.36, lz + thick);
      // 左翼山花
      tri(verts, pL, pML, pTL, [-sa, 0.1, -ca], col, col, white, [0, 0], [0, 0], [0, 0], [0, 0]);
      tri(verts, pMLB, pLB, pTLB, [sa, 0.1, ca], shadeW, shadeW, white, [0, 0], [0, 0], [0, 0], [0, 0]);
      quad(verts, pL, pTL, pTLB, pLB, [-ca, 0.5, -sa], white, [0, 0]);
      quad(verts, pML, pTL, pTLB, pMLB, [ca, 0, sa], shadeW, [0, 0]);
      // 右翼山花
      tri(verts, pMR, pR, pTR, [-sa, 0.1, -ca], col, col, white, [0, 0], [0, 0], [0, 0], [0, 0]);
      tri(verts, pRB, pMRB, pTRB, [sa, 0.1, ca], shadeW, shadeW, white, [0, 0], [0, 0], [0, 0], [0, 0]);
      quad(verts, pTR, pR, pRB, pTRB, [ca, 0.5, sa], shadeW, [0, 0]);
      quad(verts, pTR, pMR, pMRB, pTRB, [-ca, 0, -sa], white, [0, 0]);
    }
    // 后部白色坡顶厅体（实拍特征：侧面细密白色竖向格栅肋条 + 厅内通透玻璃护栏！）
    const naveL = 10.6, naveW = 6.8, eaveH = 5.4, ridgeH = 9.2;
    const z0 = -3.4, z1 = z0 + naveL;
    for (let k = 0; k <= 12; k++) {
      const zk = z0 + (k / 12) * naveL;
      const lp = toW(-naveW * 0.5, 0.8, zk), rp = toW(naveW * 0.5, 0.8, zk);
      addBox(verts, lp[0], baseY + 0.8, lp[2], 0.28, eaveH, 0.24, yaw, white, [0, 0]);
      addBox(verts, rp[0], baseY + 0.8, rp[2], 0.28, eaveH, 0.24, yaw, white, [0, 0]);
    }
    quad(verts, toW(-naveW * 0.48, 0.8, z0), toW(-naveW * 0.48, 0.8, z1), toW(-naveW * 0.48, 0.8 + eaveH, z1), toW(-naveW * 0.48, 0.8 + eaveH, z0), [-ca, 0, -sa], shadeW, [0, 0]);
    quad(verts, toW(naveW * 0.48, 0.8, z1), toW(naveW * 0.48, 0.8, z0), toW(naveW * 0.48, 0.8 + eaveH, z0), toW(naveW * 0.48, 0.8 + eaveH, z1), [ca, 0, sa], white, [0, 0]);
    quad(verts, toW(-naveW * 0.52, 0.8 + eaveH, z0), toW(0, 0.8 + ridgeH, z0), toW(0, 0.8 + ridgeH, z1), toW(-naveW * 0.52, 0.8 + eaveH, z1), [-ca * 0.65, 0.76, -sa * 0.65], white, [0, 0]);
    quad(verts, toW(0, 0.8 + ridgeH, z0), toW(naveW * 0.52, 0.8 + eaveH, z0), toW(naveW * 0.52, 0.8 + eaveH, z1), toW(0, 0.8 + ridgeH, z1), [ca * 0.65, 0.76, sa * 0.65], shadeW, [0, 0]);
    // 厅内暖光与后窗不锈钢玻璃护栏
    const gIn = toW(0, 1.2, -1.5);
    addBox(verts, gIn[0], baseY + 1.2, gIn[2], 1.1, 4.4, 1.1, yaw, [1.0, 0.88, 0.62], [7, 1.0]);
    const railP = toW(0, 0.8, z1 - 0.35);
    addBox(verts, railP[0], baseY + 1.72, railP[2], naveW - 0.6, 0.08, 0.08, yaw, [0.78, 0.82, 0.86], [0, 0]);

    // 2c) 青春记忆馆门前实拍景致：左侧木柱导览牌「青春记忆馆」 + 广场边三块圆润景石 + 右侧草坪天然石桌与3张石凳！
    const boardP = toW(-6.2, 0, -10.4);
    const bY = Math.max(psTopY, H(boardP[0], boardP[2]));
    addBox(verts, boardP[0], bY - 0.8, boardP[2], 0.24, 1.95, 0.24, yaw, [0.58, 0.42, 0.22], [0, 0]);
    addBox(verts, boardP[0], bY + 1.05, boardP[2], 2.15, 0.92, 0.14, yaw, [0.14, 0.28, 0.46], [0, 0]);
    if (signage) {
      const fnX = Math.sin(yaw), fnZ = -Math.cos(yaw);
      signage.addSignQuad(boardP[0] + fnX * 0.09, bY + 1.50, boardP[2] + fnZ * 0.09, 2.02, 0.80, fnX, fnZ, 'sign_youth_hall', 0.42);
      signage.addSignQuad(boardP[0] - fnX * 0.09, bY + 1.50, boardP[2] - fnZ * 0.09, 2.02, 0.80, -fnX, -fnZ, 'sign_youth_hall', 0.32);
    }
    // 广场前沿三块自然卵石
    for (const [bx, bz, bw, bh, bd] of [[-1.6, -16.8, 1.4, 0.65, 1.0], [0.8, -17.1, 1.2, 0.56, 0.92], [3.1, -16.7, 1.5, 0.68, 1.05]]) {
      const bp = toW(bx, 0, bz);
      addBox(verts, bp[0], psTopY - 0.15, bp[2], bw, bh, bd, yaw + bx * 0.2, [0.58, 0.56, 0.50], [6, 0]);
    }
    // 右侧草坪天然石桌 + 3 张石凳
    const tblP = toW(8.4, 0, -14.2);
    const tY = H(tblP[0], tblP[2]);
    addBox(verts, tblP[0], tY - 0.6, tblP[2], 1.25, 1.38, 1.25, yaw, [0.48, 0.46, 0.42], [6, 0]);
    for (const [ox, oz] of [[-1.15, -0.35], [1.15, -0.25], [0.1, 1.18]]) {
      const sp = toW(8.4 + ox, 0, -14.2 + oz);
      const sy = H(sp[0], sp[2]);
      addBox(verts, sp[0], sy - 0.5, sp[2], 0.62, 0.95, 0.56, yaw + ox, [0.52, 0.50, 0.46], [6, 0]);
    }

    // 4) 山巅中式六角观景凉亭（1:1 复刻实拍日出图 5124d5af：圆形石台基 + 6根红木亭柱 + 围合美人靠木长椅 + 重檐翘角六角攒尖顶！）
    const pav = toW(-13.5, 0, -4.5);
    const pavY = H(pav[0], pav[2]);
    const pavBot = Math.min(pavY - 3.6, H(pav[0] - 2.8, pav[2] - 2.8) - 2.5, H(pav[0] + 2.8, pav[2] + 2.8) - 2.5);
    const hexR = 2.65;
    // 圆形/八边石台底座 + 可行走台面
    addBox(verts, pav[0], pavBot, pav[2], 5.6, (pavY + 0.32) - pavBot, 5.6, yaw, [0.68, 0.66, 0.62], [6, 0]);
    addBox(verts, pav[0], pavBot, pav[2], 5.6, (pavY + 0.32) - pavBot, 5.6, yaw + Math.PI * 0.25, [0.68, 0.66, 0.62], [6, 0]);
    addWalkDeck(pav[0], pav[2], 5.6, 5.6, yaw, pavY + 0.34);
    const timberDk = [0.30, 0.16, 0.12], tileDk = [0.18, 0.20, 0.24], eaveTip = [0.24, 0.26, 0.30];
    for (let hi = 0; hi < 6; hi++) {
      const a0 = yaw + (hi / 6) * Math.PI * 2;
      const a1 = yaw + ((hi + 1) / 6) * Math.PI * 2;
      const am = (a0 + a1) * 0.5;
      const px0 = pav[0] + Math.cos(a0) * hexR, pz0 = pav[2] + Math.sin(a0) * hexR;
      // 亭柱
      addBox(verts, px0, pavY + 0.30, pz0, 0.22, 3.15, 0.22, a0, timberDk, [0, 0]);
      // 留出 2 个入口，其余 4 面建美人靠木长椅与护栏
      if (hi !== 0 && hi !== 3) {
        const mx = pav[0] + Math.cos(am) * (hexR * 0.86), mz = pav[2] + Math.sin(am) * (hexR * 0.86);
        addBox(verts, mx, pavY + 0.72, mz, 2.25, 0.10, 0.42, am + Math.PI * 0.5, [0.46, 0.28, 0.16], [0, 0]);
        addBox(verts, mx, pavY + 1.12, mz, 2.25, 0.12, 0.12, am + Math.PI * 0.5, timberDk, [0, 0]);
      }
      // 额枋横梁 + 六角翘角飞檐翼
      const ex = pav[0] + Math.cos(am) * (hexR * 0.92), ez = pav[2] + Math.sin(am) * (hexR * 0.92);
      addBox(verts, ex, pavY + 3.10, ez, 2.75, 0.28, 0.24, am + Math.PI * 0.5, timberDk, [0, 0]);
      const tipX = pav[0] + Math.cos(a0) * (hexR + 0.82), tipZ = pav[2] + Math.sin(a0) * (hexR + 0.82);
      addBox(verts, tipX, pavY + 3.42, tipZ, 0.55, 0.20, 0.55, a0, eaveTip, [0, 0]);
    }
    // 六角攒尖黛瓦屋顶（3层叠檐 + 宝顶）
    for (let li = 0; li < 3; li++) {
      const sz = 6.2 - li * 1.75;
      const yL = pavY + 3.30 + li * 0.46;
      addBox(verts, pav[0], yL, pav[2], sz, 0.42, sz * 0.88, yaw, tileDk, [0, 0]);
      addBox(verts, pav[0], yL, pav[2], sz, 0.42, sz * 0.88, yaw + Math.PI / 3, tileDk, [0, 0]);
      addBox(verts, pav[0], yL, pav[2], sz, 0.42, sz * 0.88, yaw + (Math.PI * 2) / 3, tileDk, [0, 0]);
    }
    addBox(verts, pav[0], pavY + 4.68, pav[2], 0.42, 0.52, 0.42, yaw, [0.95, 0.82, 0.42], [5, 0.9]);

    const ring = [toW(-4.8, 0, -8.5), toW(4.8, 0, -8.5), toW(4.8, 0, 8.2), toW(-4.8, 0, 8.2)].map(p => [p[0], p[2]]);
    let minx = 1e9, maxx = -1e9, minz = 1e9, maxz = -1e9;
    for (const p of ring) {
      minx = Math.min(minx, p[0]); maxx = Math.max(maxx, p[0]);
      minz = Math.min(minz, p[1]); maxz = Math.max(maxz, p[1]);
    }
    colliders.push({
      name: '青春记忆馆（光明顶）', cat: 'landmark', floors: 4, height: 15.0,
      baseY, topY: baseY + 15.0, ring, cx, cz, minx, maxx, minz, maxz
    });
  })(gmdX, gmdY, gmdZ);

  /* ---------------- 3D 标准田径场（按体育场看台真实坐标精准 1:1 贴合卫星操场） ---------------- */
  let stadiumInfo = { scx: 11.5, scz: -73.3, turfY: 0, dirX: [0.878, 0.478], dirZ: [-0.478, 0.878], yaw: 0.5, pW: 31.0, pL: 48.0 };
  (function buildStadiumDetails() {
    const stand = findB('体育场看台');
    // 由看台长边精确推导真实操场朝向（NE-SW：沿南偏西方向 ux=-0.478, uz=+0.878）
    const dirZ = [-0.478, 0.878];  // 操场长轴方向（看台长边方向）
    const dirX = [0.878, 0.478];   // 操场短轴方向（由看台垂直指向球场中心）
    const scx = stand ? stand.cx + dirX[0] * 49.0 : 11.5;
    const scz = stand ? stand.cz + dirX[1] * 49.0 : -73.3;
    const sy = H(scx, scz);
    const yaw = Math.atan2(dirX[1], dirX[0]); // 局部X轴与世界X轴夹角 ≈ +28.5°
    const toW = (lx, lz) => [scx + lx * dirX[0] + lz * dirZ[0], scz + lx * dirX[1] + lz * dirZ[1]];
    const white = [0.96, 0.97, 0.98], poleCol = [0.76, 0.79, 0.82];

    // 1. 3D 绿茵足球场（62m x 96m，完整落在标准跑道直道+弯道内圈，绝不外凸）
    const pW = 31.0, pL = 48.0;
    const c0 = toW(-pW, -pL), c1 = toW(pW, -pL), c2 = toW(pW, pL), c3 = toW(-pW, pL);
    const turfY = sy + 0.30;
    stadiumInfo = { scx, scz, turfY, dirX, dirZ, yaw, pW, pL };
    quad(verts,
      [c0[0], turfY, c0[1]], [c1[0], turfY, c1[1]], [c2[0], turfY, c2[1]], [c3[0], turfY, c3[1]],
      [0, 1, 0], [0.20, 0.48, 0.22], [9, 1],
      [-33.0, -50.0], [33.0, -50.0], [33.0, 50.0], [-33.0, 50.0]
    );

    // 2. 3D 真跑道形（双直道 + 双半圆弯道）红色塑胶 8 道跑道 + 整圈白色混凝土道牙与深埋石砌挡土护坡（任何角度绝不浮空！）
    const trackY = sy + 0.26;
    const trackCol = [0.68, 0.26, 0.20];
    const curbColT = [0.84, 0.83, 0.79];
    const skirtColT = [0.58, 0.56, 0.51];
    const rIn = 31.2, rOut = 41.0, rCurb = 42.1, halfStraight = 40.0;
    addWalkDeck(scx, scz, rCurb * 2, (halfStraight + rCurb) * 2, yaw, trackY + 0.02);
    // 跑道内圈半圆草坪端头 + 双半圆弯道跑道 + 外缘白边与深埋护坡挡墙
    for (const sign of [-1, 1]) {
      const zc = sign * halfStraight;
      const ctr = toW(0, zc);
      const N = 20;
      for (let i = 0; i < N; i++) {
        const a0 = (sign < 0 ? Math.PI : 0) + (i / N) * Math.PI;
        const a1 = (sign < 0 ? Math.PI : 0) + ((i + 1) / N) * Math.PI;
        const q0 = toW(Math.cos(a0) * rIn, zc + Math.sin(a0) * rIn);
        const q1 = toW(Math.cos(a1) * rIn, zc + Math.sin(a1) * rIn);
        tri(verts, [ctr[0], trackY + 0.02, ctr[1]], [q0[0], trackY + 0.02, q0[1]], [q1[0], trackY + 0.02, q1[1]],
          [0, 1, 0], [0.22, 0.48, 0.23], [0.22, 0.48, 0.23], [0.22, 0.48, 0.23], [0, 0], [0, 0], [0, 0], [0, 0]);
        const o0 = toW(Math.cos(a0) * rOut, zc + Math.sin(a0) * rOut);
        const o1 = toW(Math.cos(a1) * rOut, zc + Math.sin(a1) * rOut);
        quad(verts,
          [q0[0], trackY, q0[1]], [o0[0], trackY, o0[1]], [o1[0], trackY, o1[1]], [q1[0], trackY, q1[1]],
          [0, 1, 0], trackCol, [9, 0], [0, i], [1, i], [1, i + 1], [0, i + 1]
        );
        // 外圈白色道牙 + 实心石砌挡土护坡直入山坡底层，杜绝半圆弯道底部镂空
        const c0o = toW(Math.cos(a0) * rCurb, zc + Math.sin(a0) * rCurb);
        const c1o = toW(Math.cos(a1) * rCurb, zc + Math.sin(a1) * rCurb);
        quad(verts,
          [o0[0], trackY + 0.03, o0[1]], [c0o[0], trackY + 0.03, c0o[1]], [c1o[0], trackY + 0.03, c1o[1]], [o1[0], trackY + 0.03, o1[1]],
          [0, 1, 0], curbColT, [0, 0]
        );
        const am = (a0 + a1) * 0.5;
        const nOut = [Math.cos(am) * dirX[0] + Math.sin(am) * dirZ[0], 0.08, Math.cos(am) * dirX[1] + Math.sin(am) * dirZ[1]];
        const b0 = Math.min(trackY - 3.6, H(c0o[0], c0o[1]) - 3.5);
        const b1 = Math.min(trackY - 3.6, H(c1o[0], c1o[1]) - 3.5);
        quad(verts,
          [c0o[0], trackY + 0.03, c0o[1]], [c0o[0], b0, c0o[1]], [c1o[0], b1, c1o[1]], [c1o[0], trackY + 0.03, c1o[1]],
          nOut, skirtColT, [6, 0]
        );
      }
    }
    // 两侧直道 + 外缘白边与深埋护坡挡墙
    for (const sx of [-1, 1]) {
      const inA = toW(sx * rIn, -halfStraight), outA = toW(sx * rOut, -halfStraight);
      const inB = toW(sx * rIn, halfStraight), outB = toW(sx * rOut, halfStraight);
      quad(verts,
        [inA[0], trackY, inA[1]], [outA[0], trackY, outA[1]], [outB[0], trackY, outB[1]], [inB[0], trackY, inB[1]],
        [0, 1, 0], trackCol, [9, 0], [0, 0], [1, 0], [1, 1], [0, 1]
      );
      const cA = toW(sx * rCurb, -halfStraight), cB = toW(sx * rCurb, halfStraight);
      quad(verts,
        [outA[0], trackY + 0.03, outA[1]], [cA[0], trackY + 0.03, cA[1]], [cB[0], trackY + 0.03, cB[1]], [outB[0], trackY + 0.03, outB[1]],
        [0, 1, 0], curbColT, [0, 0]
      );
      const bA = Math.min(trackY - 3.6, H(cA[0], cA[1]) - 3.5);
      const bB = Math.min(trackY - 3.6, H(cB[0], cB[1]) - 3.5);
      const nSide = [sx * dirX[0], 0.08, sx * dirX[1]];
      if (sx > 0) {
        quad(verts, [cA[0], trackY + 0.03, cA[1]], [cA[0], bA, cA[1]], [cB[0], bB, cB[1]], [cB[0], trackY + 0.03, cB[1]], nSide, skirtColT, [6, 0]);
      } else {
        quad(verts, [cB[0], trackY + 0.03, cB[1]], [cB[0], bB, cB[1]], [cA[0], bA, cA[1]], [cA[0], trackY + 0.03, cA[1]], nSide, skirtColT, [6, 0]);
      }
    }

    // 3. 南北足球门（含 3D 白色球门网框架 + 后网/侧网/顶网，球踢进去会被稳稳兜住！）
    const netCol = [0.92, 0.94, 0.96];
    for (const endZ of [-47.5, 47.5]) {
      const outS = endZ > 0 ? 1 : -1;
      const depth = 2.30;
      const backZ = endZ + outS * depth;
      const midZ = endZ + outS * (depth * 0.5);
      const gH = 2.44;
      const gL = toW(-3.66, endZ), gR = toW(3.66, endZ), gM = toW(0, endZ);
      // 主球门框（立柱 + 横梁）
      addBox(verts, gL[0], turfY, gL[1], 0.16, gH, 0.16, yaw, white, [0, 0]);
      addBox(verts, gR[0], turfY, gR[1], 0.16, gH, 0.16, yaw, white, [0, 0]);
      addBox(verts, gM[0], turfY + gH - 0.06, gM[1], 7.48, 0.16, 0.16, yaw, white, [0, 0]);
      // 后部金属支撑框（后立柱 + 后横梁 + 后地梁 + 两侧顶/地纵梁）
      const bL = toW(-3.66, backZ), bR = toW(3.66, backZ), bM = toW(0, backZ);
      addBox(verts, bL[0], turfY, bL[1], 0.10, gH - 0.08, 0.10, yaw, poleCol, [0, 0]);
      addBox(verts, bR[0], turfY, bR[1], 0.10, gH - 0.08, 0.10, yaw, poleCol, [0, 0]);
      addBox(verts, bM[0], turfY + gH - 0.12, bM[1], 7.36, 0.09, 0.09, yaw, poleCol, [0, 0]);
      addBox(verts, bM[0], turfY + 0.02, bM[1], 7.36, 0.08, 0.08, yaw, poleCol, [0, 0]);
      for (const sx of [-3.66, 3.66]) {
        const sM = toW(sx, midZ);
        addBox(verts, sM[0], turfY + gH - 0.10, sM[1], 0.08, 0.08, depth, yaw, poleCol, [0, 0]);
        addBox(verts, sM[0], turfY + 0.02, sM[1], 0.08, 0.08, depth, yaw, poleCol, [0, 0]);
      }
      // 3D 白色网格球门网（后网 + 左右侧网 + 顶网）
      for (let xi = -3.0; xi <= 3.01; xi += 0.60) {
        const np = toW(xi, backZ);
        addBox(verts, np[0], turfY + 0.05, np[1], 0.032, gH - 0.16, 0.032, yaw, netCol, [0, 0]);
        const tp = toW(xi, midZ);
        addBox(verts, tp[0], turfY + gH - 0.08, tp[1], 0.032, 0.032, depth, yaw, netCol, [0, 0]);
      }
      for (let yi = 0.42; yi <= 2.15; yi += 0.42) {
        addBox(verts, bM[0], turfY + yi, bM[1], 7.30, 0.032, 0.032, yaw, netCol, [0, 0]);
        for (const sx of [-3.66, 3.66]) {
          const sM = toW(sx, midZ);
          addBox(verts, sM[0], turfY + yi, sM[1], 0.032, 0.032, depth, yaw, netCol, [0, 0]);
        }
      }
      for (let di = 0.55; di < depth - 0.2; di += 0.55) {
        const dz = endZ + outS * di;
        const tm = toW(0, dz);
        addBox(verts, tm[0], turfY + gH - 0.08, tm[1], 7.30, 0.032, 0.032, yaw, netCol, [0, 0]);
        for (const sx of [-3.66, 3.66]) {
          const sp = toW(sx, dz);
          addBox(verts, sp[0], turfY + 0.05, sp[1], 0.032, gH - 0.16, 0.032, yaw, netCol, [0, 0]);
        }
      }
    }
    // 3b. 田径场东北端半圆草坪「标准升旗台」（1:1 对照校园实拍图 stadium.jpg：三阶汉白玉台基 + 不锈钢围栏 + 三根高耸不锈钢旗杆 + 飘扬五星红旗 + 夜间射灯！）
    (function buildStadiumFlagPlatform() {
      const fz = -61.5;
      const [fcx, fcz] = toW(0, fz);
      const marble = [0.90, 0.89, 0.86], marbleDk = [0.78, 0.77, 0.74], railSteel = [0.76, 0.79, 0.82];
      const goldBall = [0.98, 0.82, 0.28], flagRed = [0.88, 0.10, 0.12], starGold = [0.98, 0.88, 0.24];
      // 三层阶梯式汉白玉升旗台基座（逐级抬高 0.22m，正面朝向足球场 +dirZ）
      addBox(verts, fcx, turfY - 0.1, fcz, 11.4, 0.34, 6.2, yaw, marbleDk, [0, 0]);
      addBox(verts, fcx, turfY + 0.24, fcz, 10.2, 0.22, 5.2, yaw, marble, [0, 0]);
      addBox(verts, fcx, turfY + 0.46, fcz, 9.0, 0.22, 4.2, yaw, marble, [0, 0]);
      addWalkDeck(fcx, fcz, 10.6, 5.6, yaw, turfY + 0.70);
      const topY = turfY + 0.68;
      // 台面四周不锈钢护栏（正面中央留出 2.6m 庄严步梯入口）
      for (const side of [-1, 1]) {
        const [rx, rz] = toW(side * 4.35, fz);
        addBox(verts, rx, topY, rz, 0.08, 0.92, 4.0, yaw, railSteel, [0, 0]);
        const [fx, fz2] = toW(side * 2.85, fz + 2.0);
        addBox(verts, fx, topY + 0.82, fz2, 3.0, 0.07, 0.07, yaw, railSteel, [0, 0]);
        addBox(verts, fx, topY, fz2, 0.12, 0.92, 0.12, yaw, marbleDk, [0, 0]);
      }
      const [bkx, bkz] = toW(0, fz - 2.0);
      addBox(verts, bkx, topY + 0.82, bkz, 8.8, 0.07, 0.07, yaw, railSteel, [0, 0]);
      // 三根不锈钢锥形旗杆（中间主国旗杆 17.5m，左右副旗杆 15.0m，1:1 还原实拍图！）
      const poles = [
        { lx: 0, h: 17.5, isMain: true },
        { lx: -2.8, h: 15.0, isMain: false },
        { lx: 2.8, h: 15.0, isMain: false }
      ];
      for (const p of poles) {
        const [px, pz] = toW(p.lx, fz - 0.6);
        // 旗杆石座 + 底座法兰 + 分段渐细银白不锈钢杆 + 金色圆球顶冠
        addBox(verts, px, topY, pz, 0.68, 0.42, 0.68, yaw, marbleDk, [0, 0]);
        addBox(verts, px, topY + 0.42, pz, 0.22, p.h * 0.45, 0.22, yaw, railSteel, [0, 0]);
        addBox(verts, px, topY + 0.42 + p.h * 0.45, pz, 0.14, p.h * 0.55, 0.14, yaw, [0.86, 0.89, 0.92], [0, 0]);
        addBox(verts, px, topY + p.h + 0.42, pz, 0.28, 0.28, 0.28, 0, goldBall, [5, 0.9]);
        // 中央主杆高挂迎风舒展的五星红旗（微风波浪双段造型 + 金色五角星标识）
        if (p.isMain) {
          const fy = topY + p.h - 1.55;
          const [f1x, f1z] = toW(p.lx + 0.95, fz - 0.55);
          const [f2x, f2z] = toW(p.lx + 2.45, fz - 0.35);
          addBox(verts, f1x, fy, f1z, 1.75, 1.72, 0.07, yaw + 0.08, flagRed, [0, 0]);
          addBox(verts, f2x, fy - 0.06, f2z, 1.45, 1.70, 0.07, yaw - 0.10, [0.82, 0.09, 0.11], [0, 0]);
          // 旗面左上角大五角星 + 环绕四小星（双面可见）
          const [stX, stZ] = toW(p.lx + 0.52, fz - 0.58);
          addBox(verts, stX, fy + 1.05, stZ, 0.34, 0.34, 0.10, yaw + 0.08, starGold, [5, 0.5]);
          for (const [ox, oy] of [[0.42, 0.24], [0.54, 0.04], [0.52, -0.18], [0.36, -0.34]]) {
            const [sx, sz] = toW(p.lx + 0.52 + ox, fz - 0.58 + ox * 0.08);
            addBox(verts, sx, fy + 1.05 + oy, sz, 0.12, 0.12, 0.10, yaw + 0.08, starGold, [5, 0.5]);
          }
        }
      }
      // 升旗台两侧迎宾红花盆栽 + 夜间向旗杆投光地灯
      for (const side of [-1, 1]) {
        const [flX, flZ] = toW(side * 4.8, fz + 2.3);
        addBox(verts, flX, turfY, flZ, 0.85, 0.62, 0.85, yaw, marbleDk, [0, 0]);
        addShrubCluster(flX, turfY + 0.72, flZ, 0.62, [0.76, 0.16, 0.24], [0.92, 0.30, 0.36]);
        const [ltX, ltZ] = toW(side * 1.8, fz + 1.3);
        addBox(verts, ltX, topY, ltZ, 0.24, 0.14, 0.24, yaw, [0.18, 0.20, 0.24], [0, 0]);
        addBox(verts, ltX, topY + 0.12, ltZ, 0.18, 0.06, 0.18, yaw, [1.0, 0.94, 0.76], [5, 1.5]);
      }
      addTerrainDiscDecal(lightVerts, fcx, fcz, 0.28, 10.5, [1.0, 0.92, 0.74, 0.50], [1.0, 0.84, 0.60, 0.0], 12);
    })();
    // 4. 4 座 22m 高杆运动场照明灯塔
    for (const [lx, lz] of [[-46, -54], [46, -54], [-46, 54], [46, 54]]) {
      const [px, pz] = toW(lx, lz);
      const py = H(px, pz);
      addBox(verts, px, py - 1, pz, 0.55, 22.5, 0.55, yaw, poleCol, [0, 0]);
      addBox(verts, px, py + 21.0, pz, 4.4, 1.3, 0.6, yaw, [0.98, 0.98, 1.0], [5, 1.6]);
      addTerrainDiscDecal(lightVerts, px, pz, 0.34, 22.0, [0.95, 0.96, 1.0, 0.28], [0.95, 0.96, 1.0, 0.0], 14);
    }
    // 5. 东侧齐平红绿大篮球场 + 7级观赛大台阶楼梯 + 3m高台观景小道 + 后排露天羽毛球场（对照用户实拍图 1:1 复原！）
    const courtY = sy + 0.28;
    const upperY = sy + 3.05;
    const fenceCol = [0.14, 0.42, 0.30];
    const greenApron = [0.14, 0.42, 0.30];
    const redCourt = [0.72, 0.28, 0.22];
    const hoopTeal = [0.14, 0.62, 0.48];
    const stairStone = [0.76, 0.74, 0.70];

    // 5a. 与跑道完全齐平的红绿大篮球场（lx=46.5..73.5，零高墙遮挡，带深埋石砌实心台基彻底告别底脚悬空！）
    const bA = toW(46.5, -51), bB = toW(73.5, -51), bC = toW(73.5, 51), bD = toW(46.5, 51);
    const bCtr = toW(60.0, 0);
    // 严格锁定篮球场及观赛大台阶下方地形天花板，彻底根治草坡三角穿出红绿球场与篮架底脚！
    if (terrain.carveBuildingPad) {
      terrain.carveBuildingPad([bA, bB, bC, bD], courtY - 0.20, { innerR: 11.5, outerR: 20.0 });
    }
    const subBaseY = Math.min(
      courtY - 3.2,
      H(...bA), H(...bB), H(...bC), H(...bD),
      H(...toW(84.8, 56)), H(...toW(84.8, -56)), H(...toW(96.6, 46)), H(...toW(96.6, -46))
    ) - 2.4;
    const plinthCol = [0.60, 0.58, 0.54];
    for (let s = 0; s < 4; s++) {
      const szL = -51 + (s + 0.5) * (102 / 4);
      const [fx, fz] = toW(60.0, szL);
      addBox(verts, fx, subBaseY, fz, 27.2, (courtY - 0.02) - subBaseY, 102 / 4 + 0.12, yaw, plinthCol, [6, 0]);
    }
    addWalkDeck(bCtr[0], bCtr[1], 27.5, 102.5, yaw, courtY + 0.04);
    quad(verts,
      [bA[0], courtY, bA[1]], [bD[0], courtY, bD[1]], [bC[0], courtY, bC[1]], [bB[0], courtY, bB[1]],
      [0, 1, 0], greenApron, [0, 0]
    );
    // 4 片大型红面绿边标准篮球场 + 青绿双立柱篮架 + 白色球场标线 + 3 座高杆多头照明灯（还原第二张实拍！）
    for (let k = 0; k < 4; k++) {
      const czL = (k - 1.5) * 24.5;
      const q0 = toW(48.5, czL - 9.8), q1 = toW(71.5, czL - 9.8), q2 = toW(71.5, czL + 9.8), q3 = toW(48.5, czL + 9.8);
      const qy = courtY + 0.03;
      quad(verts, [q0[0], qy, q0[1]], [q3[0], qy, q3[1]], [q2[0], qy, q2[1]], [q1[0], qy, q1[1]], [0, 1, 0], redCourt, [0, 0]);
      // 绿漆禁区 + 白色边线/中线/罚球线
      for (const kx of [52.0, 68.0]) {
        const [kcx, kcz] = toW(kx, czL);
        addBox(verts, kcx, qy + 0.01, kcz, 5.2, 0.02, 4.9, yaw, greenApron, [0, 0]);
      }
      const [mX, mZ] = toW(60.0, czL);
      addBox(verts, mX, qy + 0.025, mZ, 0.14, 0.02, 19.6, yaw, white, [0, 0]);
      addBox(verts, mX, qy + 0.025, mZ, 23.0, 0.02, 0.14, yaw, white, [0, 0]);
      for (const ez of [-9.8, 9.8]) {
        const [ex, ezW] = toW(60.0, czL + ez);
        addBox(verts, ex, qy + 0.025, ezW, 23.0, 0.02, 0.14, yaw, white, [0, 0]);
      }
      for (const ex of [48.5, 71.5]) {
        const [exW, ezW] = toW(ex, czL);
        addBox(verts, exW, qy + 0.025, ezW, 0.14, 0.02, 19.6, yaw, white, [0, 0]);
      }
      // 实拍同款青绿色双斜撑移动篮球架（配白框篮板与绿色配重底座）
      for (const side of [-1, 1]) {
        const bxL = 60.0 + side * 12.1;
        const [bx, bz] = toW(bxL, czL);
        addBox(verts, bx, qy, bz, 1.35, 0.55, 1.05, yaw, hoopTeal, [0, 0]);
        addBox(verts, bx, qy + 0.55, bz, 0.24, 2.75, 0.24, yaw, hoopTeal, [0, 0]);
        const [armX, armZ] = toW(bxL - side * 0.75, czL);
        addBox(verts, armX, qy + 3.05, armZ, 1.45, 0.20, 0.20, yaw, hoopTeal, [0, 0]);
        const [bbX, bbZ] = toW(bxL - side * 1.45, czL);
        addBox(verts, bbX, qy + 2.72, bbZ, 0.10, 1.10, 1.82, yaw, white, [0, 0]);
        addBox(verts, bbX - dirX[0] * side * 0.26, qy + 2.90, bbZ - dirX[1] * side * 0.26, 0.45, 0.06, 0.45, yaw, [0.92, 0.34, 0.12], [0, 0]);
      }
    }
    // 篮球场中轴 3 座纤细白色多头照明灯塔（实拍第二张发光圆盘灯头！）
    for (const lz of [-36, 0, 36]) {
      const [lx, lzW] = toW(60.0, lz);
      addBox(verts, lx, courtY, lzW, 0.26, 12.5, 0.26, yaw, [0.90, 0.92, 0.94], [0, 0]);
      addBox(verts, lx, courtY + 12.3, lzW, 2.1, 0.45, 2.1, yaw, [1.0, 0.96, 0.84], [5, 1.65]);
      addTerrainDiscDecal(lightVerts, lx, lzW, 0.34, 18.0, [1.0, 0.92, 0.74, 0.36], [1.0, 0.88, 0.66, 0.0], 12);
    }

    // 5b. 7 级可坐可走的观赛大台阶楼梯（lx=73.5..80.5，分段构筑避免长条投影拉伸）
    const N_BLEACH = 7;
    const N_SEG = 8;
    const segLen = 101.0 / N_SEG;
    for (let i = 0; i < N_BLEACH; i++) {
      const t = (i + 0.5) / N_BLEACH;
      const sxL = 73.5 + t * 7.0;
      const stepH = courtY + ((i + 1) / N_BLEACH) * (upperY - courtY);
      const colS = (i % 2 ? stairStone : [0.71, 0.69, 0.65]);
      for (let s = 0; s < N_SEG; s++) {
        const szL = -50.5 + (s + 0.5) * segLen;
        const [sx, sz] = toW(sxL, szL);
        addBox(verts, sx, subBaseY, sz, 1.08, (stepH - subBaseY), segLen + 0.05, yaw, colS, [0, 0]);
      }
    }
    // 封严观赛大台阶南北两端侧墙，消除侧边缺口
    for (const endZ of [-50.8, 50.8]) {
      const [ex, ez] = toW(77.0, endZ);
      addBox(verts, ex, subBaseY, ez, 7.6, (upperY + 0.22) - subBaseY, 0.65, yaw, plinthCol, [6, 0]);
    }
    // 注册观赛大台阶为平滑可行走坡道（可随时走上走下观赛！并注册全部可坐观赛台阶座位）
    addWalkRamp(...toW(73.5, 0), courtY + 0.04, ...toW(80.5, 0), upperY + 0.04, 51.0);
    const bleachFaceYaw = Math.atan2(-dirX[0], dirX[1]);
    for (let i = 0; i < N_BLEACH; i++) {
      const sxL = 73.5 + ((i + 0.5) / N_BLEACH) * 7.0;
      const stepH = courtY + ((i + 1) / N_BLEACH) * (upperY - courtY);
      for (let szL = -46; szL <= 46; szL += 4.0) {
        const [bx, bz] = toW(sxL, szL);
        outdoorSeats.push({
          x: bx, y: stepH - 0.42, z: bz, yaw: bleachFaceYaw,
          label: '篮球场观赛大台阶 第' + (i + 1) + '级'
        });
      }
    }

    // 5c. 3m 高台观景小道（lx=80.5..84.8，北段平直 lz=-56..+46，南端 lz=+46..+57.5 做平滑缓坡直落门口白色水泥马路 [57,15]，步行/电驴顺滑上下！）
    const pA = toW(80.5, -56), pB = toW(84.8, -56), pC = toW(84.8, 46), pD = toW(80.5, 46);
    const pCtr = toW(82.65, -5);
    for (let s = 0; s < 4; s++) {
      const szL = -56 + (s + 0.5) * (102 / 4);
      const [fx, fz] = toW(82.65, szL);
      addBox(verts, fx, subBaseY, fz, 4.4, (upperY - 0.02) - subBaseY, 102 / 4 + 0.12, yaw, plinthCol, [6, 0]);
    }
    addWalkDeck(pCtr[0], pCtr[1], 4.6, 102.5, yaw, upperY + 0.04);
    quad(verts, [pA[0], upperY, pA[1]], [pD[0], upperY, pD[1]], [pC[0], upperY, pC[1]], [pB[0], upperY, pB[1]], [0, 1, 0], [0.80, 0.78, 0.74], [8, 0]);
    // 南端平滑无障碍小缓坡（lz=46 -> 58.2，严丝合缝顺接下方白色水泥路，侧面带实心梯形挡土墙与矮路缘！）
    const rEndZ = 58.2;
    const rTopL = toW(80.5, 46), rTopR = toW(84.8, 46);
    const rBotL = toW(80.5, rEndZ), rBotR = toW(84.8, rEndZ);
    const rBotCtr = toW(82.65, rEndZ);
    const rampEndY = Math.min(upperY - 0.5, Math.max(H(rBotCtr[0], rBotCtr[1]) + 0.12, roadHeightAt(rBotCtr[0], rBotCtr[1]) + 0.04));
    const rLen = rEndZ - 46;
    const rSlopeH = upperY - rampEndY;
    const rHyp = Math.hypot(rLen, rSlopeH) || 1;
    const rNrm = [dirZ[0] * (rSlopeH / rHyp), rLen / rHyp, dirZ[1] * (rSlopeH / rHyp)];
    // 缓坡光滑水泥斜顶面
    quad(verts,
      [rTopL[0], upperY, rTopL[1]], [rBotL[0], rampEndY, rBotL[1]],
      [rBotR[0], rampEndY, rBotR[1]], [rTopR[0], upperY, rTopR[1]],
      rNrm, [0.80, 0.78, 0.74], [8, 0]
    );
    // 缓坡左右两侧梯形实心挡土侧墙 + 底端封口（彻底告别垂直断崖！）
    quad(verts,
      [rTopL[0], upperY, rTopL[1]], [rTopL[0], subBaseY, rTopL[1]],
      [rBotL[0], subBaseY, rBotL[1]], [rBotL[0], rampEndY, rBotL[1]],
      [-dirX[0], 0, -dirX[1]], plinthCol, [6, 0]
    );
    quad(verts,
      [rBotR[0], rampEndY, rBotR[1]], [rBotR[0], subBaseY, rBotR[1]],
      [rTopR[0], subBaseY, rTopR[1]], [rTopR[0], upperY, rTopR[1]],
      [dirX[0], 0, dirX[1]], plinthCol, [6, 0]
    );
    quad(verts,
      [rBotL[0], rampEndY, rBotL[1]], [rBotL[0], subBaseY, rBotL[1]],
      [rBotR[0], subBaseY, rBotR[1]], [rBotR[0], rampEndY, rBotR[1]],
      [dirZ[0], 0, dirZ[1]], plinthCol, [6, 0]
    );
    addWalkRamp(...toW(82.65, 46), upperY + 0.04, ...rBotCtr, rampEndY + 0.04, 2.4, true);
    // 观景小道旁每隔 22m 装矮脚暖色步道灯
    for (const lz of [-44, -22, 0, 22, 44]) {
      const [bx, bz] = toW(84.5, lz);
      addBox(verts, bx, upperY, bz, 0.18, 0.85, 0.18, yaw, [0.22, 0.25, 0.28], [0, 0]);
      addBox(verts, bx, upperY + 0.82, bz, 0.20, 0.18, 0.20, yaw, [1.0, 0.90, 0.60], [5, 1.25]);
    }

    // 5d. 高台观景小道后方的露天羽毛球场集群（lx=85.2..96.4，6片标准绿塑胶球场+球网+东侧高围网+深埋实心台基）
    const bmA = toW(85.0, -46), bmB = toW(96.6, -46), bmC = toW(96.6, 46), bmD = toW(85.0, 46);
    const bmCtr = toW(90.8, 0);
    // 锁定高台观景小道与羽毛球场底部地形天花板，防止后建的图书馆后路/地形三角形反抬穿出球场，并禁止草簇侵入
    if (terrain.carveBuildingPad) {
      terrain.carveBuildingPad([bmA, bmB, bmC, bmD], upperY - 0.12, { innerR: 11.5, outerR: 22.0 });
      terrain.carveBuildingPad([pA, pB, pC, pD], upperY - 0.12, { innerR: 10.5, outerR: 20.0 });
    }
    addNoFoliageBox(bCtr[0], bCtr[1], 32.0, 106.0, yaw);
    addNoFoliageBox(pCtr[0], pCtr[1], 8.5, 108.0, yaw);
    addNoFoliageBox(bmCtr[0], bmCtr[1], 16.5, 97.0, yaw);
    for (let s = 0; s < 4; s++) {
      const szL = -46 + (s + 0.5) * (92 / 4);
      const [fx, fz] = toW(90.8, szL);
      addBox(verts, fx, subBaseY, fz, 11.8, (upperY - 0.02) - subBaseY, 92 / 4 + 0.12, yaw, plinthCol, [6, 0]);
    }
    addWalkDeck(bmCtr[0], bmCtr[1], 12.0, 93.0, yaw, upperY + 0.04);
    quad(verts, [bmA[0], upperY, bmA[1]], [bmD[0], upperY, bmD[1]], [bmC[0], upperY, bmC[1]], [bmB[0], upperY, bmB[1]], [0, 1, 0], [0.74, 0.68, 0.58], [0, 0]);
    for (let k = 0; k < 6; k++) {
      const czL = (k - 2.5) * 14.8;
      const c0 = toW(86.2, czL - 3.2), c1 = toW(95.4, czL - 3.2), c2 = toW(95.4, czL + 3.2), c3 = toW(86.2, czL + 3.2);
      const cy = upperY + 0.03;
      quad(verts, [c0[0], cy, c0[1]], [c3[0], cy, c3[1]], [c2[0], cy, c2[1]], [c1[0], cy, c1[1]], [0, 1, 0], [0.16, 0.54, 0.44], [0, 0]);
      // 白色羽毛球边线 + 球网立柱与白沿网面
      const [mX, mZ] = toW(90.8, czL);
      addBox(verts, mX, cy + 0.02, mZ, 9.2, 0.02, 0.10, yaw, white, [0, 0]);
      addBox(verts, mX, cy + 0.02, mZ, 0.10, 0.02, 6.4, yaw, white, [0, 0]);
      for (const sz of [-3.3, 3.3]) {
        const [px, pz] = toW(90.8, czL + sz);
        addBox(verts, px, cy, pz, 0.08, 1.55, 0.08, yaw, [0.22, 0.25, 0.28], [0, 0]);
      }
      addBox(verts, mX, cy + 1.48, mZ, 0.04, 0.08, 6.6, yaw, white, [0, 0]);
      addBox(verts, mX, cy + 0.86, mZ, 0.02, 0.62, 6.5, yaw, [0.28, 0.34, 0.36], [0, 0]);
    }
    // 羽毛球场最东侧防球围网（贴山坡一侧，分段横杆避免长条投影）
    for (let k = -3; k <= 3; k++) {
      const [fxR, fzR] = toW(96.6, k * 15);
      addBox(verts, fxR, upperY, fzR, 0.14, 4.0, 0.14, yaw, fenceCol, [0, 0]);
      if (k < 3) {
        const [fmX, fmZ] = toW(96.6, (k + 0.5) * 15);
        addBox(verts, fmX, upperY + 3.85, fmZ, 0.10, 0.10, 15.1, yaw, fenceCol, [0, 0]);
        addBox(verts, fmX, upperY + 2.0, fmZ, 0.08, 0.08, 15.1, yaw, fenceCol, [0, 0]);
      }
    }

    // 6. 东侧跑道与篮球场之间 6 张露天蓝面乒乓球台（对照实拍视频 #09 03:06）
    for (let p = -2.5; p <= 2.5; p += 1.0) {
      const [tx, tz] = toW(43.6, p * 11.0);
      addBox(verts, tx, courtY, tz, 1.35, 0.72, 2.35, yaw, [0.22, 0.25, 0.28], [0, 0]);
      addBox(verts, tx, courtY + 0.72, tz, 1.52, 0.06, 2.74, yaw, [0.14, 0.42, 0.78], [0, 0]);
      addBox(verts, tx, courtY + 0.78, tz, 1.54, 0.14, 0.03, yaw, white, [0, 0]);
    }
  })();

  /* ---------------- 3D 石板广场 + 石砌花坛 + 灌木绿篱 + 草坪灯 + 长椅 + 吉海景石 + 宣传栏 ---------------- */
  function inAnyBuilding(x, z, pad, skipOpen) {
    const p = pad || 0;
    for (const b of colliders) {
      if (skipOpen && b.noBlock) continue;
      if (x < b.minx - p || x > b.maxx + p || z < b.minz - p || z > b.maxz + p) continue;
      if (inPoly(x, z, b.ring)) return b.name;
      if (p > 0 && distToPoly(x, z, b.ring) < p) return b.name;
    }
    return null;
  }

  function findClearSpot(cx, cz, dirX, dirZ, stepDist) {
    const l = Math.hypot(dirX, dirZ) || 1;
    const ux = dirX / l, uz = dirZ / l;
    let x = cx, z = cz;
    for (let d = 0; d < 120; d += 2.5) {
      const tx = cx + ux * (d + (stepDist || 0));
      const tz = cz + uz * (d + (stepDist || 0));
      if (!inAnyBuilding(tx, tz, 4.5)) { x = tx; z = tz; break; }
    }
    return [x, z];
  }

  // 贴合地形的 3D 抛光石板广场（配合地形 polygonOffset + 0.34m 抬升杜绝山坡穿模）
  function buildPavedPlaza(cx, cz, w, d, col) {
    const nx = Math.max(6, Math.round(w / 5));
    const nz = Math.max(6, Math.round(d / 5));
    const x0 = cx - w * 0.5, z0 = cz - d * 0.5;
    const c = col || [0.68, 0.67, 0.64];
    for (let j = 0; j < nz; j++) {
      const za = z0 + (j / nz) * d, zb = z0 + ((j + 1) / nz) * d;
      for (let i = 0; i < nx; i++) {
        const xa = x0 + (i / nx) * w, xb = x0 + ((i + 1) / nx) * w;
        const mx = (xa + xb) * 0.5, mz = (za + zb) * 0.5;
        if (inAnyBuilding(mx, mz, 1.2)) continue;
        const off = 0.34;
        quad(verts,
          [xa, H(xa, za) + off, za], [xb, H(xb, za) + off, za],
          [xb, H(xb, zb) + off, zb], [xa, H(xa, zb) + off, zb],
          terrain.normalAt(mx, mz), c, [8, 0]
        );
      }
    }
  }

  // 石砌实体花坛（带泥土床 + 蓬松灌木丛）
  function addPlanter(cx, cz, w, d, yaw) {
    if (inAnyBuilding(cx, cz, 2.0)) return;
    const gy = H(cx, cz);
    const stone = [0.64, 0.61, 0.56];
    const soil = [0.24, 0.18, 0.13];
    addBox(verts, cx, gy - 0.5, cz, w, 1.05, d, yaw, stone, [6, 0]);
    addBox(verts, cx, gy + 0.48, cz, w - 0.4, 0.14, d - 0.4, yaw, soil, [0, 0]);
    const ca = Math.cos(yaw), sa = Math.sin(yaw);
    const nS = Math.max(2, Math.floor(w / 1.9));
    for (let k = 0; k < nS; k++) {
      const lx = -w * 0.36 + (nS > 1 ? (k / (nS - 1)) * w * 0.72 : 0);
      const sx = cx + lx * ca, sz = cz + lx * sa;
      addShrubCluster(sx, gy + 0.56, sz, 0.92 + (k % 2) * 0.22, [0.14, 0.34, 0.13], [0.24, 0.48, 0.18]);
    }
  }

  // 矮脚草坪灯（参考 yuwwww 00:16 庭院发光地灯）
  function addBollard(x, z) {
    if (inAnyBuilding(x, z, 1.5)) return;
    const gy = H(x, z);
    addBox(verts, x, gy - 0.2, z, 0.18, 0.85, 0.18, 0, [0.18, 0.20, 0.24], [0, 0]);
    addBox(verts, x, gy + 0.62, z, 0.20, 0.18, 0.20, 0, [1.0, 0.88, 0.56], [5, 1.3]);
    addTerrainDiscDecal(lightVerts, x, z, 0.19, 3.6, [1.0, 0.80, 0.44, 0.38], [1.0, 0.66, 0.28, 0.0], 10);
  }

  // 校园木条长椅
  function addBench(x, z, yaw) {
    if (inAnyBuilding(x, z, 1.5)) return;
    const gy = H(x, z);
    const wood = [0.56, 0.36, 0.20], iron = [0.20, 0.22, 0.25];
    addBox(verts, x, gy + 0.42, z, 2.0, 0.08, 0.55, yaw, wood, [0, 0]);
    addBox(verts, x - Math.sin(yaw) * 0.24, gy + 0.68, z + Math.cos(yaw) * 0.24, 2.0, 0.36, 0.07, yaw, wood, [0, 0]);
    addBox(verts, x - Math.cos(yaw) * 0.78, gy, z - Math.sin(yaw) * 0.78, 0.12, 0.44, 0.48, yaw, iron, [0, 0]);
    addBox(verts, x + Math.cos(yaw) * 0.78, gy, z + Math.sin(yaw) * 0.78, 0.12, 0.44, 0.48, yaw, iron, [0, 0]);
  }

  // 校园遮雨宣传栏（带真实海报牌面）
  function addNoticeBoard(x, z, yaw) {
    if (inAnyBuilding(x, z, 2.0)) return;
    const gy = H(x, z);
    const frame = [0.22, 0.26, 0.32];
    const ca = Math.cos(yaw), sa = Math.sin(yaw);
    addBox(verts, x - ca * 1.9, gy - 0.3, z - sa * 1.9, 0.16, 2.8, 0.16, yaw, frame, [0, 0]);
    addBox(verts, x + ca * 1.9, gy - 0.3, z + sa * 1.9, 0.16, 2.8, 0.16, yaw, frame, [0, 0]);
    addBox(verts, x, gy + 1.0, z, 3.7, 1.75, 0.22, yaw, frame, [0, 0]);
    addBox(verts, x, gy + 2.75, z, 4.3, 0.16, 0.85, yaw, [0.30, 0.34, 0.40], [0, 0]);
    if (signage) {
      const fnx = -sa, fnz = ca;
      signage.addSignQuad(x + fnx * 0.14, gy + 1.88, z + fnz * 0.14, 3.45, 1.56, fnx, fnz, 'board_poster', 0.25);
      signage.addSignQuad(x - fnx * 0.14, gy + 1.88, z - fnz * 0.14, 3.45, 1.56, -fnx, -fnz, 'board_poster', 0.25);
    }
  }

  /* ---------------- 真实礼仪中轴系统（严格对齐卫星图与官方分布图）：
     友谊路 -> 一号校门(d=260) -> 迎宾椰林大道与圆球灯草坪(d=166..256) ->
     吉贤(2教)/吉智(3教)之间下层双阶(d=148..166) -> 中层平台(d=112..148) ->
     中轴双道发光大台阶+梯田花带(d=48..112) -> 吉星(图书馆)U形正门(d=0) ---------------- */
  const lib = findB('吉星') || colliders[0];
  const AX_OX = 151.85, AX_OZ = -179.20;   // 吉星图书馆正门中心（d=0）
  const AX_NWX = -0.494, AX_NWZ = -0.869;  // 指向一号校门（西北）
  const AX_RX = 0.869, AX_RZ = -0.494;     // 面向校门时的右侧（东北，吉智方向）；面向图书馆时右侧为 -AX_R（吉贤方向）
  const AX_YAW = Math.atan2(AX_RZ, AX_RX); // 横跨中轴的朝向角
  const axPt = (d, lat) => [AX_OX + AX_NWX * d + AX_RX * (lat || 0), AX_OZ + AX_NWZ * d + AX_RZ * (lat || 0)];

  // 1. 图书馆正门（U形中庭西北侧）：配合 1:1 定制玻璃大门厅 + 中厅额枋「圖 書 館」金匾 + 门厅 LED 屏
  (function buildLibraryFrontEntrance() {
    const by = lib.baseY;
    // 图书馆唯一正大门（居中于突出的一层蓝玻门厅正中，爬完门前大台阶直达！）
    const [fdX, fdZ] = axPt(5.56, 0);
    addBuildingDoor(fdX, by, fdZ, AX_NWX, AX_NWZ, AX_YAW, { w: 5.8, h: 3.45, canopyD: 0.35, noSteps: true });
    for (const lat of [-4.5, 0, 4.5]) {
      const [lx, lz] = axPt(5.65, lat);
      addBox(verts, lx, by + 5.15, lz, 0.75, 0.10, 0.75, AX_YAW, [1.0, 0.90, 0.66], [5, 1.25]);
    }
    if (signage) {
      // 中厅上部新古典额枋正中「圖 書 館」金字匾额（紧贴石材额枋墙面！）
      const [tx, tz] = axPt(0.44, 0);
      signage.addSignQuad(tx, by + 10.05, tz, 13.8, 2.25, AX_NWX, AX_NWZ, 'lib_top', 0.25);
      // 一层玻璃门厅檐口正面红色 LED 屏
      const [lx, lz] = axPt(5.96, 0);
      signage.addSignQuad(lx, by + 5.55, lz, 11.4, 0.95, AX_NWX, AX_NWZ, 'lib_led', 1.1);
    }
    // （图书馆东南后门门廊已移至 buildLibraryBackAvenue，与图书馆后路标高完全齐平并配整条118m石板广场，彻底消除低洼沟槽！）
  })();

  // 2. 沿中轴斜向铺装广场辅助函数（严格按中轴朝向铺设，支持细格贴墙零缝隙）
  function buildAxisPlaza(dStart, dEnd, wHalf, col, yOverrideFn, cellStep) {
    const step = cellStep || 5.5;
    const stepsD = Math.max(4, Math.round((dEnd - dStart) / step));
    const stepsW = Math.max(4, Math.round((wHalf * 2) / step));
    const c = col || [0.76, 0.71, 0.63];
    for (let j = 0; j < stepsD; j++) {
      const d0 = dStart + (j / stepsD) * (dEnd - dStart);
      const d1 = dStart + ((j + 1) / stepsD) * (dEnd - dStart);
      for (let i = 0; i < stepsW; i++) {
        const l0 = -wHalf + (i / stepsW) * (wHalf * 2);
        const l1 = -wHalf + ((i + 1) / stepsW) * (wHalf * 2);
        const [mx, mz] = axPt((d0 + d1) * 0.5, (l0 + l1) * 0.5);
        if (inAnyBuilding(mx, mz, 0.15)) continue;
        const p00 = axPt(d0, l0), p10 = axPt(d0, l1), p11 = axPt(d1, l1), p01 = axPt(d1, l0);
        const yAt = (pt, dVal) => yOverrideFn ? yOverrideFn(pt[0], pt[1], dVal) : (H(pt[0], pt[1]) + 0.36);
        quad(verts,
          [p00[0], yAt(p00, d0), p00[1]], [p10[0], yAt(p10, d0), p10[1]],
          [p11[0], yAt(p11, d1), p11[1]], [p01[0], yAt(p01, d1), p01[1]],
          terrain.normalAt(mx, mz), c, [8, 0]
        );
      }
    }
  }

  // 3. 图书馆上层 U 形广场 + 图书馆门前横向马路(d=54) + 中层平整水泥石板广场（严丝合缝直贴吉贤/吉智墙根与凹进中庭，零沟缝！）
  function maxAxisH(d0, d1, wHalf) {
    let m = -1e9;
    for (let d = d0; d <= d1; d += 4) {
      for (let l = -wHalf; l <= wHalf; l += 5) {
        const [px, pz] = axPt(d, l);
        const hy = H(px, pz);
        if (hy > m) m = hy;
      }
    }
    return m;
  }
  const libCourtY = lib.baseY + 0.16;
  const libRoadY = H(...axPt(54, 0)) + 0.44;
  // 中层平台完整覆盖 d=109..150 且宽达 ±35m（细格 2.6m 精准包紧吉贤 lat=-26.7 与吉智凹庭 lat=+33.0，彻底消除两侧沟缝！）
  const midPlazaY = Math.max(H(...axPt(128, 0)) + 0.55, maxAxisH(111, 149, 27) + 0.52);
  const lowAveY = H(...axPt(170, 0)) + 0.44;
  buildAxisPlaza(0, 26, 17.5, [0.76, 0.72, 0.65], () => libCourtY, 3.0);
  // 图书馆 U 形正门广场四个角落：各摆放 1 套不锈钢架深褐色休闲桌椅 + 深褐色大遮阳伞（带夜间伞下暖灯！）
  (function buildLibraryCourtyardTables() {
    const wood = [0.28, 0.17, 0.11];     // 深褐色桌面与椅面
    const steel = [0.78, 0.81, 0.84];    // 拉丝不锈钢桌腿/椅架/底座
    const poleCol = [0.84, 0.87, 0.90];  // 亮银不锈钢伞杆
    const umbMain = [0.30, 0.18, 0.12], umbAlt = [0.23, 0.14, 0.09]; // 深褐色八角遮阳伞面
    const corners = [
      [8.0, -12.6], [8.0, 12.6],
      [21.0, -12.6], [21.0, 12.6]
    ];
    const y0 = libCourtY + 0.02;
    for (const [dPos, latPos] of corners) {
      const [tx, tz] = axPt(dPos, latPos);
      // 底座加重铁盘 + 桌柱 + 暖木桌面
      addBox(verts, tx, y0, tz, 0.56, 0.06, 0.56, AX_YAW, steel, [0, 0]);
      addBox(verts, tx, y0 + 0.06, tz, 0.14, 0.68, 0.14, AX_YAW, steel, [0, 0]);
      addBox(verts, tx, y0 + 0.74, tz, 1.38, 0.07, 1.38, AX_YAW, wood, [0, 0]);
      // 四周 4 把户外休闲椅（坐垫 + 椅背 + 椅腿）
      const chairOffsets = [
        [-0.95, 0, AX_YAW + Math.PI * 0.5],
        [0.95, 0, AX_YAW - Math.PI * 0.5],
        [0, -0.95, AX_YAW],
        [0, 0.95, AX_YAW + Math.PI]
      ];
      for (const [od, ol, cYaw] of chairOffsets) {
        const [cx, cz] = axPt(dPos + od, latPos + ol);
        addBox(verts, cx, y0, cz, 0.44, 0.42, 0.44, cYaw, steel, [0, 0]);
        addBox(verts, cx, y0 + 0.42, cz, 0.48, 0.06, 0.46, cYaw, wood, [0, 0]);
        const bx = cx - Math.sin(cYaw) * 0.20, bz = cz + Math.cos(cYaw) * 0.20;
        addBox(verts, bx, y0 + 0.48, bz, 0.48, 0.42, 0.06, cYaw, wood, [0, 0]);
      }
      // 2.6m 遮阳伞立杆 + 伞下暖白小灯 + 八角锥形大遮阳伞面（8 片立体伞瓣 + 顶帽！）
      addBox(verts, tx, y0 + 0.78, tz, 0.08, 1.82, 0.08, AX_YAW, poleCol, [0, 0]);
      addBox(verts, tx, y0 + 2.34, tz, 0.18, 0.08, 0.18, 0, [1.0, 0.94, 0.76], [5, 1.05]);
      const rUmb = 1.48, yRim = y0 + 2.38, yApex = y0 + 2.86;
      const apex = [tx, yApex, tz];
      const N_U = 8;
      for (let i = 0; i < N_U; i++) {
        const a0 = AX_YAW + (i / N_U) * Math.PI * 2;
        const a1 = AX_YAW + ((i + 1) / N_U) * Math.PI * 2;
        const p0 = [tx + Math.cos(a0) * rUmb, yRim, tz + Math.sin(a0) * rUmb];
        const p1 = [tx + Math.cos(a1) * rUmb, yRim, tz + Math.sin(a1) * rUmb];
        const nx = Math.cos((a0 + a1) * 0.5) * 0.32, nz = Math.sin((a0 + a1) * 0.5) * 0.32;
        const colU = (i % 2 === 0) ? umbMain : umbAlt;
        // 双面伞面（俯视与仰视都饱满清晰）
        tri(verts, p0, p1, apex, [nx, 0.94, nz], colU, colU, colU, [0, 0], [0, 0], [0, 0], [0, 0]);
        tri(verts, p1, p0, apex, [-nx, -0.94, -nz], colU, colU, colU, [0, 0], [0, 0], [0, 0], [0, 0]);
      }
      addBox(verts, tx, yApex - 0.02, tz, 0.14, 0.12, 0.14, 0, steel, [0, 0]);
      addTerrainDiscDecal(lightVerts, tx, tz, 0.24, 4.2, [1.0, 0.88, 0.56, 0.34], [1.0, 0.76, 0.40, 0.0], 8);
    }
  })();
  // 中层平台前段延伸至 d=100（宽 ±26.5m 严丝合缝夹在二三教间），主体 d=109..150 宽 ±35m 贴紧凹庭！
  buildAxisPlaza(100.0, 110.2, 26.2, [0.76, 0.72, 0.65], () => midPlazaY, 2.6);
  buildAxisPlaza(109, 150, 35.0, [0.76, 0.72, 0.65], () => midPlazaY, 2.6);
  // 仅在前后临空边缘加宽幅实体石砌挡墙（覆盖至两栋教学楼墙根 lat=±27.5，左右贴楼不留缝！）
  for (const [dE, lenE] of [[100.0, 0.5], [150, 0.5]]) {
    const [ex, ez] = axPt(dE, 0);
    addBox(verts, ex, midPlazaY - 4.2, ez, 52.8, 4.22, lenE, AX_YAW, [0.64, 0.61, 0.56], [6, 0]);
  }
  // 在中层石板广场标高(midPlazaY)处，为面向广场的吉贤(2号教学楼)与吉智(3号教学楼凹进中庭)各建一座大气教学楼正门大门！
  (function buildMidPlazaAcademicGates() {
    const stone = [0.89, 0.85, 0.76];
    const stoneLt = [0.93, 0.89, 0.81];
    const gold = [0.98, 0.85, 0.50];
    function addGrandAcademicDoor(dPos, latPos, nx, nz) {
      const [gx, gz] = axPt(dPos, latPos);
      // 沿墙切线角度（法线朝向广场，门宽度沿中轴 d 方向）
      const doorYaw = Math.atan2(AX_NWZ, AX_NWX);
      const pw = 10.6, pd = 3.4, ph = 4.25;
      const pcx = gx + nx * (pd * 0.5), pcz = gz + nz * (pd * 0.5);
      // 宏伟挑檐柱廊门厅顶盖 + 顶沿暖金饰条
      addBox(verts, pcx, midPlazaY + ph, pcz, pw, 0.62, pd, doorYaw, stoneLt, [0, 0]);
      addBox(verts, pcx + nx * (pd * 0.5 + 0.04), midPlazaY + ph + 0.48, pcz + nz * (pd * 0.5 + 0.04), pw + 0.16, 0.14, 0.12, doorYaw, gold, [7, 1.15]);
      // 4 根方柱直落中层石板广场
      for (const tC of [-0.44, -0.18, 0.18, 0.44]) {
        const sx = pcx + AX_NWX * (pw * tC) + nx * (pd * 0.36);
        const sz = pcz + AX_NWZ * (pw * tC) + nz * (pd * 0.36);
        addBox(verts, sx, midPlazaY - 0.1, sz, 0.52, ph + 0.18, 0.52, doorYaw, stone, [0, 0]);
      }
      // 宽敞 2 级石板踏步 + 门廊 3 盏暖色顶灯
      addBox(verts, pcx, midPlazaY - 0.04, pcz, pw + 0.8, 0.16, pd + 0.8, doorYaw, [0.78, 0.75, 0.70], [0, 0]);
      for (const tL of [-0.28, 0, 0.28]) {
        const lx = pcx + AX_NWX * (pw * tL), lz = pcz + AX_NWZ * (pw * tL);
        addBox(verts, lx, midPlazaY + ph - 0.08, lz, 0.65, 0.09, 0.65, doorYaw, [1.0, 0.92, 0.70], [5, 1.3]);
      }
      addTerrainDiscDecal(lightVerts, pcx + nx * 1.5, pcz + nz * 1.5, 0.24, 10.5, [1.0, 0.84, 0.52, 0.40], [1.0, 0.68, 0.30, 0.0], 12);
      // 紧贴教学楼墙面的宽大双开深色玻璃大门 + 不锈钢竖拉手 + 暖光门厅
      addBuildingDoor(gx, midPlazaY + 0.08, gz, nx, nz, doorYaw, { w: 5.2, h: 3.35, canopyD: 0.5, trimCol: [0.76, 0.64, 0.44] });
    }
    // 吉贤(2号教学楼)面向中层广场的正大门（lat=-26.4，法线朝 +AX_R）
    addGrandAcademicDoor(129.5, -26.4, AX_RX, AX_RZ);
    // 吉智(3号教学楼)面向中层广场凹进中庭的正大门（lat=+32.7，法线朝 -AX_R，精准对应图 3！）
    addGrandAcademicDoor(127.5, 32.7, -AX_RX, -AX_RZ);
    // 吉智前翼靠下层广场侧加一扇副小门（lat=+26.4）
    const [j2x, j2z] = axPt(142.0, 26.4);
    addBuildingDoor(j2x, midPlazaY + 0.04, j2z, -AX_RX, -AX_RZ, Math.atan2(AX_NWZ, AX_NWX), { w: 2.8, h: 2.85, canopyD: 1.45 });
  })();

  // 注册中轴上层广场、图书馆门前「上段缓阶 + 中段小平层 + 下段缓阶」(d=25..49)、门前横向马路平台与中轴大台阶为真实可行走表面
  const libMidWalkY = libRoadY + (libCourtY - libRoadY) * 0.46;
  addWalkDeck(...axPt(14, 0), 36, 26, AX_YAW, libCourtY);
  addWalkRamp(...axPt(25.2, 0), libCourtY + 0.05, ...axPt(36.2, 0), libMidWalkY + 0.05, 16.5);
  addWalkDeck(...axPt(39.0, 0), 35, 6.2, AX_YAW, libMidWalkY + 0.04);
  addWalkRamp(...axPt(41.8, 0), libMidWalkY + 0.05, ...axPt(49.2, 0), libRoadY + 0.05, 22.0);
  // （d=54 为带真实坡度的横向沥青马路，直接沿路面 addWalkRamp 行走，不再铺设水平定高 WalkDeck 以免下坡段人物浮空！）
  addWalkRamp(...axPt(60.0, 0), libRoadY + 0.05, ...axPt(100.5, 0), midPlazaY + 0.05, 17.0);
  addWalkDeck(...axPt(125.0, 0), 68, 51, AX_YAW, midPlazaY);

  // 4. 图书馆门前大台阶(d=28..48) + 门前横向沥青马路斑马线(d=54，实拍图!) + 中轴双道陡峭发光大台阶(d=60.5..100.5)
  (function buildCeremonialStairs() {
    // 先沿两条中轴大台阶走廊与延伸中层广场用 carveRoad 削平下方山脊并锁定 roadCeiling，数学杜绝任何地形三角穿出吃掉台阶或广场！
    if (terrain.carveRoad) {
      const libPts = [], libYs = [];
      for (let k = 0; k <= 10; k++) {
        const t = k / 10;
        libPts.push(axPt(28 + t * 20, 0));
        libYs.push(libCourtY + (libRoadY - libCourtY) * t - 0.45);
      }
      terrain.carveRoad(libPts, libYs, 17.5);
      const upPts = [], upYs = [];
      for (let k = 0; k <= 16; k++) {
        const t = k / 16;
        upPts.push(axPt(60.0 + t * 40.5, 0));
        upYs.push(libRoadY + (midPlazaY - libRoadY) * t - 0.45);
      }
      terrain.carveRoad(upPts, upYs, 18.0);
      const mpPts = [], mpYs = [];
      for (let k = 0; k <= 6; k++) {
        const t = k / 6;
        mpPts.push(axPt(100.0 + t * 14.0, 0));
        mpYs.push(midPlazaY - 0.45);
      }
      terrain.carveRoad(mpPts, mpYs, 18.5);
    }
    const stairW = 10.6;
    const stairCol = [0.68, 0.63, 0.56];
    const wallCol = [0.80, 0.76, 0.69];
    const grassCol = [0.22, 0.46, 0.18];

    // 4a. 图书馆 U 形正门实拍同款暖黄砂岩双道大台阶 + 黑色铁艺扶手栏杆 + 中央三级梯田绿篱与造型迎客松 + 两侧绿坡瘦高观赏树
    const libStairCol = [0.79, 0.71, 0.56];
    const ironCol = [0.13, 0.15, 0.18];
    const libMidY = libRoadY + (libCourtY - libRoadY) * 0.46;
    const addIronRailPost = (dPos, latPos, yBase, segD) => {
      const [rx, rz] = axPt(dPos, latPos);
      addBox(verts, rx, yBase, rz, 0.10, 0.98, 0.10, AX_YAW, ironCol, [0, 0]);
      addBox(verts, rx, yBase + 0.94, rz, 0.12, 0.08, segD + 0.18, AX_YAW, ironCol, [0, 0]);
      addBox(verts, rx, yBase + 0.48, rz, 0.06, 0.05, segD + 0.14, AX_YAW, ironCol, [0, 0]);
    };
    // 下段宽大暖砂岩迎宾石阶（d=41.8..49.2，7 级平缓上行 + 两侧黑铁艺栏杆！）
    const N_LIB_LO = 7;
    for (let i = 0; i < N_LIB_LO; i++) {
      const t = i / (N_LIB_LO - 1);
      const d = 41.8 + t * 7.4;
      const y = libMidY + (libRoadY - libMidY) * t;
      const treadD = 7.4 / N_LIB_LO + 0.22;
      for (const side of [-1, 1]) {
        const [sx, sz] = axPt(d, side * 12.2);
        addBox(verts, sx, libRoadY - 1.6, sz, 14.4, (y - (libRoadY - 1.6)), treadD, AX_YAW, libStairCol, [0, 0]);
        addIronRailPost(d, side * 5.05, y, treadD);
        addIronRailPost(d, side * 19.2, y, treadD);
      }
    }
    // 中段平坦暖砂岩石板小平层（d=36.2..41.8，宽敞 5.6m 水平休息过渡平台！）
    for (const side of [-1, 1]) {
      const [mx, mz] = axPt(39.0, side * 11.2);
      addBox(verts, mx, libRoadY - 1.6, mz, 13.0, (libMidY - (libRoadY - 1.6)), 5.8, AX_YAW, [0.81, 0.74, 0.60], [8, 0]);
      addIronRailPost(39.0, side * 5.05, libMidY, 5.8);
      addIronRailPost(39.0, side * 17.5, libMidY, 5.8);
    }
    // 上段暖砂岩双道石阶（d=25.2..36.2，10 级轻松登顶图书馆正门广场 libCourtY + 黑铁艺栏杆！）
    const N_LIB_HI = 10;
    for (let i = 0; i < N_LIB_HI; i++) {
      const t = i / (N_LIB_HI - 1);
      const d = 25.2 + t * 11.0;
      const y = libCourtY + (libMidY - libCourtY) * t;
      const treadD = 11.0 / N_LIB_HI + 0.24;
      for (const side of [-1, 1]) {
        const [sx, sz] = axPt(d, side * 10.4);
        addBox(verts, sx, libRoadY - 1.6, sz, stairW, (y - (libRoadY - 1.6)), treadD, AX_YAW, libStairCol, [0, 0]);
        // 实拍同款低矮米石基座 + 黑色铁艺护栏！
        const [wxOut, wzOut] = axPt(d, side * 15.95);
        addBox(verts, wxOut, libRoadY - 1.4, wzOut, 0.44, (y + 0.26) - (libRoadY - 1.4), treadD + 0.10, AX_YAW, wallCol, [0, 0]);
        addIronRailPost(d, side * 15.95, y + 0.26, treadD);
        const [wxIn, wzIn] = axPt(d, side * 4.95);
        addBox(verts, wxIn, libRoadY - 1.4, wzIn, 0.40, (y + 0.24) - (libRoadY - 1.4), treadD + 0.10, AX_YAW, wallCol, [0, 0]);
        addIronRailPost(d, side * 4.95, y + 0.24, treadD);
      }
    }
    // 中央三级层叠石砌绿植梯田花带（与两段石阶及中段小平层严丝合缝，中央种修长层叠造型迎客松！）
    const tierSpecs = [
      { d0: 41.8, d1: 48.6, topY: libMidY + 0.08 },
      { d0: 34.0, d1: 41.8, topY: libMidY + (libCourtY - libMidY) * 0.45 },
      { d0: 25.4, d1: 34.0, topY: libCourtY + 0.08 }
    ];
    for (let ti = 0; ti < tierSpecs.length; ti++) {
      const ts = tierSpecs[ti];
      const dm = (ts.d0 + ts.d1) * 0.5, dLen = ts.d1 - ts.d0;
      const [tcx, tcz] = axPt(dm, 0);
      addBox(verts, tcx, libRoadY - 1.4, tcz, 9.5, (ts.topY - (libRoadY - 1.4)), dLen + 0.15, AX_YAW, wallCol, [6, 0]);
      addBox(verts, tcx, ts.topY - 0.12, tcz, 8.9, 0.22, dLen - 0.25, AX_YAW, grassCol, [0, 0]);
      for (const latS of [-3.1, -1.1, 1.1, 3.1]) {
        const [bx, bz] = axPt(dm, latS);
        addShrubCluster(bx, ts.topY + 0.12, bz, 1.15, [0.13, 0.36, 0.12], [0.24, 0.52, 0.17]);
      }
    }
    // 上层梯田正中实拍同款「修长层叠造型迎客松」
    const [lpX, lpZ] = axPt(32.5, 0);
    const lpY = libCourtY + 0.02;
    addBox(verts, lpX, lpY, lpZ, 0.32, 4.6, 0.32, AX_YAW, [0.32, 0.22, 0.14], [0, 0]);
    for (const [hOff, rPad, thk] of [[1.1, 1.65, 0.42], [1.95, 1.42, 0.40], [2.75, 1.18, 0.38], [3.50, 0.90, 0.36], [4.18, 0.60, 0.40], [4.70, 0.36, 0.34]]) {
      addBox(verts, lpX, lpY + hOff, lpZ, rPad * 2.0, thk, rPad * 1.8, AX_YAW, [0.10, 0.28, 0.10], [11, 0.5]);
    }
    // 两侧倾斜青翠绿草坡 + 实拍同款 5 株修长挺拔细干礼仪棕榈/观赏树，优雅衬托左右高耸砂岩塔楼！
    for (const side of [-1, 1]) {
      // 阶梯式倾斜绿草护坡（从 libRoadY 平缓抬升至图书馆两翼基脚 libCourtY）
      for (let gi = 0; gi < 3; gi++) {
        const dG = 48.2 - gi * 2.6;
        const yG = libRoadY + 1.0 + gi * ((libCourtY - libRoadY - 1.2) / 2.2);
        const [gx, gz] = axPt(dG, side * 36.5);
        addBox(verts, gx, libRoadY - 2.2, gz, 36.0, (yG - (libRoadY - 2.2)), 3.1, AX_YAW, [0.18, 0.44, 0.15], [0, 0]);
      }
      addSolidBoxCollider(...axPt(45.6, side * 36.5), 36.0, 8.2, AX_YAW, '图书馆前绿坡');
      for (let ti = 0; ti < 5; ti++) {
        const latA = 20.5 + ti * 6.8;
        const dA = 43.2 + (ti % 2) * 1.4;
        const [tx, tz] = axPt(dA, side * latA);
        const ty = libRoadY + 2.55;
        // 修长细干 + 挺拔羽状树冠（精准还原实拍中台阶两侧纤细观赏乔木！）
        const trunkH = 5.4 + (ti % 3) * 0.7;
        addBox(verts, tx, ty - 0.5, tz, 0.20, trunkH + 0.5, 0.20, 0, [0.38, 0.31, 0.23], [0, 0]);
        addShrubCluster(tx, ty + trunkH, tz, 1.55, [0.13, 0.35, 0.12], [0.22, 0.49, 0.16]);
        addShrubCluster(tx, ty + trunkH + 1.05, tz, 1.15, [0.16, 0.40, 0.14], [0.25, 0.54, 0.18]);
      }
    }
    // （图书馆楼梯正下方斑马线 d=54 已移至全校马路定稿后的 buildFinalizedAxisRoadsAndStairs 中四角贴路铺设，彻底杜绝浮空！）

    // 4b. 中轴主双道陡峭发光大台阶 + 中间绿植梯田花带（d=60.5..100.5，更高更陡，底部严丝合缝落在中层石板广场 midPlazaY 上！）
    const N_UP = 32;
    const dTop = 60.5, dBot = 100.5;
    for (let i = 0; i < N_UP; i++) {
      const t = i / (N_UP - 1);
      const d = dTop + t * (dBot - dTop);
      const y = libRoadY + (midPlazaY - libRoadY) * t;
      const [cx, cz] = axPt(d, 0);
      const treadD = (dBot - dTop) / N_UP + 0.28;
      // 左右双道大台阶（各宽 10.6m）+ 金色踏面 LED 灯带
      for (const side of [-1, 1]) {
        const [sx, sz] = axPt(d, side * 10.8);
        addBox(verts, sx, y - 2.6, sz, stairW, 2.66, treadD, AX_YAW, stairCol, [0, 0]);
        // 全校唯一夜间璀璨亮灯的「二/三教中轴大台阶」满宽金色 LED 灯条（1:1 对照夜景实拍图！）
        const [lx, lz] = axPt(d + treadD * 0.47, side * 10.8);
        addBox(verts, lx, y - 0.02, lz, stairW - 0.14, 0.11, 0.12, AX_YAW, [1.0, 0.90, 0.56], [7, 1.75]);
        if (i % 7 === 2) {
          addTerrainDiscDecal(lightVerts, sx, sz, 0.30, 11.5, [1.0, 0.84, 0.46, 0.52], [1.0, 0.72, 0.30, 0.0], 12);
        }
        // 两侧石砌栏板
        const [wx1, wz1] = axPt(d, side * 5.2);
        const [wx2, wz2] = axPt(d, side * 16.4);
        addBox(verts, wx1, y - 2.4, wz1, 0.65, 3.15, treadD + 0.1, AX_YAW, wallCol, [0, 0]);
        addBox(verts, wx2, y - 2.4, wz2, 0.65, 3.15, treadD + 0.1, AX_YAW, wallCol, [0, 0]);
      }
      // 中央阶梯绿植花带（i>=1 起放置，绝不向北伸入 d=54 沥青斑马线！）
      if (i >= 1 && i % 5 === 1) {
        addBox(verts, cx, y - 2.6, cz, 9.6, 2.75, treadD * 4.5, AX_YAW, grassCol, [0, 0]);
        addBox(verts, cx, y + 0.12, cz, 9.8, 0.22, 0.35, AX_YAW, wallCol, [0, 0]);
        for (const latS of [-2.8, 0, 2.8]) {
          const [bx, bz] = axPt(d + 1.0, latS);
          addShrubCluster(bx, y + 0.18, bz, 0.95 + (i % 2) * 0.2, [0.15, 0.38, 0.13], [0.25, 0.52, 0.18]);
        }
        // 台阶两翼灯柱
        const [bL, bLz] = axPt(d, -17.4), [bR, bRz] = axPt(d, 17.4);
        addBollard(bL, bLz); addBollard(bR, bRz);
      }
    }

    // 中层平台中央方形绿草坪 + 中心独株迎客景树 + 实拍同款「开创教育无限可能」白色发光标语（航拍图 #8）
    const [mGx, mGz] = axPt(129, 0);
    addBox(verts, mGx, midPlazaY - 0.12, mGz, 15.2, 0.48, 14.2, AX_YAW, [0.78, 0.76, 0.71], [0, 0]);
    addBox(verts, mGx, midPlazaY - 0.06, mGz, 14.0, 0.48, 13.0, AX_YAW, grassCol, [0, 0]);
    addShrubCluster(mGx, midPlazaY + 0.42, mGz, 1.9, [0.14, 0.36, 0.13], [0.22, 0.48, 0.17]);
    addBox(verts, mGx, midPlazaY + 0.36, mGz, 0.42, 2.2, 0.42, 0, [0.36, 0.25, 0.16], [0, 0]);
    addShrubCluster(mGx, midPlazaY + 2.55, mGz, 2.4, [0.16, 0.42, 0.15], [0.26, 0.54, 0.20]);
    const [sGx, sGz] = axPt(114.5, 0);
    addBox(verts, sGx, midPlazaY, sGz, 10.4, 2.1, 0.45, AX_YAW, [0.12, 0.32, 0.14], [0, 0]);
    if (signage) {
      const [sqx, sqz] = axPt(114.9, 0);
      signage.addSignQuad(sqx, midPlazaY + 1.15, sqz, 9.8, 2.0, AX_NWX, AX_NWZ, 'slogan_kcyj', 0.95);
    }

    // 中轴台阶两翼 4 座深青铜先贤雕像（对照实拍视频 #13 04:34 & #20 07:08，立于中层广场与下层台阶两侧！）
    const bronze = [0.24, 0.22, 0.18];
    for (const [sd, slat] of [[118, -17.5], [118, 17.5], [148, -17.5], [148, 17.5]]) {
      const [sx, sz] = axPt(sd, slat);
      const sy = midPlazaY + 0.02;
      addBox(verts, sx, sy - 0.3, sz, 1.6, 1.45, 1.6, AX_YAW, [0.58, 0.56, 0.52], [6, 0]);
      addBox(verts, sx, sy + 1.15, sz, 0.82, 1.95, 0.72, AX_YAW, bronze, [0, 0]);
      addBox(verts, sx, sy + 3.10, sz, 0.44, 0.50, 0.44, AX_YAW, bronze, [0, 0]);
      addSolidBoxCollider(sx, sz, 1.7, 1.7, AX_YAW, '先贤铜像');
    }

    // 两侧整齐大王椰子大道（外移至广场两侧草坪 lat=±24.2，绝不再穿出石板广场！）
    for (let d = 174; d <= 248; d += 12) {
      const [plx, plz] = axPt(d, -24.2), [prx, prz] = axPt(d, 24.2);
      if (!inAnyBuilding(plx, plz, 2.2)) addPalmGeom(plx, plz, 1.02);
      if (!inAnyBuilding(prx, prz, 2.2)) addPalmGeom(prx, prz, 1.02);
      if (d % 24 === 6) {
        // 两侧路灯弯臂严格朝向中央迎宾石板广场内侧（绝不朝外照草坪！）
        addLamp(plx, plz, AX_YAW);
        addLamp(prx, prz, AX_YAW + Math.PI);
      }
    }
    // 迎宾大道旁放置宣传栏 + 长椅（原吉海景石已按真实校园移至旧校门/二号校门，新校门中央改为「吉山」黄蜡石景石+造型罗汉松！）
    const [nbx, nbz] = axPt(184, 16.8);
    addNoticeBoard(nbx, nbz, AX_YAW);
    const [bnx, bnz] = axPt(194, -16.8);
    addBench(bnx, bnz, AX_YAW);
    const [bnx2, bnz2] = axPt(184, -16.8);
    addBench(bnx2, bnz2, AX_YAW);
  })();

  // 5. 真正的一号校门牌坊（新校门·南宁数字科技学院主大门，1:1 精修对照实拍图 2/3：
  //    高出横梁的三阶叠檐石材门墩 + 4道竖向干挂石材壁柱与3条通高深色玻璃凹槽 + 粗石台基 + 回字纹金匾 + 3盏圆筒灯 + 蓝翼人行闸机 + 红白电动道闸）
  const [g1x, g1z] = axPt(260, 0);
  const g1y = H(g1x, g1z);
  (function buildMainGate1() {
    const stone = [0.87, 0.83, 0.74];
    const stoneLt = [0.92, 0.88, 0.79];
    const stoneDk = [0.76, 0.72, 0.63];
    const plinth = [0.68, 0.62, 0.52];
    const glass = [0.13, 0.19, 0.25];
    const frameDark = [0.16, 0.19, 0.23];
    const gold = [0.98, 0.85, 0.50];
    const steel = [0.68, 0.72, 0.76];
    const flapBlue = [0.10, 0.44, 0.88];
    const barRed = [0.88, 0.18, 0.16];
    const barWhite = [0.96, 0.96, 0.95];
    const warnYel = [0.95, 0.76, 0.12];

    const pierLat = 18.6;
    const pierW = 10.6;
    const pierD = 6.8;
    const clearH = 9.0;

    // 5a. 左右高挑宏伟石材主门墩（总高 14.8m，明显高于主横梁 12.6m！）
    for (const side of [-1, 1]) {
      const [px, pz] = axPt(260, side * pierLat);
      // 1) 粗砺干挂毛石底台基 + 台基压顶线脚
      addBox(verts, px, g1y - 2.6, pz, pierW + 0.55, 4.15, pierD + 0.55, AX_YAW, plinth, [6, 0]);
      addBox(verts, px, g1y + 1.55, pz, pierW + 0.72, 0.24, pierD + 0.72, AX_YAW, stoneDk, [0, 0]);
      // 2) 门墩内芯主实体（两侧留出壁柱与深色竖窗凹槽深度）
      addBox(verts, px, g1y + 1.78, pz, pierW - 0.10, 10.55, pierD - 0.55, AX_YAW, stone, [0, 0]);
      addSolidBoxCollider(px, pz, pierW + 0.2, pierD + 0.2, AX_YAW, '一号校门门墩');

      // 3) 正背面 3 条通高深色玻璃凹槽 + 横向楼层窗棂 + 4 道粗壮外凸竖向石材壁柱（实拍图 2/3 最经典特征！）
      for (const face of [-1, 1]) {
        const fD = 260 + face * (pierD * 0.5 - 0.14);
        // 3 条深色玻璃长窗带（居中分布于 4 道壁柱之间）
        for (const wOff of [-2.4, 0.0, 2.4]) {
          const [gx, gz] = axPt(fD - face * 0.08, side * pierLat + wOff);
          addBox(verts, gx, g1y + 1.82, gz, 1.05, 10.35, 0.24, AX_YAW, glass, [0, 0]);
          // 窗槽内深色横梃分隔（还原实拍图 3 右塔玻璃格栅）
          for (let mh = 3.6; mh <= 10.8; mh += 2.35) {
            addBox(verts, gx, g1y + mh, gz, 1.12, 0.14, 0.30, AX_YAW, frameDark, [0, 0]);
          }
        }
        // 4 道竖向凸出干挂石材壁柱（两侧宽角柱 + 中间两道竖柱）
        for (const [pOff, pW] of [[-4.25, 2.15], [-1.20, 1.32], [1.20, 1.32], [4.25, 2.15]]) {
          const [cx, cz] = axPt(fD + face * 0.14, side * pierLat + pOff);
          addBox(verts, cx, g1y + 1.78, cz, pW, 10.55, 0.62, AX_YAW, stoneLt, [0, 0]);
        }
        // 壁柱上下石材横梁收边
        const [tbx, tbz] = axPt(fD + face * 0.12, side * pierLat);
        addBox(verts, tbx, g1y + 12.10, tbz, pierW + 0.18, 0.45, 0.66, AX_YAW, stone, [0, 0]);
      }

      // 4) 门洞内侧壁底层保安值班室深色门窗洞口 + 室外监控球机支架（实拍图 2 门墩内壁）
      const [winX, winZ] = axPt(261.2, side * (pierLat - pierW * 0.5 - 0.06));
      addBox(verts, winX, g1y + 0.65, winZ, 0.18, 2.35, 2.6, AX_YAW, frameDark, [0, 0]);
      addBox(verts, winX, g1y + 0.80, winZ, 0.22, 2.05, 2.25, AX_YAW, glass, [0, 0]);
      // 5) 门墩顶部三阶层叠经典石材冠檐（由宽渐收，层次感极强，还原实拍图 2/3 顶部轮廓！）
      addBox(verts, px, g1y + 12.48, pz, pierW + 0.92, 0.48, pierD + 0.92, AX_YAW, stoneLt, [0, 0]);
      addBox(verts, px, g1y + 12.96, pz, pierW + 0.42, 0.72, pierD + 0.42, AX_YAW, stone, [0, 0]);
      addBox(verts, px, g1y + 13.68, pz, pierW + 0.80, 0.42, pierD + 0.80, AX_YAW, stoneLt, [0, 0]);
      addBox(verts, px, g1y + 14.10, pz, pierW - 0.35, 0.56, pierD - 0.35, AX_YAW, stoneDk, [0, 0]);
      addBox(verts, px, g1y + 14.66, pz, pierW - 0.05, 0.22, pierD - 0.05, AX_YAW, stoneLt, [0, 0]);

      // 6) 门墩夜景金色轮廓灯带（顶檐环圈 + 内侧立棱竖灯带，对照夜间 gate.jpg）
      addBox(verts, px, g1y + 14.68, pz, pierW + 0.10, 0.16, pierD + 0.10, AX_YAW, gold, [7, 1.35]);
      addBox(verts, px, g1y + 12.82, pz, pierW + 1.00, 0.14, pierD + 1.00, AX_YAW, gold, [7, 1.15]);
      for (const face of [-1, 1]) {
        const [lx, lz] = axPt(260 + face * (pierD * 0.5 + 0.18), side * (pierLat - pierW * 0.5 + 0.15));
        addBox(verts, lx, g1y + 1.75, lz, 0.18, 12.75, 0.18, AX_YAW, gold, [7, 1.30]);
      }
    }

    // 5b. 宏伟主横梁（深挑檐 + 石雕回字纹金匾 + 门洞天花 3 盏圆形嵌顶筒灯）
    const lintelW = (pierLat - pierW * 0.5) * 2 + 1.4; // 28.0m 严丝合缝咬合双塔
    const lintelD = 5.6;
    // 门洞平整顶棚底板 + 下沿阴影槽
    addBox(verts, g1x, g1y + clearH, g1z, lintelW, 0.32, lintelD, AX_YAW, stoneLt, [0, 0]);
    // 中段回字纹匾额主梁体
    addBox(verts, g1x, g1y + clearH + 0.32, g1z, lintelW, 2.20, lintelD + 0.18, AX_YAW, stone, [0, 0]);
    // 匾额上方二阶石材挑檐线脚 + 顶压顶女儿墙
    addBox(verts, g1x, g1y + clearH + 2.52, g1z, lintelW + 0.4, 0.36, lintelD + 0.72, AX_YAW, stoneLt, [0, 0]);
    addBox(verts, g1x, g1y + clearH + 2.88, g1z, lintelW + 0.2, 0.68, lintelD + 0.32, AX_YAW, stone, [0, 0]);
    addBox(verts, g1x, g1y + clearH + 3.56, g1z, lintelW + 0.6, 0.34, lintelD + 0.92, AX_YAW, stoneLt, [0, 0]);
    // 夜间横梁双道金色轮廓灯带
    addBox(verts, g1x, g1y + clearH + 3.74, g1z, lintelW + 0.72, 0.18, lintelD + 1.02, AX_YAW, gold, [7, 1.45]);
    addBox(verts, g1x, g1y + clearH + 2.74, g1z, lintelW + 0.52, 0.14, lintelD + 0.80, AX_YAW, gold, [7, 1.20]);
    addBox(verts, g1x, g1y + clearH + 0.06, g1z, lintelW - 0.6, 0.14, lintelD + 0.22, AX_YAW, gold, [7, 1.05]);

    // 门洞顶棚 3 盏圆形黑框嵌顶筒灯（精准还原实拍图 2/3 门梁底面 3 盏大圆灯！）
    for (const lat of [-6.8, 0, 6.8]) {
      const [dlx, dlz] = axPt(260, lat);
      addBox(verts, dlx, g1y + clearH - 0.06, dlz, 1.15, 0.08, 1.15, AX_YAW, frameDark, [0, 0]);
      addBox(verts, dlx, g1y + clearH - 0.10, dlz, 0.90, 0.08, 0.90, AX_YAW, [1.0, 0.96, 0.84], [5, 1.55]);
    }
    addTerrainDiscDecal(lightVerts, g1x, g1z, 0.38, 19.0, [1.0, 0.84, 0.48, 0.52], [1.0, 0.70, 0.30, 0.0], 14);

    // 双面高精石雕回字纹 + 立体烫金「南宁数字科技学院」大匾
    if (signage) {
      const [fnX, fnZ] = axPt(260 + lintelD * 0.5 + 0.16, 0);
      const [bkX, bkZ] = axPt(260 - lintelD * 0.5 - 0.16, 0);
      signage.addSignQuad(fnX, g1y + clearH + 1.42, fnZ, 26.2, 2.15, AX_NWX, AX_NWZ, 'gate_main', 0.38);
      signage.addSignQuad(bkX, g1y + clearH + 1.42, bkZ, 26.2, 2.15, -AX_NWX, -AX_NWZ, 'gate_main', 0.38);
    }

    // 5c. （一号校门左右对称蓝翼人行闸机与水平红白道闸杆统一在终稿迎宾石板广场定稿后精确落位，确保左右绝对齐平零埋地！）

    // 5d. 校门两侧经典石柱+黑铁艺校园围墙（带石材柱帽与顶灯）
    for (const side of [-1, 1]) {
      const [wx, wz] = axPt(261.2, side * 34.5);
      const wy = H(wx, wz);
      addBox(verts, wx, wy - 0.8, wz, 22.0, 1.55, 0.56, AX_YAW, plinth, [6, 0]);
      addBox(verts, wx, wy + 0.75, wz, 22.4, 0.20, 0.68, AX_YAW, stoneLt, [0, 0]);
      addBox(verts, wx, wy + 1.15, wz, 21.8, 0.08, 0.08, AX_YAW, frameDark, [0, 0]);
      addBox(verts, wx, wy + 2.35, wz, 21.8, 0.09, 0.09, AX_YAW, frameDark, [0, 0]);
      for (let k = -2; k <= 2; k++) {
        const [px, pz] = axPt(261.2, side * (26.0 + (k + 2) * 4.5));
        const py = H(px, pz);
        addBox(verts, px, py - 0.6, pz, 0.68, 3.25, 0.68, AX_YAW, stone, [0, 0]);
        addBox(verts, px, py + 2.65, pz, 0.82, 0.18, 0.82, AX_YAW, stoneLt, [0, 0]);
        addBox(verts, px, py + 2.84, pz, 0.26, 0.26, 0.26, AX_YAW, [1.0, 0.95, 0.80], [5, 0.9]);
      }
      addSolidBoxCollider(wx, wz, 22.2, 1.0, AX_YAW, '一号校门围墙');
    }
    const [gnx, gnz] = axPt(272, -16);
    addNoticeBoard(gnx, gnz, AX_YAW);
  })();

  // 默认出生点：站在迎宾大道石板广场（d=214m），正望向新建双侧迎宾楼梯、中层石板广场、发光大台阶与吉星图书馆！
  const [spawnX, spawnZ] = axPt(214, -10.8);
  const spawnYaw = Math.atan2(-AX_NWX, AX_NWZ); // 朝向东南（-AX_NW = (+0.494, +0.869)）

  const jimeiB = findB('吉美');
  // 已拆除吉美东南侧浮空地砖广场，让穿楼隧道出口沥青路与地面自然贴合！
  const gateB = findB('校门');

  /* ---------------- 9 大实景打卡地标（严格按官方分布图定位） ---------------- */
  const [libLmX, libLmZ] = axPt(34, 0);     // 图书馆 U 形正门广场
  const [gate1LmX, gate1LmZ] = axPt(286, 0); // 一号校门外正望大门与大台阶
  const landmarkSpecs = [
    { id: 'library', prefix: '吉星', title: '吉星 · 图书馆', desc: '数科院知识灯塔，中轴双道发光大台阶直达正门', customPos: [libLmX, libLmZ], customLook: [AX_OX, AX_OZ], photo: 'data/photos/library.jpg?v=3' },
    { id: 'guangmingding', prefix: '青春记忆馆', title: '光明顶 · 青春记忆馆', desc: '矗立 1/2 岭南侧 +51m 山巅的白色现代五重尖拱地标建筑，俯瞰全校日落云海圣地', customPos: [gmdFrontX, gmdFrontZ], customLook: [gmdX, gmdZ], photo: 'data/photos/guangmingding.jpg?v=3' },
    { id: 'jimei', prefix: '吉美', title: '吉美 · 综合楼', desc: '西区门户教学综合大楼，内设超算中心/VR动捕/语言科技/人机交互4大实验室', dir: [0.5, 0.85], offset: 48, photo: 'data/photos/jimei.jpg?v=3' },
    { id: 'stadium', prefix: '体育场看台', title: '数科院田径场', desc: '挖山平整而成的标准田径场与夜间高杆灯光球场', dir: [0.88, 0.48], offset: 49, photo: 'data/photos/stadium.jpg' },
    { id: 'gate', prefix: '校门建筑', title: '一号校门 · 南宁数字科技学院', desc: '位于二/三教正前方的标志性主校门牌坊，直望中轴大台阶与图书馆', customPos: [gate1LmX, gate1LmZ], customLook: [g1x, g1z], photo: 'data/photos/gate.jpg' },
    { id: 'canteen1', prefix: '1号食堂', title: '1号食堂', desc: '一岭与西区干饭圣地，红匾金字招牌烟火气十足', dir: [-0.88, 0.46], offset: 28, photo: 'data/photos/canteen1.jpg?v=2' },
    { id: 'canteen2', prefix: '2号食堂', title: '2号食堂', desc: '二岭五栋旁文和餐厅与健身中心，二岭宿舍区活力干饭据点', dir: [0.1, -1.0], offset: 36, photo: 'data/photos/canteen2.jpg?v=2' },
    { id: 'canteen3', prefix: '3号食堂', title: '3号食堂 · 三岭1栋', desc: '下方3号食堂、上方三岭1栋宿舍，三岭宿舍区专属干饭据点', dir: [-0.8, 0.55], offset: 28, photo: 'data/photos/canteen3.jpg' },
    { id: 'canteen4', prefix: '4号食堂', title: '4号食堂', desc: '四岭东区高坡四号食堂，乐达餐饮与校车补给站', dir: [-0.7, 0.7], offset: 32, photo: 'data/photos/canteen4.jpg?v=2' }
  ];

  const landmarks = landmarkSpecs.map(sp => {
    const b = findB(sp.prefix) || colliders[0];
    const [x, z] = sp.customPos ? sp.customPos : findClearSpot(b.cx, b.cz, sp.dir[0], sp.dir[1], sp.offset);
    const [bx, bz] = sp.customLook ? sp.customLook : [b.cx, b.cz];
    return {
      id: sp.id, name: sp.title, building: b.name, desc: sp.desc, photo: sp.photo,
      x, z, bx, bz, checked: false
    };
  });

  // （地标周边花坛/长椅/草坪灯推迟到全校道路定稿后再避让路面放置，彻底杜绝花坛或灯杆拦在马路正中！）
  if (gateB) addNoticeBoard(gateB.cx + 16, gateB.cz + 26, -0.5);

  /* ---------------- 真实全校道路网（严格沿卫星图铺设：沥青主干道 + 山坡水泥马路）
     与「享坐车」14 站真实校园摆渡车路线 ---------------- */
  // 已建成路段精确表面注册表（已在顶部初始化）：支持全校任意路口/交叉口自动吸附齐平、消除凸起圆盘与路牙横切！
  function exactRoadAt(x, z, extraR) {
    const pad = extraR || 0;
    let best = null, bestD = 1e9;
    for (let i = 0; i < builtRoadSegs.length; i++) {
      const s = builtRoadSegs[i];
      const lim = s.halfW + pad;
      if (x < s.minx - pad || x > s.maxx + pad || z < s.minz - pad || z > s.maxz + pad) continue;
      const dx = x - s.x0, dz = z - s.z0;
      const along = Math.max(0, Math.min(s.len, dx * s.ux + dz * s.uz));
      const px = s.x0 + s.ux * along, pz = s.z0 + s.uz * along;
      const d = Math.hypot(x - px, z - pz);
      if (d <= lim && d < bestD) {
        bestD = d;
        best = { y: s.y0 + (s.y1 - s.y0) * (along / (s.len || 1)), d, seg: s };
      }
    }
    return best;
  }

  // 通用斜接道路铺设器：type='asphalt'(深灰沥青双车道) | 'concrete'(浅暖灰水泥马路+伸缩缝)
  // 全局升级：全节点自动检测路口齐平锁定(-8mm防闪烁) + 路口外围柔顺切线过渡 + 交叉区内自动隐藏路牙与护坡侧壁！
  function buildRoadPolyline(rawPts, halfW, type, closed, addShrubs, opts) {
    if (rawPts.length < 2) return [];
    const sub = [];
    const segCount = closed ? rawPts.length : rawPts.length - 1;
    for (let i = 0; i < segCount; i++) {
      const a = rawPts[i], b = rawPts[(i + 1) % rawPts.length];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const steps = Math.max(1, Math.round(len / 5.5));
      for (let k = 0; k < steps; k++) {
        const t = k / steps;
        sub.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
    }
    if (!closed) sub.push(rawPts[rawPts.length - 1]);

    // 两遍柔和圆角平滑（保留起终点不动，消除急弯尖角折皱与扭曲斑马线）
    let sm = sub.map(p => [p[0], p[1]]);
    for (let pass = 0; pass < 2; pass++) {
      sm = sm.map((p, i) => {
        if (!closed && (i === 0 || i === sm.length - 1)) return p;
        const prev = sm[(i - 1 + sm.length) % sm.length];
        const next = sm[(i + 1) % sm.length];
        return [prev[0] * 0.20 + p[0] * 0.60 + next[0] * 0.20, prev[1] * 0.20 + p[1] * 0.60 + next[1] * 0.20];
      });
    }

    const N = sm.length;
    const rights = [];
    for (let i = 0; i < N; i++) {
      const prev = closed ? sm[(i - 1 + N) % N] : sm[Math.max(0, i - 1)];
      const next = closed ? sm[(i + 1) % N] : sm[Math.min(N - 1, i + 1)];
      const dx = next[0] - prev[0], dz = next[1] - prev[1];
      const l = Math.hypot(dx, dz) || 1;
      rights.push([-dz / l, dx / l]);
    }

    const isConcrete = type === 'concrete';
    const isRedTrail = type === 'redtrail';
    const isFootpath = type === 'footpath';
    const roadCol = isFootpath ? [0.73, 0.71, 0.65] : (isRedTrail ? [0.76, 0.34, 0.24] : (isConcrete ? [0.74, 0.73, 0.69] : [0.24, 0.25, 0.28]));
    const curbCol = isFootpath ? [0.68, 0.66, 0.60] : (isRedTrail ? [0.92, 0.91, 0.88] : (isConcrete ? [0.80, 0.78, 0.74] : [0.72, 0.72, 0.70]));
    const skirtCol = isFootpath ? [0.54, 0.53, 0.48] : [0.56, 0.54, 0.50];
    const styleParam = (isRedTrail || isFootpath) ? [0, 0] : (isConcrete ? [8, 2] : [8, 1]);
    const curbW = isFootpath ? 0.14 : (isRedTrail ? 0.24 : (isConcrete ? 0.40 : 0.48));
    const yOff = isFootpath ? 0.24 : (isRedTrail ? 0.26 : (isConcrete ? 0.30 : 0.32));

    // 纵坡平滑与全校通用路口齐平锁定：
    // 任意起点、终点或中途交叉点只要触碰已建成路面，即自动锁平至精确路高(-0.008m 零凸起零闪烁！)
    const ys = new Float32Array(N);
    const pinned = new Uint8Array(N);
    const prevRoadCount = builtRoadSegs.length;
    for (let i = 0; i < N; i++) ys[i] = H(sm[i][0], sm[i][1]);
    const pinStart = !closed && opts && opts.pinStart;
    const pinEnd = !closed && opts && opts.pinEnd;
    for (let i = 0; i < N; i++) {
      const forcePin = (pinStart && i === 0) || (pinEnd && i === N - 1);
      const hit = exactRoadAt(sm[i][0], sm[i][1], forcePin ? 4.5 : 0.45);
      if (hit) {
        ys[i] = hit.y - yOff - 0.008;
        pinned[i] = 1;
      } else if (forcePin) {
        ys[i] = roadHeightAt(sm[i][0], sm[i][1]) - yOff - 0.008;
        pinned[i] = 1;
      }
    }
    // 消除已修主路 carveRoad 在 15m 范围内留下的挖槽低谷：紧邻锁定路口 1~3 格的节点先按切线自然过渡，绝不下陷出 V 字坑！
    for (let i = 0; i < N; i++) {
      if (pinned[i]) continue;
      let nearPin = -1, nearDist = 1e9;
      for (let k = Math.max(0, i - 3); k <= Math.min(N - 1, i + 3); k++) {
        if (pinned[k] && Math.abs(k - i) < nearDist) { nearDist = Math.abs(k - i); nearPin = k; }
      }
      if (nearPin >= 0) {
        const w = 1.0 - nearDist / 4.0;
        ys[i] = ys[i] * (1.0 - w * 0.72) + ys[nearPin] * (w * 0.72);
      }
    }

    const drawN = closed ? N : N - 1;
    let totalRoadLen = 0;
    for (let i = 0; i < drawN; i++) {
      const ni = (i + 1) % N;
      totalRoadLen += Math.hypot(sm[ni][0] - sm[i][0], sm[ni][1] - sm[i][1]);
    }
    const relaxYs = (passes) => {
      for (let pass = 0; pass < passes; pass++) {
        const tmp = new Float32Array(ys);
        for (let i = 0; i < N; i++) {
          if (pinned[i] || (!closed && (i === 0 || i === N - 1))) continue;
          const p = (i - 1 + N) % N, q = (i + 1) % N;
          tmp[i] = ys[p] * 0.27 + ys[i] * 0.46 + ys[q] * 0.27;
        }
        ys.set(tmp);
      }
    };
    if (isRedTrail || isFootpath) {
      relaxYs(10);
      if (terrain.carveRoad) terrain.carveRoad(sm, ys, halfW * 0.8);
    } else if (opts && opts.ramp) {
      const yA = ys[0], yB = ys[N - 1];
      let acc = 0;
      for (let i = 1; i < N - 1; i++) {
        acc += Math.hypot(sm[i][0] - sm[i - 1][0], sm[i][1] - sm[i - 1][1]);
        if (pinned[i]) continue;
        const frac = totalRoadLen > 0 ? acc / totalRoadLen : i / (N - 1);
        const smoothFrac = frac * frac * (3 - 2 * frac);
        const linY = yA + (yB - yA) * smoothFrac;
        const endFade = Math.min(1, Math.min(frac, 1 - frac) / 0.22);
        ys[i] = linY * (1 - 0.18 * endFade) + ys[i] * (0.18 * endFade);
      }
      relaxYs(14);
      if (terrain.carveRoad) terrain.carveRoad(sm, ys, halfW);
    } else {
      const baseGrade = (opts && opts.maxGrade) ? opts.maxGrade : 0.075;
      const neededGrade = (pinStart && pinEnd && totalRoadLen > 1) ? (Math.abs(ys[N - 1] - ys[0]) / totalRoadLen) * 1.18 : 0;
      const maxGrade = Math.max(baseGrade, neededGrade);
      relaxYs(14);
      for (let gp = 0; gp < 4; gp++) {
        for (let i = 0; i < drawN; i++) {
          const ni = (i + 1) % N;
          if (pinned[ni]) continue;
          const dL = Math.hypot(sm[ni][0] - sm[i][0], sm[ni][1] - sm[i][1]) * maxGrade;
          if (ys[ni] > ys[i] + dL) ys[ni] = ys[i] + dL;
          else if (ys[ni] < ys[i] - dL) ys[ni] = ys[i] - dL;
        }
        for (let i = drawN - 1; i >= 0; i--) {
          const ni = (i + 1) % N;
          if (pinned[i]) continue;
          const dL = Math.hypot(sm[ni][0] - sm[i][0], sm[ni][1] - sm[i][1]) * maxGrade;
          if (ys[i] > ys[ni] + dL) ys[i] = ys[ni] + dL;
          else if (ys[i] < ys[ni] - dL) ys[i] = ys[ni] - dL;
        }
      }
      if (opts && opts.yAdjustFn) {
        for (let i = 0; i < N; i++) {
          if (pinned[i]) continue;
          ys[i] = opts.yAdjustFn(sm[i][0], sm[i][1], ys[i]);
        }
      }
      relaxYs(10);
      if (terrain.carveRoad) terrain.carveRoad(sm, ys, halfW);
    }

    // 检查某侧路缘是否落入先前已建道路内部（若是则自动隐去路牙与护坡，杜绝路牙横切马路！）
    function onPrevRoad(x, z, pad) {
      for (let k = 0; k < prevRoadCount; k++) {
        const s = builtRoadSegs[k];
        const lim = s.halfW + pad;
        if (x < s.minx - pad || x > s.maxx + pad || z < s.minz - pad || z > s.maxz + pad) continue;
        const dx = x - s.x0, dz = z - s.z0;
        const along = Math.max(0, Math.min(s.len, dx * s.ux + dz * s.uz));
        const px = s.x0 + s.ux * along, pz = s.z0 + s.uz * along;
        if (Math.hypot(x - px, z - pz) <= lim) return true;
      }
      return false;
    }

    let sAcc = 0;
    const curbLift = isFootpath ? 0.025 : 0.065;
    for (let i = 0; i < drawN; i++) {
      const ni = (i + 1) % N;
      const p0 = sm[i], p1 = sm[ni];
      const r0 = rights[i], r1 = rights[ni];
      const segL = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
      const mx = (p0[0] + p1[0]) * 0.5, mz = (p0[1] + p1[1]) * 0.5;
      const s0 = sAcc, s1 = sAcc + segL;
      sAcc = s1;
      if (inAnyBuilding(mx, mz, 0.25)) continue;
      const y0 = ys[i] + yOff;
      const y1 = ys[ni] + yOff;
      const nrm = [0, 1, 0];
      const l0x = p0[0] - r0[0] * halfW, l0z = p0[1] - r0[1] * halfW;
      const r0x = p0[0] + r0[0] * halfW, r0z = p0[1] + r0[1] * halfW;
      const l1x = p1[0] - r1[0] * halfW, l1z = p1[1] - r1[1] * halfW;
      const r1x = p1[0] + r1[0] * halfW, r1z = p1[1] + r1[1] * halfW;
      quad(verts,
        [l0x, y0, l0z], [r0x, y0, r0z],
        [r1x, y1, r1z], [l1x, y1, l1z],
        nrm, roadCol, styleParam,
        [s0, -0.5], [s0, 0.5], [s1, 0.5], [s1, -0.5]
      );
      const cl0x = l0x - r0[0] * curbW, cl0z = l0z - r0[1] * curbW;
      const cl1x = l1x - r1[0] * curbW, cl1z = l1z - r1[1] * curbW;
      const cr0x = r0x + r0[0] * curbW, cr0z = r0z + r0[1] * curbW;
      const cr1x = r1x + r1[0] * curbW, cr1z = r1z + r1[1] * curbW;
      // 路口交汇端点路牙自然降平至 0，交叉区内部自动隐藏路牙与侧壁护坡，实现无缝平整融合！
      const cy0 = y0 + (pinned[i] ? 0.0 : curbLift);
      const cy1 = y1 + (pinned[ni] ? 0.0 : curbLift);
      const cCol = (isConcrete && i % 2 === 1) ? [0.46, 0.45, 0.43] : curbCol;
      const drop = isFootpath ? 0.9 : (isRedTrail ? 5.0 : 2.6);
      const skipL = onPrevRoad((l0x + l1x) * 0.5, (l0z + l1z) * 0.5, 0.65);
      const skipR = onPrevRoad((r0x + r1x) * 0.5, (r0z + r1z) * 0.5, 0.65);
      if (!skipL) {
        quad(verts, [cl0x, cy0, cl0z], [l0x, cy0, l0z], [l1x, cy1, l1z], [cl1x, cy1, cl1z], nrm, cCol, [0, 0]);
        const botL0 = Math.min(cy0 - drop, H(cl0x, cl0z) - 1.2), botL1 = Math.min(cy1 - drop, H(cl1x, cl1z) - 1.2);
        quad(verts, [cl1x, botL1, cl1z], [cl0x, botL0, cl0z], [cl0x, cy0, cl0z], [cl1x, cy1, cl1z], [-r0[0], 0.1, -r0[1]], skirtCol, [6, 0]);
      }
      if (!skipR) {
        quad(verts, [r0x, cy0, r0z], [cr0x, cy0, cr0z], [cr1x, cy1, cr1z], [r1x, cy1, r1z], nrm, cCol, [0, 0]);
        const botR0 = Math.min(cy0 - drop, H(cr0x, cr0z) - 1.2), botR1 = Math.min(cy1 - drop, H(cr1x, cr1z) - 1.2);
        quad(verts, [cr0x, botR0, cr0z], [cr1x, botR1, cr1z], [cr1x, cy1, cr1z], [cr0x, cy0, cr0z], [r0[0], 0.1, r0[1]], skirtCol, [6, 0]);
      }
      builtRoadSegs.push({
        x0: p0[0], z0: p0[1], y0, x1: p1[0], z1: p1[1], y1,
        ux: (p1[0] - p0[0]) / (segL || 1), uz: (p1[1] - p0[1]) / (segL || 1),
        len: segL, halfW, type,
        minx: Math.min(p0[0], p1[0]) - halfW - 1, maxx: Math.max(p0[0], p1[0]) + halfW + 1,
        minz: Math.min(p0[1], p1[1]) - halfW - 1, maxz: Math.max(p0[1], p1[1]) + halfW + 1
      });
      addWalkRamp(p0[0], p0[1], y0, p1[0], p1[1], y1, halfW + curbW, true);
      if (addShrubs && i % 6 === 2 && !skipL && !inAnyBuilding(cl0x - r0[0] * 1.5, cl0z - r0[1] * 1.5, 2.5)) {
        addShrubCluster(cl0x - r0[0] * 1.5, y0, cl0z - r0[1] * 1.5, 0.95, [0.14, 0.34, 0.13], [0.22, 0.45, 0.17]);
      }
    }
    allRoads.push({ type, pts: sm, closed: !!closed });
    return sm;
  }

  // 仅用于独立圆形小广场（如一岭 1-7 栋前圆广场）；普通路口已全面升级为路网原生齐平融合，彻底告别凸起大圆饼！
  function addJunctionPad(cx, cz, rad, type) {
    const isConcrete = type === 'concrete';
    const col = isConcrete ? [0.76, 0.75, 0.71] : [0.24, 0.25, 0.28];
    const yCtr = roadHeightAt(cx, cz) - 0.005;
    const N = 18;
    for (let i = 0; i < N; i++) {
      const a0 = (i / N) * Math.PI * 2, a1 = ((i + 1) / N) * Math.PI * 2;
      const x0 = cx + Math.cos(a0) * rad, z0 = cz + Math.sin(a0) * rad;
      const x1 = cx + Math.cos(a1) * rad, z1 = cz + Math.sin(a1) * rad;
      tri(verts, [cx, yCtr, cz], [x1, yCtr, z1], [x0, yCtr, z0], [0, 1, 0], col, col, col, [0, 0], [0, 0], [0, 0], [8, 0]);
      const bot0 = Math.min(yCtr - 0.9, H(x0, z0) - 0.6);
      const bot1 = Math.min(yCtr - 0.9, H(x1, z1) - 0.6);
      quad(verts, [x1, bot1, z1], [x0, bot0, z0], [x0, yCtr, z0], [x1, yCtr, z1], [Math.cos((a0 + a1) * 0.5), 0.1, Math.sin((a0 + a1) * 0.5)], [0.56, 0.54, 0.50], [6, 0]);
    }
    addWalkDeck(cx, cz, rad * 1.7, rad * 1.7, 0, yCtr + 0.01);
  }

  // 1) 「享坐车」官方真实 14 站西→东校园摆渡车路线（逐段对照 chk_roads.jpg 卫星实路测绘！）
  const shuttleStops = [
    { name: '菜鸟驿站', x: -482, z: -80 },
    { name: '吉美', x: -336, z: -106.5, poleX: -336, poleZ: -102.2 },
    { name: '1岭食堂', x: -292, z: 98 },
    { name: '吉芯', x: -128, z: -14 },
    { name: '2岭天猫校园会员店', x: -8, z: 68 },
    { name: '运动场', x: -68, z: -120 },
    { name: '吉贤', x: 18, z: -295 },
    { name: '吉智', x: 102, z: -346 },
    { name: '3岭6栋', x: 256, z: -350 },
    { name: '3岭食堂', x: 202, z: -274 },
    { name: '3岭天猫校园会员店', x: 274, z: -112 },
    { name: '4岭食堂', x: 540, z: -94 },
    { name: '4岭天猫校园会员店', x: 562, z: -18 },
    { name: '4岭十栋', x: 608, z: 162 }
  ];

  // 主干沥青路拆分为两条顺滑主干道（彻底根治运动场西北角 -22,-164 处 140° 折返发夹弯导致的路面扭曲凸起！）
  // 1) 主干一：菜鸟驿站 -> 二号校门北弯 -> 教学区北主道 -> 运动场西 -> 图书馆前横向主道 -> 3号食堂(202,-274)
  const roadAsphaltMain = [
    [-512, -52], [-482, -80], [-442, -122], [-425.3, -141.0], [-404, -146], [-396, -160],
    [-372, -176], [-340, -196], [-324, -182], [-308, -154], [-296, -122], [-290, -108],
    [-242, -86], [-185, -56], [-128, -14], [-102, -4], [-86, -42], [-74, -84], [-68, -120],
    [-48, -144], [-22, -164], [4, -170], [30, -182], [62, -198],
    axPt(54, -20), axPt(54, 0), axPt(54, 20), [166, -252], [202, -274]
  ];
  buildRoadPolyline(roadAsphaltMain, 4.1, 'asphalt', false, true);
  // 2) 主干二：从运动场北主干平顺 T 字汇出 -> 吉贤北 -> 吉智北L形外道 -> 3岭北口(292,-354)
  //    吉贤楼北侧坡道主动压低至与吉贤楼首层地坪齐平（彻底消除高架桥式高护坡墙！）
  const jixianB = findB('吉贤');
  const jixianGroundY = jixianB ? (jixianB.baseY - 2.6) : H(18, -295);
  const roadAsphaltNorth = [
    [-34, -155], [-52, -162], [-72, -162], [-94, -172], [-108, -190], [-115, -210],
    [-106, -218], [-88, -230], [-64, -246], [-36, -264], [-8, -280], [20, -296], [42, -310],
    [69, -325], [97, -341], [125, -358], [156, -377], [188, -396], [220, -415], [246, -430],
    [256, -424], [268, -402], [280, -378], [292, -354]
  ];
  buildRoadPolyline(roadAsphaltNorth, 4.1, 'asphalt', false, true, {
    pinStart: true,
    maxGrade: 0.16,
    yAdjustFn: (x, z, yCur) => {
      // 从 [-108,-190] 之后顺滑降落，在吉贤楼段 [-88,-230]..[60,-320] 与吉贤楼底坪齐平
      if (z < -210 && x > -115 && x < 80) {
        const wIn = Math.min(1, Math.max(0, (-z - 210) / 36));
        const wOut = Math.min(1, Math.max(0, (80 - x) / 35));
        const w = wIn * wOut;
        const target = Math.min(yCur, jixianGroundY);
        return yCur * (1 - w) + target * w;
      }
      return yCur;
    }
  });
  // （中心山峰「开创教育无限可能」夜光大字与坡道减速标线已移至 terrain.finalizeRoads() 之后生成，确保精准矗立在拔高后的高山坡面上！）

  // （已移除校门外多余的友谊路直行辅道，保留干净的校门前广场与真实卫星道路）

  // 吉美北侧连接主道：吉美心形环道/隧道北口(-378,-56) -> 绕开吉美东翼北墙留出宽敞缓冲 -> 首尾锁平顺接主干沥青道(-290,-108)，绝不凸起！
  const jimeiNorthRoadPts = [
    [-378, -56], [-374, -84], [-352, -104], [-320, -109], [-290, -108]
  ];
  buildRoadPolyline(jimeiNorthRoadPts, 3.6, 'concrete', false, false, { pinEnd: true, ramp: true });

  // 综合楼(吉美)前方实景科学艺术彩绘文化墙 + 顺坡无缝石板人行道 + 涂白树干行道树（1:1 复刻用户实拍图，全程斜接顺坡零断层零穿插！）
  (function buildJimeiMuralWall() {
    const sidewalkCol = [0.54, 0.52, 0.50];
    const curbCol = [0.76, 0.75, 0.72];
    const wallTopCol = [0.36, 0.72, 0.90];
    const wallBodyCol = [0.76, 0.78, 0.80];
    const whiteTrunk = [0.94, 0.95, 0.94];
    const barkCol = [0.36, 0.28, 0.22];
    const rawWallPts = [[-364, -93], [-352, -104], [-320, -109], [-298, -108.5]];
    // 沿原路中心线均匀加密采样为 8 个连续顺滑节点（每段约 8.6m，拐弯圆润且零错位！）
    const pts = [];
    const segLens = [];
    let totalL = 0;
    for (let i = 0; i < rawWallPts.length - 1; i++) {
      const l = Math.hypot(rawWallPts[i + 1][0] - rawWallPts[i][0], rawWallPts[i + 1][1] - rawWallPts[i][1]);
      segLens.push(l);
      totalL += l;
    }
    const nPanels = 8;
    for (let k = 0; k <= nPanels; k++) {
      let target = (k / nPanels) * totalL;
      let acc = 0, px = rawWallPts[0][0], pz = rawWallPts[0][1];
      for (let i = 0; i < segLens.length; i++) {
        if (target <= acc + segLens[i] + 1e-4 || i === segLens.length - 1) {
          const f = Math.max(0, Math.min(1, (target - acc) / (segLens[i] || 1)));
          px = rawWallPts[i][0] + (rawWallPts[i + 1][0] - rawWallPts[i][0]) * f;
          pz = rawWallPts[i][1] + (rawWallPts[i + 1][1] - rawWallPts[i][1]) * f;
          break;
        }
        acc += segLens[i];
      }
      pts.push([px, pz]);
    }
    // 轻度平滑中间拐点，使转弯处完全圆顺无折角刺出
    for (let pass = 0; pass < 2; pass++) {
      const sm = pts.map(p => [p[0], p[1]]);
      for (let i = 1; i < pts.length - 1; i++) {
        sm[i][0] = pts[i - 1][0] * 0.22 + pts[i][0] * 0.56 + pts[i + 1][0] * 0.22;
        sm[i][1] = pts[i - 1][1] * 0.22 + pts[i][1] * 0.56 + pts[i + 1][1] * 0.22;
      }
      for (let i = 1; i < pts.length - 1; i++) pts[i] = sm[i];
    }

    // 计算每个节点的斜接法线 (指向综合楼山坡侧) 与精确顺坡路面高程
    const nodes = [];
    for (let i = 0; i < pts.length; i++) {
      let nx = 0, nz = 0;
      if (i > 0) {
        const dx = pts[i][0] - pts[i - 1][0], dz = pts[i][1] - pts[i - 1][1];
        const l = Math.hypot(dx, dz) || 1;
        nx += -dz / l; nz += dx / l;
      }
      if (i < pts.length - 1) {
        const dx = pts[i + 1][0] - pts[i][0], dz = pts[i + 1][1] - pts[i][1];
        const l = Math.hypot(dx, dz) || 1;
        nx += -dz / l; nz += dx / l;
      }
      const nl = Math.hypot(nx, nz) || 1;
      nx /= nl; nz /= nl;
      const yR = roadHeightAt(pts[i][0], pts[i][1]) + 0.06;
      const off = (d) => [pts[i][0] + nx * d, pts[i][1] + nz * d];
      nodes.push({
        p: pts[i], n: [nx, nz], y: yR,
        curb: off(3.75),
        wallF: off(7.15),
        muralF: off(7.10),
        wallB: off(7.75),
        shrub: off(8.75),
        tree: off(4.45)
      });
    }
    // 节点高程做一次单调顺滑，确保整面墙顶与地砖坡度如实景般笔直丝滑
    for (let i = 1; i < nodes.length - 1; i++) {
      nodes[i].y = nodes[i - 1].y * 0.25 + nodes[i].y * 0.5 + nodes[i + 1].y * 0.25;
    }

    // 1:1 复刻 2026 官方《吉美楼墙绘方案》四大主题真实落位：
    // - 路侧弯道至东翼段（01 自然美 H=2.0->3.0m + 02 数学美 H=3.0->2.0m）
    // - 吉美东翼高台地前缘挡墙（03 应用美 H=4.8->3.0->2.9m）
    // - 吉美西翼台地前缘挡墙（04 技术美 H=0.7->3.4->3.0m）
    // - 穿楼隧道口两翼内侧三角挡墙（快乐学习 / 健康成长）
    const nodeHeights = [2.10, 2.55, 3.00, 2.95, 2.75, 2.50, 2.28, 2.12, 2.00];
    const panelThemes = [
      { slot: 'mural_01_ziran',  u0: 0.00, u1: 0.25 },
      { slot: 'mural_01_ziran',  u0: 0.25, u1: 0.50 },
      { slot: 'mural_01_ziran',  u0: 0.50, u1: 0.75 },
      { slot: 'mural_01_ziran',  u0: 0.75, u1: 1.00 },
      { slot: 'mural_02_shuxue', u0: 0.00, u1: 0.25 },
      { slot: 'mural_02_shuxue', u0: 0.25, u1: 0.50 },
      { slot: 'mural_02_shuxue', u0: 0.50, u1: 0.75 },
      { slot: 'mural_02_shuxue', u0: 0.75, u1: 1.00 }
    ];
    const capH = 0.14;
    let uAcc = 0;
    for (let i = 0; i < nodes.length - 1; i++) {
      const A = nodes[i], B = nodes[i + 1];
      const hA = nodeHeights[i] || 2.90;
      const hB = nodeHeights[i + 1] || 2.90;
      const dx = B.wallF[0] - A.wallF[0], dz = B.wallF[1] - A.wallF[1];
      const segL = Math.hypot(dx, dz) || 1;
      const rx = -dz / segL, rz = dx / segL; // 指向山坡
      const fnx = -rx, fnz = -rz;            // 指向马路/观众
      const yaw = Math.atan2(dz, dx);
      const u0 = uAcc, u1 = uAcc + segL;
      uAcc = u1;

      // 1) 顺坡无缝衔接的 3.4m 宽地砖人行道 + 路缘石护边 + 顺坡行走碰撞面
      quad(verts,
        [A.curb[0], A.y, A.curb[1]], [A.wallF[0], A.y, A.wallF[1]],
        [B.wallF[0], B.y, B.wallF[1]], [B.curb[0], B.y, B.curb[1]],
        [0, 1, 0], sidewalkCol, [8, 0],
        [u0, 0], [u0, 3.4], [u1, 3.4], [u1, 0]
      );
      quad(verts,
        [B.curb[0], B.y - 1.8, B.curb[1]], [A.curb[0], A.y - 1.8, A.curb[1]],
        [A.curb[0], A.y, A.curb[1]], [B.curb[0], B.y, B.curb[1]],
        [fnx, 0, fnz], curbCol, [0, 0]
      );
      addWalkRamp(
        (A.curb[0] + A.wallF[0]) * 0.5, (A.curb[1] + A.wallF[1]) * 0.5, A.y + 0.03,
        (B.curb[0] + B.wallF[0]) * 0.5, (B.curb[1] + B.wallF[1]) * 0.5, B.y + 0.03,
        1.85, false
      );

      // 2) 顺坡变高梯形彩绘挡土文化墙体（严格还原方案标高起伏，正面/背面/天蓝压顶全斜接零断层！）
      const botA = Math.min(A.y - 2.2, H(A.wallF[0], A.wallF[1]) - 1.6);
      const botB = Math.min(B.y - 2.2, H(B.wallF[0], B.wallF[1]) - 1.6);
      // 墙正面底板
      quad(verts,
        [B.wallF[0], botB, B.wallF[1]], [A.wallF[0], botA, A.wallF[1]],
        [A.wallF[0], A.y + hA, A.wallF[1]], [B.wallF[0], B.y + hB, B.wallF[1]],
        [fnx, 0, fnz], wallBodyCol, [0, 0]
      );
      // 墙背面实体挡土面
      quad(verts,
        [A.wallB[0], botA, A.wallB[1]], [B.wallB[0], botB, B.wallB[1]],
        [B.wallB[0], B.y + hB, B.wallB[1]], [A.wallB[0], A.y + hA, A.wallB[1]],
        [rx, 0, rz], wallBodyCol, [0, 0]
      );
      // 天蓝顺坡压顶线脚（正面 + 顶面 + 背面）
      quad(verts,
        [B.wallF[0], B.y + hB, B.wallF[1]], [A.wallF[0], A.y + hA, A.wallF[1]],
        [A.wallF[0], A.y + hA + capH, A.wallF[1]], [B.wallF[0], B.y + hB + capH, B.wallF[1]],
        [fnx, 0, fnz], wallTopCol, [0, 0]
      );
      quad(verts,
        [A.wallF[0], A.y + hA + capH, A.wallF[1]], [A.wallB[0], A.y + hA + capH, A.wallB[1]],
        [B.wallB[0], B.y + hB + capH, B.wallB[1]], [B.wallF[0], B.y + hB + capH, B.wallF[1]],
        [0, 1, 0], wallTopCol, [0, 0]
      );
      quad(verts,
        [A.wallB[0], A.y + hA, A.wallB[1]], [B.wallB[0], B.y + hB, B.wallB[1]],
        [B.wallB[0], B.y + hB + capH, B.wallB[1]], [A.wallB[0], A.y + hA + capH, A.wallB[1]],
        [rx, 0, rz], wallTopCol, [0, 0]
      );

      // 3) 2026 官方《吉美楼墙绘方案》四大主题连续长卷（自然美 / 数学美 / 应用美 / 技术美）
      const th = panelThemes[i] || panelThemes[0];
      if (signage && signage.addTrapezoidSignQuad) {
        signage.addTrapezoidSignQuad(
          A.muralF[0], A.y, A.muralF[1], hA,
          B.muralF[0], B.y, B.muralF[1], hB,
          fnx, fnz, th.slot, 0.16, th.u0, th.u1
        );
      }

      // 4) 墙后山坡绿植灌木探出墙头 + 路缘涂白树干行道树（避让摆渡车站牌位置）
      const mY = (A.y + B.y) * 0.5;
      const mH = (hA + hB) * 0.5;
      const shX = (A.shrub[0] + B.shrub[0]) * 0.5, shZ = (A.shrub[1] + B.shrub[1]) * 0.5;
      addShrubCluster(shX, mY + mH + 0.12, shZ, 1.38, [0.14, 0.38, 0.13], [0.24, 0.52, 0.18]);
      const trX = (A.tree[0] + B.tree[0]) * 0.5, trZ = (A.tree[1] + B.tree[1]) * 0.5;
      if (Math.hypot(trX - (-336), trZ - (-102.2)) > 2.6) {
        addBox(verts, trX, mY + 0.01, trZ, 0.92, 0.06, 0.92, yaw, [0.26, 0.44, 0.18], [0, 0]);
        addBox(verts, trX, mY, trZ, 0.24, 1.35, 0.24, yaw, whiteTrunk, [0, 0]);
        addBox(verts, trX, mY + 1.35, trZ, 0.20, 3.05, 0.20, yaw, barkCol, [0, 0]);
        addShrubCluster(trX, mY + 4.85, trZ, 2.25, [0.16, 0.44, 0.15], [0.28, 0.58, 0.20]);
      }

      // 注册本段实体防穿墙碰撞体
      const cwx = (A.wallF[0] + B.wallF[0] + A.wallB[0] + B.wallB[0]) * 0.25;
      const cwz = (A.wallF[1] + B.wallF[1] + A.wallB[1] + B.wallB[1]) * 0.25;
      addSolidBoxCollider(cwx, cwz, segL + 0.1, 0.72, yaw, '综合楼彩绘文化墙');
    }
    // 文化墙首尾两端实体封口（法线严格对齐首尾节点切向，消除侧光受光断裂）
    const N0 = nodes[0], N1 = nodes[nodes.length - 1];
    const h0 = nodeHeights[0], hEnd = nodeHeights[nodeHeights.length - 1];
    const t0x = nodes[1].wallF[0] - N0.wallF[0], t0z = nodes[1].wallF[1] - N0.wallF[1], l0 = Math.hypot(t0x, t0z) || 1;
    const t1x = N1.wallF[0] - nodes[nodes.length - 2].wallF[0], t1z = N1.wallF[1] - nodes[nodes.length - 2].wallF[1], l1 = Math.hypot(t1x, t1z) || 1;
    quad(verts,
      [N0.wallF[0], N0.y - 2.0, N0.wallF[1]], [N0.wallB[0], N0.y - 2.0, N0.wallB[1]],
      [N0.wallB[0], N0.y + h0 + capH, N0.wallB[1]], [N0.wallF[0], N0.y + h0 + capH, N0.wallF[1]],
      [-t0x / l0, 0, -t0z / l0], wallBodyCol, [0, 0]
    );
    quad(verts,
      [N1.wallB[0], N1.y - 2.0, N1.wallB[1]], [N1.wallF[0], N1.y - 2.0, N1.wallF[1]],
      [N1.wallF[0], N1.y + hEnd + capH, N1.wallF[1]], [N1.wallB[0], N1.y + hEnd + capH, N1.wallB[1]],
      [t1x / l1, 0, t1z / l1], wallBodyCol, [0, 0]
    );

    // 5) 紧贴吉美东翼前缘台地（03 应用美 H=4.8->2.9m）、西翼前缘台地（04 技术美 H=0.7->3.4->3.0m）与隧道口三角墙（快乐学习 / 健康成长）
    function addPodiumMuralWall(x0, z0, hL, x1, z1, hR, slotId, u0, u1) {
      const y0 = Math.min(H(x0, z0), roadHeightAt(x0, z0)) - 0.05;
      const y1 = Math.min(H(x1, z1), roadHeightAt(x1, z1)) - 0.05;
      const dx = x1 - x0, dz = z1 - z0;
      const L = Math.hypot(dx, dz) || 1;
      const tx = dx / L, tz = dz / L;
      const fnx = -tz, fnz = tx; // 面向西北主路来车方向
      const bx = -fnx * 0.58, bz = -fnz * 0.58;
      const bot = Math.min(y0, y1) - 2.2;
      quad(verts, [x1, bot, z1], [x0, bot, z0], [x0, y0 + hL, z0], [x1, y1 + hR, z1], [fnx, 0, fnz], wallBodyCol, [0, 0]);
      quad(verts, [x0 + bx, bot, z0 + bz], [x1 + bx, bot, z1 + bz], [x1 + bx, y1 + hR, z1 + bz], [x0 + bx, y0 + hL, z0 + bz], [-fnx, 0, -fnz], wallBodyCol, [0, 0]);
      quad(verts, [x0, y0 + hL, z0], [x0 + bx, y0 + hL, z0 + bz], [x1 + bx, y1 + hR, z1 + bz], [x1, y1 + hR, z1], [0, 1, 0], wallTopCol, [0, 0]);
      quad(verts, [x0, bot, z0], [x0 + bx, bot, z0 + bz], [x0 + bx, y0 + hL, z0 + bz], [x0, y0 + hL, z0], [-tx, 0, -tz], wallBodyCol, [0, 0]);
      quad(verts, [x1 + bx, bot, z1 + bz], [x1, bot, z1], [x1, y1 + hR, z1], [x1 + bx, y1 + hR, z1 + bz], [tx, 0, tz], wallBodyCol, [0, 0]);
      if (signage && signage.addTrapezoidSignQuad) {
        signage.addTrapezoidSignQuad(
          x0 + fnx * 0.06, y0, z0 + fnz * 0.06, hL,
          x1 + fnx * 0.06, y1, z1 + fnz * 0.06, hR,
          fnx, fnz, slotId, 0.16, u0 !== undefined ? u0 : 0.0, u1 !== undefined ? u1 : 1.0
        );
      }
      addSolidBoxCollider((x0 + x1) * 0.5 + bx * 0.5, (z0 + z1) * 0.5 + bz * 0.5, L, 0.65, Math.atan2(dz, dx), '吉美台地彩绘挡墙');
    }
    // 03 应用美：紧贴吉美东翼高台前缘（ring[7] -> ring[8] 外移 2.7m，完全贴合台地边且绝不占路！）
    addPodiumMuralWall(-328.0, -83.4, 4.60, -361.2, -64.5, 2.95, 'mural_03_yingyong', 0.0, 1.0);
    // 04 技术美：紧贴吉美西翼台地前缘（ring[11] -> ring[0] 外移 2.7m，分两段实现 0.9->3.4->3.0m 折线起伏！）
    addPodiumMuralWall(-392.2, -48.5, 1.15, -408.8, -39.1, 3.40, 'mural_04_jishu', 0.0, 0.45);
    addPodiumMuralWall(-408.8, -39.1, 3.40, -429.2, -27.4, 3.00, 'mural_04_jishu', 0.45, 1.0);
    // 隧道口左右两翼内侧台地斜坡三角墙（左：快乐学习；右：健康成长，完全让开中央隧道车行道！）
    addPodiumMuralWall(-352.6, -47.8, 0.85, -361.2, -62.8, 2.90, 'mural_tri_left', 0.0, 1.0);
    addPodiumMuralWall(-392.0, -47.0, 2.74, -382.8, -31.2, 0.75, 'mural_tri_right', 0.0, 1.0);
  })();

  // 吉美西侧沿卫星图白色长虚影铺设的西山 U 形白色水泥路（起于吉美西角路口 -444,-18，绕西山汇入环山红道！）
  buildRoadPolyline([
    [-444, -18], [-466, -10], [-490, -5], [-515, -3],
    [-540, -5], [-558, -6], [-574, 2], [-584, 16], [-586, 36], [-580, 56],
    [-568, 78], [-556, 102], [-542, 126], [-524, 152], [-496, 184], [-462, 214], [-420, 232], [-400, 246]
  ], 3.2, 'concrete', false, false, { maxGrade: 0.16 });

  // 水泥马路 2：吉芯 -> 吉思 -> 绕开商业服务北侧平直汇入路口(2,46) -> 2岭天猫校园会员店(2号食堂)（上坡段放宽 maxGrade=0.15，确保进入二岭前已完全爬平至二岭平场，绝不挖沟！）
  const roadConcrete2Ling = [
    [-128, -14], [-98, 2], [-52, 32], [-22, 34], [2, 46], [-2, 68]
  ];
  buildRoadPolyline(roadConcrete2Ling, 3.5, 'concrete', false, true, { pinStart: true, maxGrade: 0.15 });

  // 水泥马路 3：3岭北口(292,-354) -> 3岭6栋 -> 3岭食堂(202,-274融合) -> 3岭天猫 -> 山谷盘山水泥路 -> 4岭食堂环岛(540,-94) -> 沿四岭平场主干道直贯4-8/4-9/4-10栋门前大道（零穿楼零压球场！）
  const roadConcrete34Ling = [
    [292, -354], [256, -350], [222, -312], [202, -274], [222, -234], [242, -196], [262, -156], [274, -112],
    [292, -68], [332, -46], [385, -34], [435, -34], [472, -52], [505, -75], [540, -94],
    [550, -56], [562, -18], [571, 24], [572, 68], [578, 106], [586, 114], [614, 122], [644, 139], [674, 156], [706, 175]
  ];
  buildRoadPolyline(roadConcrete34Ling, 3.6, 'concrete', false, true, { pinStart: true });

  // 四岭全部楼间实景水泥路网（按用户红线与实景卫星图 1:1 铺设，让每栋宿舍大门口都有平整直达水泥路！）
  // 1) 四岭 4-1 / 4-2 / 4-3 栋区四通水泥巷道：
  //    东口主道 -> 穿行 4-2 与 4-3 栋之间 -> 中央路口 -> 直抵 4-1 栋正门
  buildRoadPolyline([
    [551.8, -50.2], [538.0, -45.5], [510.7, -30.4], [481.0, -13.0], [474.5, -8.5], [467.0, -1.0]
  ], 2.5, 'concrete', false, false, { pinStart: true });
  //    北侧主道 -> 穿行 4-2 与 4-1 栋之间 -> 中央路口 -> 4-1 栋南口（已移除绕过 4-3 栋后方至配电房/天猫超市旁的多余支路！）
  buildRoadPolyline([
    [455.2, -43.8], [461.8, -28.0], [474.5, -8.5], [484.5, 11.5]
  ], 2.5, 'concrete', false, false, { pinStart: true });
  //    4-2 栋与 4-3 栋正门短接入口坪
  buildRoadPolyline([[510.7, -30.4], [505.5, -39.5]], 2.2, 'concrete', false, false, { pinStart: true });
  buildRoadPolyline([[510.7, -30.4], [516.0, -21.0]], 2.2, 'concrete', false, false, { pinStart: true });
  // 2) 四岭 4-8 / 4-9 / 4-10 栋区横向连通道 + 各栋大门口直达水泥支路 + 羽毛球场入口路
  buildRoadPolyline([[644.0, 139.0], [649.5, 130.0]], 2.3, 'concrete', false, false, { pinStart: true });
  buildRoadPolyline([[644.0, 139.0], [637.0, 148.0]], 2.3, 'concrete', false, false, { pinStart: true });
  buildRoadPolyline([[614.0, 122.0], [618.5, 113.0]], 2.3, 'concrete', false, false, { pinStart: true });
  buildRoadPolyline([[674.0, 156.0], [679.5, 148.5]], 2.3, 'concrete', false, false, { pinStart: true });
  buildRoadPolyline([[660.0, 148.0], [655.0, 156.5]], 2.3, 'concrete', false, false, { pinStart: true });
  buildRoadPolyline([[596.0, 118.0], [598.5, 135.5]], 2.2, 'concrete', false, false, { pinStart: true });
  // 3) 四岭 4-4 / 4-5 / 4-6 / 4-7 栋及南侧羽毛球场门前直达水泥支路（实现四岭全员门前通车通人，绝不擦碰 4-4 栋墙角！）
  buildRoadPolyline([[540.0, -94.0], [556.0, -88.0]], 2.4, 'concrete', false, false, { pinStart: true });
  buildRoadPolyline([[572.0, 68.0], [558.0, 70.0]], 2.4, 'concrete', false, false, { pinStart: true });
  buildRoadPolyline([[571.0, 34.0], [581.0, 35.0]], 2.4, 'concrete', false, false, { pinStart: true });
  buildRoadPolyline([[578.0, 106.0], [562.0, 116.0], [548.0, 122.0]], 2.2, 'concrete', false, false, { pinStart: true });

  // 四岭三栋后方「天猫校园超市(四岭会员店)」+ 紧邻缩小精修后的「四岭配电房」
  (function buildSilingTmallAndPowerRoom() {
    // 1. 四岭三栋后面「天猫校园超市」：平行东侧主路 [562,-18]->[571,24]，正门直面马路，门口水泥步坪直接接平马路！
    const tx = 554.0, tz = 2.5, tYaw = -1.78;
    const ca = Math.cos(tYaw), sa = Math.sin(tYaw);
    const toW = (lx, lz) => [tx + lx * ca - lz * sa, tz + lx * sa + lz * ca];
    const fx = -sa, fz = ca; // 正门朝向东偏北 (+0.98, -0.21)，正对四岭水泥大马路！
    const roadYAtFront = roadHeightAt(566.4, 2.5);
    const ty = Math.max(roadYAtFront + 0.04, H(tx, tz) + 0.10);
    const tW = 14.2, tD = 6.8, tH = 4.4;
    // 深埋石砌台基 + 门口直连马路路缘的齐平水泥步坪（走下马路一步进超市！）
    addBox(verts, tx, ty - 3.8, tz, tW + 0.8, 3.86, tD + 0.8, tYaw, [0.62, 0.60, 0.56], [6, 0]);
    const [apX, apZ] = toW(0, tD * 0.5 + 2.8);
    addBox(verts, apX, ty - 3.6, apZ, tW + 1.4, 3.62, 5.8, tYaw, [0.76, 0.75, 0.72], [8, 0]);
    addWalkDeck(apX, apZ, tW + 1.6, 6.0, tYaw, ty + 0.04);
    // 超市主体（暖白外墙 + 天猫红顶沿挑檐 + 通透暖光玻璃橱窗与双开玻璃门）
    addBox(verts, tx, ty, tz, tW, tH, tD, tYaw, [0.94, 0.93, 0.90], [0, 0]);
    addBox(verts, tx, ty + tH, tz, tW + 0.8, 0.55, tD + 0.9, tYaw, [0.86, 0.12, 0.16], [0, 0]);
    addBox(verts, tx, ty + tH + 0.55, tz, tW + 0.3, 0.25, tD + 0.4, tYaw, [0.95, 0.95, 0.94], [0, 0]);
    // 正面明亮橱窗与自动玻璃门（夜晚暖白发光）
    const [glX, glZ] = toW(0, tD * 0.5 + 0.04);
    addBox(verts, glX, ty + 0.15, glZ, tW - 2.0, 2.75, 0.14, tYaw, [1.0, 0.95, 0.84], [7, 1.38]);
    for (const mLx of [-5.8, -2.0, 2.0, 5.8]) {
      const [mx, mz] = toW(mLx, tD * 0.5 + 0.08);
      addBox(verts, mx, ty + 0.10, mz, 0.22, 2.85, 0.18, tYaw, [0.18, 0.20, 0.24], [0, 0]);
    }
    // 门口天猫红遮阳雨棚 + 发光大招牌（正对马路，路过一眼看见！）
    const [cnX, cnZ] = toW(0, tD * 0.5 + 0.85);
    addBox(verts, cnX, ty + 3.05, cnZ, tW - 0.8, 0.14, 1.6, tYaw, [0.88, 0.14, 0.18], [0, 0]);
    if (signage) {
      const [sgX, sgZ] = toW(0, tD * 0.5 + 0.48);
      signage.addSignQuad(sgX, ty + 3.88, sgZ, 10.2, 1.44, fx, fz, 'tmall_siling', 0.55);
    }
    // 门口饮料冰柜 + 红色自助售货机 + 2 张遮阳外摆小圆桌
    const [vmX, vmZ] = toW(-5.8, tD * 0.5 + 0.65);
    addBox(verts, vmX, ty + 0.04, vmZ, 1.20, 2.00, 0.82, tYaw, [0.86, 0.18, 0.20], [0, 0]);
    addBox(verts, vmX + fx * 0.43, ty + 0.65, vmZ + fz * 0.43, 0.92, 1.12, 0.08, tYaw, [0.95, 0.98, 1.0], [5, 1.2]);
    for (const tLx of [4.2, 6.0]) {
      const [tbX, tbZ] = toW(tLx, tD * 0.5 + 2.3);
      addBox(verts, tbX, ty + 0.04, tbZ, 0.14, 0.76, 0.14, tYaw, [0.24, 0.26, 0.28], [0, 0]);
      addBox(verts, tbX, ty + 0.78, tbZ, 1.00, 0.08, 1.00, tYaw, [0.94, 0.94, 0.92], [0, 0]);
    }
    addTerrainDiscDecal(lightVerts, apX, apZ, 0.24, 13.0, [1.0, 0.92, 0.78, 0.56], [1.0, 0.84, 0.62, 0.0], 12);
    addSolidBoxCollider(tx, tz, tW + 0.4, tD + 0.4, tYaw, '天猫校园超市(四岭)', true, ty, ty + tH);

    // 2. 紧邻的「四岭配电房」精修（已缩小至 0.62x，补 2 扇百叶铁门、高压警示牌、屋顶排风罩与防撞黄黑柱！）
    const pr = findB('四岭配电房');
    if (pr && pr.ring && pr.ring.length >= 4) {
      const pBase = pr.baseY;
      const pH = pr.h || 4.0;
      const a = pr.ring[1], b = pr.ring[2];
      const dx = b[0] - a[0], dz = b[1] - a[1];
      const len = Math.hypot(dx, dz);
      const ux = dx / len, uz = dz / len;
      let nx = -uz, nz = ux;
      const mx = (a[0] + b[0]) * 0.5, mz = (a[1] + b[1]) * 0.5;
      if ((mx - pr.cx) * nx + (mz - pr.cz) * nz < 0) { nx = -nx; nz = -nz; }
      const pYaw = Math.atan2(uz, ux);
      const pt = (t, out) => [a[0] + dx * t + nx * out, a[1] + dz * t + nz * out];

      // 2 扇深灰防鼠百叶配电铁门 + 顶沿雨罩（适配缩小后的紧凑配电房尺寸）
      for (const dt of [0.30, 0.70]) {
        const [dmx, dmz] = pt(dt, 0.14);
        addBox(verts, dmx, pBase + 0.05, dmz, 2.2, 2.75, 0.18, pYaw, [0.24, 0.28, 0.33], [0, 0]);
        for (let lv = 0; lv < 5; lv++) {
          addBox(verts, dmx + nx * 0.10, pBase + 0.42 + lv * 0.44, dmz + nz * 0.10, 1.85, 0.10, 0.08, pYaw, [0.14, 0.16, 0.19], [0, 0]);
        }
        addBox(verts, dmx + nx * 0.32, pBase + 2.85, dmz + nz * 0.32, 2.6, 0.14, 0.70, pYaw, [0.46, 0.48, 0.50], [0, 0]);
      }
      // 醒目黄黑「⚡ 配电房 · 高压危险」警示牌 + 门前黄黑防撞柱 + 屋顶排风散热罩
      if (signage) {
        const [sx, sz] = pt(0.50, 0.22);
        signage.addSignQuad(sx, pBase + 3.45, sz, 4.2, 0.82, nx, nz, 'power_room', 0.24);
      }
      for (let k = 0; k < 4; k++) {
        const [bx, bz] = pt(0.14 + k * 0.24, 1.25);
        addBox(verts, bx, pBase, bz, 0.16, 0.82, 0.16, pYaw, (k % 2 === 0 ? [0.94, 0.76, 0.12] : [0.16, 0.17, 0.19]), [0, 0]);
      }
      for (const rt of [0.32, 0.68]) {
        const [rx, rz] = [pr.cx + ux * (rt - 0.5) * 9, pr.cz + uz * (rt - 0.5) * 9];
        addBox(verts, rx, pBase + pH, rz, 1.8, 0.68, 1.5, pYaw, [0.54, 0.56, 0.58], [0, 0]);
      }
    }
  })();

  // 四岭10栋旁 & 四岭7栋南侧 实景3D露天羽毛球场（四角高程采样实心石砌台基，跨坡绝不悬空也不埋山！）
  function buildBadmintonComplex(cx, cz, yaw, courtCount) {
    const ca = Math.cos(yaw), sa = Math.sin(yaw);
    const toW = (lx, lz) => [cx + lx * ca - lz * sa, cz + lx * sa + lz * ca];
    const totalW = courtCount * 7.6 + 2.8;
    const totalD = 16.4;
    const pA = toW(-totalW * 0.5, -totalD * 0.5), pB = toW(totalW * 0.5, -totalD * 0.5);
    const pC = toW(totalW * 0.5, totalD * 0.5), pD = toW(-totalW * 0.5, totalD * 0.5);
    const minY = Math.min(H(cx, cz), H(pA[0], pA[1]), H(pB[0], pB[1]), H(pC[0], pC[1]), H(pD[0], pD[1]));
    const maxY = Math.max(H(cx, cz), H(pA[0], pA[1]), H(pB[0], pB[1]), H(pC[0], pC[1]), H(pD[0], pD[1]));
    const topY = maxY + 0.36;
    const botY = minY - 2.6;
    // 1. 实心石砌台基扎根山坡底层至场地顶面（彻底杜绝单边浮空或草坡吃进球场！）
    if (terrain.carveBuildingPad) {
      terrain.carveBuildingPad([pA, pB, pC, pD], topY - 0.10, { innerR: 10.5, outerR: 20.0 });
    }
    addNoFoliageBox(cx, cz, totalW + 4.0, totalD + 4.0, yaw);
    addBox(verts, cx, botY, cz, totalW + 1.4, (topY - botY) - 0.02, totalD + 1.4, yaw, [0.66, 0.63, 0.58], [6, 0]);
    addWalkDeck(cx, cz, totalW + 1.0, totalD + 1.0, yaw, topY + 0.04);
    const apron = [0.74, 0.64, 0.52];
    const green = [0.16, 0.52, 0.42];
    const white = [0.96, 0.96, 0.94];
    quad(verts, [pA[0], topY, pA[1]], [pD[0], topY, pD[1]], [pC[0], topY, pC[1]], [pB[0], topY, pB[1]], [0, 1, 0], apron, [0, 0]);

    for (let k = 0; k < courtCount; k++) {
      const ox = (k - (courtCount - 1) * 0.5) * 7.6;
      const cw = 6.1, cd = 13.4;
      const c0 = toW(ox - cw * 0.5, -cd * 0.5), c1 = toW(ox + cw * 0.5, -cd * 0.5);
      const c2 = toW(ox + cw * 0.5, cd * 0.5), c3 = toW(ox - cw * 0.5, cd * 0.5);
      const cy = topY + 0.03;
      quad(verts, [c0[0], cy, c0[1]], [c3[0], cy, c3[1]], [c2[0], cy, c2[1]], [c1[0], cy, c1[1]], [0, 1, 0], green, [0, 0]);
      // 白线外框 + 发球线 + 中线
      const ly = cy + 0.025;
      const lineBox = (lx, lz, lw, ld) => {
        const [wx, wz] = toW(ox + lx, lz);
        addBox(verts, wx, ly, wz, lw, 0.02, ld, yaw, white, [0, 0]);
      };
      lineBox(0, -cd * 0.5, cw, 0.12);
      lineBox(0, cd * 0.5, cw, 0.12);
      lineBox(-cw * 0.5, 0, 0.12, cd);
      lineBox(cw * 0.5, 0, 0.12, cd);
      lineBox(0, -1.98, cw, 0.10);
      lineBox(0, 1.98, cw, 0.10);
      lineBox(0, -cd * 0.5 + 0.76, cw, 0.09);
      lineBox(0, cd * 0.5 - 0.76, cw, 0.09);
      lineBox(0, -4.3, 0.10, 4.7);
      lineBox(0, 4.3, 0.10, 4.7);
      // 羽毛球网柱 + 白色网带上沿 + 实体深灰网面
      for (const sx of [-cw * 0.5 - 0.12, cw * 0.5 + 0.12]) {
        const [px, pz] = toW(ox + sx, 0);
        addBox(verts, px, cy, pz, 0.08, 1.56, 0.08, yaw, [0.22, 0.25, 0.28], [0, 0]);
      }
      const [nx, nz] = toW(ox, 0);
      addBox(verts, nx, cy + 1.48, nz, cw + 0.16, 0.08, 0.04, yaw, white, [0, 0]);
      addBox(verts, nx, cy + 0.86, nz, cw + 0.12, 0.62, 0.02, yaw, [0.28, 0.34, 0.36], [0, 0]);
    }
    // 两侧夜间羽毛球场照明灯柱
    for (const [lx, lz] of [[-totalW * 0.48, -totalD * 0.45], [totalW * 0.48, totalD * 0.45]]) {
      const [px, pz] = toW(lx, lz);
      addBox(verts, px, topY, pz, 0.16, 6.2, 0.16, yaw, [0.22, 0.25, 0.28], [0, 0]);
      addBox(verts, px, topY + 6.0, pz, 0.75, 0.26, 0.35, yaw, [0.98, 0.96, 0.90], [5, 1.4]);
      addTerrainDiscDecal(lightVerts, px, pz, 0.42, 11.5, [0.96, 0.95, 0.88, 0.28], [0.96, 0.95, 0.88, 0.0], 12);
    }
  }
  // 四岭两处露天羽毛球场（移出 4-8 栋墙角冲突，落位开阔平场：四岭10栋西侧(602, 146) & 四岭7栋南侧(537, 124)）
  buildBadmintonComplex(602, 146, 0.529, 2);
  buildBadmintonComplex(537, 124, -0.635, 2);

  /* ---------------- 航拍实景补全：吉芯/吉思三联蓝绿球场 + 绿树环岛 + 3D停车场停放车辆 +
     吉美心形双弧棕榈迎宾环道与二号校门 + 环山红色健身步道 + 一岭生态水塘 ---------------- */
  // 1. 吉芯(6号实验楼) 与 吉思(7号教学楼) 之间三联蓝绿塑胶排球场（已配合平场台地压平至贴地平整，绝不再起高台挡墙！）
  (function buildJixinBlueCourts() {
    const cx = -127, cz = 43, yaw = 0.485;
    const ca = Math.cos(yaw), sa = Math.sin(yaw);
    const toW = (lx, lz) => [cx + lx * ca - lz * sa, cz + lx * sa + lz * ca];
    const padW = 46.0, padD = 18.5;
    const pA = toW(-padW * 0.5, -padD * 0.5), pB = toW(padW * 0.5, -padD * 0.5);
    const pC = toW(padW * 0.5, padD * 0.5), pD = toW(-padW * 0.5, padD * 0.5);
    const avgY = (H(cx, cz) + H(pA[0], pA[1]) + H(pB[0], pB[1]) + H(pC[0], pC[1]) + H(pD[0], pD[1])) / 5;
    const minY = Math.min(H(cx, cz), H(pA[0], pA[1]), H(pB[0], pB[1]), H(pC[0], pC[1]), H(pD[0], pD[1]));
    const topY = avgY + 0.24;
    if (terrain.carveBuildingPad) {
      terrain.carveBuildingPad([pA, pB, pC, pD], topY, { innerR: 11.5, outerR: 22.0, supportBase: true });
    }
    addNoFoliageBox(cx, cz, padW + 5.0, padD + 5.0, yaw);
    addBox(verts, cx, minY - 1.4, cz, padW + 0.8, (topY - (minY - 1.4)) - 0.02, padD + 0.8, yaw, [0.74, 0.73, 0.70], [0, 0]);
    addWalkDeck(cx, cz, padW + 0.8, padD + 0.8, yaw, topY + 0.04);
    quad(verts, [pA[0], topY, pA[1]], [pD[0], topY, pD[1]], [pC[0], topY, pC[1]], [pB[0], topY, pB[1]], [0, 1, 0], [0.16, 0.72, 0.68], [0, 0]);
    const white = [0.96, 0.96, 0.96];
    const postCol = [0.16, 0.44, 0.78];
    const netCol = [0.24, 0.28, 0.30];
    const antCol = [0.92, 0.22, 0.18];
    for (let k = -1; k <= 1; k++) {
      const ox = k * 14.4;
      const cw = 9.0, cd = 15.6;
      const c0 = toW(ox - cw * 0.5, -cd * 0.5), c1 = toW(ox + cw * 0.5, -cd * 0.5);
      const c2 = toW(ox + cw * 0.5, cd * 0.5), c3 = toW(ox - cw * 0.5, cd * 0.5);
      const cy = topY + 0.03;
      quad(verts, [c0[0], cy, c0[1]], [c3[0], cy, c3[1]], [c2[0], cy, c2[1]], [c1[0], cy, c1[1]], [0, 1, 0], [0.14, 0.44, 0.84], [0, 0]);
      // 排球场白色边线、端线、中线与三米进攻线
      const lineV = (lx, lz, lw, ld) => {
        const [wx, wz] = toW(ox + lx, lz);
        addBox(verts, wx, cy + 0.02, wz, lw, 0.02, ld, yaw, white, [0, 0]);
      };
      lineV(0, -cd * 0.5, cw, 0.10);
      lineV(0, cd * 0.5, cw, 0.10);
      lineV(-cw * 0.5, 0, 0.10, cd);
      lineV(cw * 0.5, 0, 0.10, cd);
      lineV(0, 0, cw, 0.10);
      lineV(0, -2.8, cw, 0.08);
      lineV(0, 2.8, cw, 0.08);
      // 标准排球网柱（2.48m）+ 白沿高网 + 两侧红白标志杆
      for (const sx of [-cw * 0.5 - 0.55, cw * 0.5 + 0.55]) {
        const [px, pz] = toW(ox + sx, 0);
        addBox(verts, px, cy, pz, 0.12, 2.48, 0.12, yaw, postCol, [0, 0]);
      }
      const [mx, mz] = toW(ox, 0);
      addBox(verts, mx, cy + 2.34, mz, cw + 1.0, 0.10, 0.05, yaw, white, [0, 0]);
      addBox(verts, mx, cy + 1.48, mz, cw + 0.9, 0.86, 0.03, yaw, netCol, [0, 0]);
      addBox(verts, mx, cy + 1.42, mz, cw + 0.9, 0.06, 0.04, yaw, white, [0, 0]);
      for (const sx of [-cw * 0.5, cw * 0.5]) {
        const [ax, az] = toW(ox + sx, 0);
        addBox(verts, ax, cy + 2.34, az, 0.04, 0.72, 0.04, yaw, antCol, [0, 0]);
      }
    }
  })();

  // 2. 校园标志性绿色圆环岛（顺坡贴合周边路网零凸起、大直径 28 边圆润环道 + 精致低矮绿岛路缘，杜绝压路悬空台阶！）
  function addRoundabout(cx, cz, radius, roadType) {
    const yCtr = roadHeightAt(cx, cz);
    const outerR = radius + 6.4;
    roundaboutZones.push({ cx, cz, outerR });
    const roadCol = (roadType === 'concrete') ? [0.74, 0.73, 0.69] : [0.24, 0.25, 0.28];
    const curb = [0.86, 0.85, 0.82], grass = [0.22, 0.52, 0.20];

    // 用周边已铺设路面高度拟合一条顺坡平面 yPlane(x,z) = yCtr + gx*(x-cx) + gz*(z-cz)，让整个环岛完全顺坡齐平不凸起！
    let sxx = 1e-4, sxy = 0, syy = 1e-4, sxz = 0, syz = 0;
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2;
      for (const rr of [radius + 3.0, outerR]) {
        const sx = cx + Math.cos(a) * rr, sz = cz + Math.sin(a) * rr;
        const hit = exactRoadAt(sx, sz, 2.5);
        if (!hit) continue;
        const dx = sx - cx, dz = sz - cz, dy = hit.y - yCtr;
        sxx += dx * dx; sxy += dx * dz; syy += dz * dz;
        sxz += dx * dy; syz += dz * dy;
      }
    }
    const det = sxx * syy - sxy * sxy;
    let gx = det > 1e-4 ? (syy * sxz - sxy * syz) / det : 0;
    let gz = det > 1e-4 ? (sxx * syz - sxy * sxz) / det : 0;
    const gLen = Math.hypot(gx, gz);
    if (gLen > 0.085) { gx *= 0.085 / gLen; gz *= 0.085 / gLen; }

    const N = 28;
    const yOutArr = new Float32Array(N);
    const yInArr = new Float32Array(N);
    const onRoadArr = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      const ox = cx + ca * outerR, oz = cz + sa * outerR;
      const ix = cx + ca * radius, iz = cz + sa * radius;
      const hitO = exactRoadAt(ox, oz, 1.8);
      const yPlaneO = yCtr + gx * (ox - cx) + gz * (oz - cz);
      // 外圈落到已有路面时严格齐平(-1.2cm防闪烁绝不凸起!)，草地侧平滑顺坡！
      yOutArr[i] = hitO ? (hitO.y - 0.012) : (yPlaneO - 0.012);
      onRoadArr[i] = hitO ? 1 : 0;
      yInArr[i] = yCtr + gx * (ix - cx) + gz * (iz - cz) - 0.008;
    }
    // 外圈高程做 2 次环向柔滑，确保路面过渡如镜面无折痕
    for (let pass = 0; pass < 2; pass++) {
      const tmp = new Float32Array(yOutArr);
      for (let i = 0; i < N; i++) {
        if (onRoadArr[i]) continue;
        tmp[i] = yOutArr[(i - 1 + N) % N] * 0.28 + yOutArr[i] * 0.44 + yOutArr[(i + 1) % N] * 0.28;
      }
      yOutArr.set(tmp);
    }

    for (let i = 0; i < N; i++) {
      const ni = (i + 1) % N;
      const a0 = (i / N) * Math.PI * 2, a1 = (ni / N) * Math.PI * 2;
      const ox0 = cx + Math.cos(a0) * outerR, oz0 = cz + Math.sin(a0) * outerR;
      const ox1 = cx + Math.cos(a1) * outerR, oz1 = cz + Math.sin(a1) * outerR;
      const x0 = cx + Math.cos(a0) * radius, z0 = cz + Math.sin(a0) * radius;
      const x1 = cx + Math.cos(a1) * radius, z1 = cz + Math.sin(a1) * radius;
      const rIn = radius - 0.52;
      const ix0 = cx + Math.cos(a0) * rIn, iz0 = cz + Math.sin(a0) * rIn;
      const ix1 = cx + Math.cos(a1) * rIn, iz1 = cz + Math.sin(a1) * rIn;
      const yo0 = yOutArr[i], yo1 = yOutArr[ni];
      const yi0 = yInArr[i], yi1 = yInArr[ni];

      // 顺坡齐平环形车行道（与进出道路零落差！）
      quad(verts, [x0, yi0, z0], [x1, yi1, z1], [ox1, yo1, oz1], [ox0, yo0, oz0], [0, 1, 0], roadCol, [0, 0]);
      // 仅在非路口的草地外缘封实护坡，路口处绝不生成横切马路的垂直挡墙！
      if (!onRoadArr[i] && !onRoadArr[ni] && !exactRoadAt((ox0 + ox1) * 0.5, (oz0 + oz1) * 0.5, 1.5)) {
        const bot0 = Math.min(yo0 - 1.2, H(ox0, oz0) - 0.8);
        const bot1 = Math.min(yo1 - 1.2, H(ox1, oz1) - 0.8);
        quad(verts, [ox1, bot1, oz1], [ox0, bot0, oz0], [ox0, yo0, oz0], [ox1, yo1, oz1], [Math.cos((a0 + a1) * 0.5), 0.1, Math.sin((a0 + a1) * 0.5)], [0.58, 0.56, 0.52], [6, 0]);
      }
      // 圆润大号中心绿草岛 + 精致白石圆环路缘（顺坡贴合，高出路面约 0.34m）
      const yt0 = yi0 + 0.34, yt1 = yi1 + 0.34;
      const ycTop = yCtr + 0.48;
      tri(verts, [cx, ycTop, cz], [ix1, yt1, iz1], [ix0, yt0, iz0], [0, 1, 0], grass, grass, grass, [0, 0], [0, 0], [0, 0], [0, 0]);
      quad(verts, [ix0, yt0, iz0], [ix1, yt1, iz1], [x1, yt1 - 0.04, z1], [x0, yt0 - 0.04, z0], [0, 1, 0], curb, [0, 0]);
      quad(verts, [x1, yi1 - 0.04, z1], [x0, yi0 - 0.04, z0], [x0, yt0 - 0.04, z0], [x1, yt1 - 0.04, z1], [Math.cos((a0 + a1) * 0.5), 0, Math.sin((a0 + a1) * 0.5)], curb, [0, 0]);
    }
    // 14 条径向顺坡可行走环道面（全向行走/行车丝滑无凸起！）
    for (let k = 0; k < 14; k++) {
      const idx = (k * 2) % N;
      const a = (idx / N) * Math.PI * 2;
      const rMid = (radius + outerR) * 0.5;
      const ax = cx + Math.cos(a) * radius, az = cz + Math.sin(a) * radius;
      const bx = cx + Math.cos(a) * outerR, bz = cz + Math.sin(a) * outerR;
      addWalkRamp(ax, az, yInArr[idx] + 0.01, bx, bz, yOutArr[idx] + 0.01, (rMid * Math.PI) / 14 + 0.4, true);
    }
    // 环岛中心大绿树 + 环绕灌木花带
    addBox(verts, cx, yCtr + 0.36, cz, 0.52, 2.9, 0.52, 0, [0.36, 0.25, 0.16], [0, 0]);
    addShrubCluster(cx, yCtr + 3.25, cz, radius * 0.44, [0.14, 0.40, 0.14], [0.24, 0.54, 0.18]);
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      const sx = cx + Math.cos(a) * (radius * 0.55), sz = cz + Math.sin(a) * (radius * 0.55);
      addShrubCluster(sx, yCtr + gx * (sx - cx) + gz * (sz - cz) + 0.56, sz, 0.72, [0.18, 0.46, 0.16], [0.76, 0.24, 0.32]);
    }
  }

  // 3. 3D 校园停放小轿车 + 露天停车场（实验楼停车场 / 3号食堂广场停车位 / 1号食堂北侧，航拍图 #3/#6/#7）
  const carColors = [
    [0.92, 0.93, 0.95], [0.76, 0.78, 0.82], [0.18, 0.22, 0.28],
    [0.20, 0.34, 0.56], [0.78, 0.22, 0.22], [0.88, 0.86, 0.80]
  ];
  function addParkedCar(cx, cz, yaw, colIdx, deckY) {
    if (inAnyBuilding(cx, cz, 1.2)) return;
    const gy = (deckY !== undefined) ? (deckY + 0.02) : (H(cx, cz) + 0.34);
    const col = carColors[colIdx % carColors.length];
    const dark = [0.14, 0.16, 0.18], glass = [0.22, 0.32, 0.44];
    addBox(verts, cx, gy + 0.22, cz, 1.78, 0.56, 4.15, yaw, col, [0, 0]);
    addBox(verts, cx, gy + 0.76, cz, 1.54, 0.46, 2.15, yaw, glass, [0, 0]);
    addBox(verts, cx, gy + 1.18, cz, 1.48, 0.08, 1.85, yaw, col, [0, 0]);
    const ca = Math.cos(yaw), sa = Math.sin(yaw);
    for (const [wx, wz] of [[-0.84, 1.28], [0.84, 1.28], [-0.84, -1.28], [0.84, -1.28]]) {
      addBox(verts, cx + wx * ca - wz * sa, gy, cz + wx * sa + wz * ca, 0.22, 0.54, 0.54, yaw, dark, [0, 0]);
    }
  }
  function buildParkingLot(cx, cz, yaw, cols, rows, seedOff) {
    const ca = Math.cos(yaw), sa = Math.sin(yaw);
    const toW = (lx, lz) => [cx + lx * ca - lz * sa, cz + lx * sa + lz * ca];
    const w = cols * 2.9 + 4.0, d = rows * 6.4 + 3.0;
    parkingBoxes.push({ cx, cz, ca, sa, hw: w * 0.5 + 0.5, hd: d * 0.5 + 0.5 });
    const pA = toW(-w * 0.5, -d * 0.5), pB = toW(w * 0.5, -d * 0.5);
    const pC = toW(w * 0.5, d * 0.5), pD = toW(-w * 0.5, d * 0.5);
    const minY = Math.min(H(cx, cz), H(pA[0], pA[1]), H(pB[0], pB[1]), H(pC[0], pC[1]), H(pD[0], pD[1]));
    // 贴合平地标高（取最低角+0.24m，并自动削平后侧高坡，彻底告别 8m 高台碉堡式停车场！）
    const yP = minY + 0.24;
    if (terrain.carveBuildingPad) {
      terrain.carveBuildingPad([pA, pB, pC, pD], yP, { innerR: 9.5, outerR: 18.5, supportBase: true });
    }
    const botY = minY - 1.2;
    // 贴地低矮石砌路缘基座 + 平整可行走沥青停车场
    addBox(verts, cx, botY, cz, w + 0.8, (yP - botY) - 0.02, d + 0.8, yaw, [0.64, 0.63, 0.60], [6, 0]);
    addWalkDeck(cx, cz, w + 0.6, d + 0.6, yaw, yP + 0.03);
    quad(verts, [pA[0], yP, pA[1]], [pD[0], yP, pD[1]], [pC[0], yP, pC[1]], [pB[0], yP, pB[1]], [0, 1, 0], [0.24, 0.26, 0.29], [8, 1]);
    for (let r = 0; r < rows; r++) {
      const lz = (r - (rows - 1) * 0.5) * 6.8;
      for (let c = 0; c < cols; c++) {
        const lx = (c - (cols - 1) * 0.5) * 2.9;
        const [sx, sz] = toW(lx + 1.45, lz);
        addBox(verts, sx, yP + 0.03, sz, 0.10, 0.02, 4.6, yaw, [0.92, 0.92, 0.90], [0, 0]);
        if ((c * 3 + r * 5 + seedOff) % 3 !== 0) {
          const [px, pz] = toW(lx, lz);
          addParkedCar(px, pz, yaw, c + r * 2 + seedOff, yP);
        }
      }
    }
  }
  // 实验楼(吉芯北侧) 露天停车场（航拍图 #6：整齐三排车位）
  buildParkingLot(-136, -42, 0.485, 11, 2, 1);
  // 3岭6栋 & 3号食堂前停车位（航拍图 #7，东移并顺路对齐，彻底避让水泥主路绝不挡路！）
  buildParkingLot(236, -304, -0.96, 7, 1, 4);
  // 1号食堂北侧停车位（航拍图 #3）
  buildParkingLot(-324, -28, 0.35, 6, 1, 7);

  // 4. 吉美(综合楼) 西北正面「心形双弧棕榈迎宾环道 + 可步行中央阶梯」+ 二号校门牌坊(西门，前移至校内主路外侧迎宾口) + 保卫室 + 蓝顶菜鸟驿站(快递站) + 大停车场
  (function buildJimeiHeartAndGate2() {
    const hx = -422, hz = -135; // 心形迎宾环道起点（紧贴卫星图实位）
    const axX = 0.545, axZ = 0.838; // 二号校门指向吉美综合楼正门
    const rX = -axZ, rZ = axX;
    const gYaw = Math.atan2(rZ, rX);
    // 二号校门整体沿外侧前移 22m 至校内沥青路前方 (-434, -153.5)，让出完整路口且不压马路、不挡围栏！
    const gx = hx - axX * 22.0, gz = hz - axZ * 22.0;
    const gPt = (d, lat) => [gx + axX * d + rX * lat, gz + axZ * d + rZ * lat];
    const jPt = (d, lat) => [hx + axX * d + rX * lat, hz + axZ * d + rZ * lat];
    // 穿过二号校门门洞直连主干沥青路(-425.3,-141.0)与心形双弧分叉口 jPt(10,0) 的平顺迎宾道（校门外段在友谊路定稿后直连友谊路，首尾锁平绝不浮空！）
    const gateCross = [-425.3, -141.0];
    const heartFork = jPt(10, 0);
    buildRoadPolyline([[gx, gz], gateCross], 4.4, 'asphalt', false, false, { pinEnd: true, ramp: true });
    buildRoadPolyline([gateCross, heartFork], 4.0, 'asphalt', false, false, { pinStart: true, ramp: true });
    // 二号校门牌坊（旧校门，1:1 精修对照实拍图 1：三阶叠檐高挑门墩 + 4道竖壁柱3凹槽 + 红底「向数科出发/建卓越大学」竖幅 + 石雕回字纹金匾 + 门前斑马线与黄网格 + 右侧红顶保安棚）
    const gy = roadHeightAt(gx, gz) - 0.16;
    const stone = [0.87, 0.83, 0.74], stoneLt = [0.92, 0.88, 0.79], stoneDk = [0.75, 0.71, 0.63];
    const plinth = [0.68, 0.62, 0.52], glass = [0.15, 0.20, 0.25], frameDark = [0.17, 0.20, 0.24];
    const gold = [0.98, 0.84, 0.48];
    const g2PierLat = 12.2, g2PierW = 6.6, g2PierD = 4.8, g2ClearH = 7.0;

    for (const side of [-1, 1]) {
      const [px, pz] = gPt(0, side * g2PierLat);
      // 粗石底台基深埋至 -4.5m 彻底防悬空 + 压顶线
      addBox(verts, px, gy - 4.5, pz, g2PierW + 0.5, 5.75, g2PierD + 0.5, gYaw, plinth, [6, 0]);
      addBox(verts, px, gy + 1.25, pz, g2PierW + 0.65, 0.20, g2PierD + 0.65, gYaw, stoneDk, [0, 0]);
      // 门墩主体
      addBox(verts, px, gy + 1.45, pz, g2PierW - 0.1, 8.55, g2PierD - 0.45, gYaw, stone, [0, 0]);
      addSolidBoxCollider(px, pz, g2PierW + 0.2, g2PierD + 0.2, gYaw, '二号校门门墩');

      // 正背面 3 道竖向深凹槽 + 4 道外凸竖向石材壁柱（还原实拍图 1 旧校门门墩）
      for (const face of [-1, 1]) {
        const fD = face * (g2PierD * 0.5 - 0.10);
        for (const wOff of [-1.48, 0.0, 1.48]) {
          const [wx, wz] = gPt(fD - face * 0.06, side * g2PierLat + wOff);
          addBox(verts, wx, gy + 1.50, wz, 0.58, 8.35, 0.20, gYaw, glass, [0, 0]);
        }
        for (const [pOff, pW] of [[-2.62, 1.38], [-0.74, 0.82], [0.74, 0.82], [2.62, 1.38]]) {
          const [cx, cz] = gPt(fD + face * 0.12, side * g2PierLat + pOff);
          addBox(verts, cx, gy + 1.45, cz, pW, 8.55, 0.52, gYaw, stoneLt, [0, 0]);
        }
      }
      // 高出主横梁的三阶叠檐石材塔冠 + 夜间金色轮廓灯带
      addBox(verts, px, gy + 10.00, pz, g2PierW + 0.72, 0.40, g2PierD + 0.72, gYaw, stoneLt, [0, 0]);
      addBox(verts, px, gy + 10.40, pz, g2PierW + 0.28, 0.58, g2PierD + 0.28, gYaw, stone, [0, 0]);
      addBox(verts, px, gy + 10.98, pz, g2PierW + 0.62, 0.34, g2PierD + 0.62, gYaw, stoneLt, [0, 0]);
      addBox(verts, px, gy + 11.32, pz, g2PierW - 0.30, 0.42, g2PierD - 0.30, gYaw, stoneDk, [0, 0]);
      addBox(verts, px, gy + 11.74, pz, g2PierW + 0.05, 0.16, g2PierD + 0.05, gYaw, gold, [7, 1.30]);
    }

    // 主横梁（石雕回字纹 + 烫金「南宁数字科技学院」 + 二阶石材檐口 + 3盏门洞筒灯）
    const g2LintelW = (g2PierLat - g2PierW * 0.5) * 2 + 1.2;
    const g2LintelD = 4.2;
    addBox(verts, gx, gy + g2ClearH, gz, g2LintelW, 0.26, g2LintelD, gYaw, stoneLt, [0, 0]);
    addBox(verts, gx, gy + g2ClearH + 0.26, gz, g2LintelW, 1.80, g2LintelD + 0.14, gYaw, stone, [0, 0]);
    addBox(verts, gx, gy + g2ClearH + 2.06, gz, g2LintelW + 0.35, 0.32, g2LintelD + 0.62, gYaw, stoneLt, [0, 0]);
    addBox(verts, gx, gy + g2ClearH + 2.38, gz, g2LintelW + 0.18, 0.52, g2LintelD + 0.26, gYaw, stone, [0, 0]);
    addBox(verts, gx, gy + g2ClearH + 2.90, gz, g2LintelW + 0.52, 0.28, g2LintelD + 0.78, gYaw, stoneLt, [0, 0]);
    addBox(verts, gx, gy + g2ClearH + 3.18, gz, g2LintelW + 0.62, 0.16, g2LintelD + 0.86, gYaw, gold, [7, 1.35]);
    for (const lat of [-4.6, 0, 4.6]) {
      const [dlx, dlz] = gPt(0, lat);
      addBox(verts, dlx, gy + g2ClearH - 0.06, dlz, 0.85, 0.08, 0.85, gYaw, [1.0, 0.96, 0.84], [5, 1.35]);
    }
    addTerrainDiscDecal(lightVerts, gx, gz, 0.36, 15.0, [1.0, 0.84, 0.48, 0.44], [1.0, 0.70, 0.30, 0.0], 12);

    // 二号校门双面石雕回字纹金匾 + 左右门墩正面喜庆红底竖幅（左「向数科出发」/ 右「建卓越大学」，实拍图 1！）
    if (signage) {
      const [fnX, fnZ] = gPt(-g2LintelD * 0.5 - 0.14, 0), [bkX, bkZ] = gPt(g2LintelD * 0.5 + 0.14, 0);
      signage.addSignQuad(fnX, gy + g2ClearH + 1.16, fnZ, 18.2, 1.65, -axX, -axZ, 'gate2_top', 0.36);
      signage.addSignQuad(bkX, gy + g2ClearH + 1.16, bkZ, 18.2, 1.65, axX, axZ, 'gate2_top', 0.36);
      // 左侧门墩正面（观众面朝校门向东南看，-rX,-rZ 是左侧，+rX,+rZ 是右侧；因为 gPt(d, lat) 用 rX=-axZ, rZ=axX，观众面朝 +ax 时右侧为 +lat 还是 -lat？
      // (-ax)×Up = (axZ, 0, -axX) = (-rX, 0, -rZ) -> 即观众的右侧是 -lat，左侧是 +lat！）
      const [blX, blZ] = gPt(-g2PierD * 0.5 - 0.32, g2PierLat - 0.7);
      const [brX, brZ] = gPt(-g2PierD * 0.5 - 0.32, -g2PierLat + 0.7);
      signage.addSignQuad(blX, gy + 5.75, blZ, 1.42, 6.2, -axX, -axZ, 'banner_left', 0.16);
      signage.addSignQuad(brX, gy + 5.75, brZ, 1.42, 6.2, -axX, -axZ, 'banner_right', 0.16);
      const [vpX, vpZ] = gPt(-g2PierD * 0.5 - 0.30, g2PierLat + 2.4);
      signage.addSignQuad(vpX, gy + 3.4, vpZ, 1.10, 2.5, -axX, -axZ, 'gate2_v', 0.18);
    }

    // 右内侧酒红棚顶门卫查验岗棚（含值班登记台、反光锥桶、棚顶暖白 LED 照明灯管！）+ 两侧电动红白道闸杆 + 车牌识别立柱 + 人脸识别闸机
    const [shX, shZ] = gPt(4.8, -7.8);
    const shY = Math.min(gy, H(shX, shZ));
    addBox(verts, shX, gy + 2.55, shZ, 3.2, 0.22, 6.4, gYaw, [0.56, 0.14, 0.18], [0, 0]);
    // 棚顶下暖白条形灯 + 夜间地面光斑
    addBox(verts, shX, gy + 2.45, shZ, 0.28, 0.08, 4.6, gYaw, [1.0, 0.96, 0.86], [5, 1.4]);
    addTerrainDiscDecal(lightVerts, shX, shZ, 0.22, 6.5, [1.0, 0.92, 0.72, 0.48], [1.0, 0.84, 0.56, 0.0], 10);
    for (const [ox, oz] of [[-1.35, -2.8], [1.35, -2.8], [-1.35, 2.8], [1.35, 2.8]]) {
      const [px, pz] = gPt(4.8 + oz, -7.8 + ox);
      addBox(verts, px, shY - 2.2, pz, 0.14, (gy + 2.55) - (shY - 2.2), 0.14, gYaw, frameDark, [0, 0]);
    }
    // 查验棚内值班登记台 + 橙白反光锥桶
    const [dkX, dkZ] = gPt(4.8, -8.3);
    addBox(verts, dkX, gy + 0.05, dkZ, 0.72, 0.88, 1.85, gYaw, [0.84, 0.82, 0.78], [0, 0]);
    addBox(verts, dkX, gy + 0.93, dkZ, 0.80, 0.06, 1.95, gYaw, [0.48, 0.34, 0.22], [0, 0]);
    for (const cOff of [-2.0, -0.8, 2.0]) {
      const [cx, cz] = gPt(4.8 + cOff, -6.4);
      addBox(verts, cx, gy + 0.04, cz, 0.34, 0.06, 0.34, gYaw, [0.16, 0.17, 0.19], [0, 0]);
      addBox(verts, cx, gy + 0.10, cz, 0.24, 0.52, 0.24, gYaw, [0.95, 0.38, 0.08], [0, 0]);
      addBox(verts, cx, gy + 0.36, cz, 0.20, 0.12, 0.20, gYaw, [0.96, 0.96, 0.95], [0, 0]);
    }

    // 两侧电动红白道闸杆 + 车牌识别摄像头立柱 + 门墩旁人脸识别人行通道闸机 + 迎宾花钵 + 防撞石球
    for (const side of [-1, 1]) {
      const [bx, bz] = gPt(1.8, side * 8.4);
      const by = gy + 0.16;
      addBox(verts, bx, by - 2.0, bz, 0.52, 3.08, 0.52, gYaw, frameDark, [0, 0]);
      // 道闸顶 LED 状态灯条
      addBox(verts, bx, by + 1.08, bz, 0.44, 0.09, 0.44, gYaw, [0.16, 0.94, 0.42], [5, 1.3]);
      for (let s = 0; s < 4; s++) {
        const [rx, rz] = gPt(1.8, side * (7.8 - s * 0.76));
        addBox(verts, rx, by + 0.96, rz, 0.76, 0.11, 0.08, gYaw, (s % 2 === 0 ? [0.90, 0.18, 0.16] : [0.96, 0.96, 0.95]), [0, 0]);
      }
      // 车牌识别摄像头立柱 + 「一车一杆 减速慢行」小立牌
      const [camX, camZ] = gPt(-1.4, side * 8.5);
      addBox(verts, camX, by - 1.5, camZ, 0.22, 3.15, 0.22, gYaw, [0.22, 0.26, 0.32], [0, 0]);
      addBox(verts, camX, by + 1.65, camZ, 0.34, 0.22, 0.42, gYaw, [0.92, 0.94, 0.96], [0, 0]);
      addBox(verts, camX, by + 1.68, camZ, 0.18, 0.14, 0.46, gYaw, [0.92, 0.98, 1.0], [5, 1.2]);
      if (signage) {
        signage.addSignQuad(camX - axX * 0.16, by + 1.15, camZ - axZ * 0.16, 0.86, 0.72, -axX, -axZ, 'gate2_barrier', 0.32);
      }
      // 人脸识别人行通道闸机（靠近门墩内侧）
      for (const gOff of [9.6, 10.6]) {
        const [tx, tz] = gPt(1.8, side * gOff);
        addBox(verts, tx, by - 1.2, tz, 0.24, 2.22, 1.22, gYaw, [0.70, 0.74, 0.78], [0, 0]);
        addBox(verts, tx, by + 1.04, tz, 0.22, 0.26, 0.18, gYaw, [0.12, 0.56, 0.96], [5, 1.1]);
      }
      // 门墩外前方暖砂岩迎宾花钵 + 粉红三角梅
      const [flX, flZ] = gPt(-3.8, side * (g2PierLat + 0.6));
      addBox(verts, flX, gy - 1.2, flZ, 1.65, 1.85, 1.65, gYaw, stone, [6, 0]);
      addBox(verts, flX, gy + 0.65, flZ, 1.82, 0.16, 1.82, gYaw, stoneLt, [0, 0]);
      addShrubCluster(flX, gy + 0.92, flZ, 0.85, [0.68, 0.16, 0.36], [0.88, 0.30, 0.52]);
      // 门前防撞石球（挡车球）
      for (const bLat of [5.8, 7.1]) {
        const [sx, sz] = gPt(-3.6, side * bLat);
        addBox(verts, sx, gy + 0.08, sz, 0.46, 0.46, 0.46, 0, [0.78, 0.76, 0.72], [0, 0]);
      }
    }
    // （已拆除旧校门前浮空的两个大绿方块与悬空宽斑马线/黄网格；外接友谊路车道与贴地斑马线统一在友谊路定稿后精准铺设！）
    // 门前左右两侧石柱黑铁矮围墙（深埋至 -3.0m 贴地防悬空）
    for (const side of [-1, 1]) {
      const [fx, fz] = gPt(-1.2, side * 21.5);
      const fy = gy;
      addBox(verts, fx, fy - 3.0, fz, 12.5, 3.75, 0.42, gYaw, plinth, [6, 0]);
      addBox(verts, fx, fy + 0.75, fz, 12.8, 0.16, 0.52, gYaw, stoneLt, [0, 0]);
      addBox(verts, fx, fy + 1.85, fz, 12.4, 0.08, 0.08, gYaw, frameDark, [0, 0]);
      for (let p = 0; p < 3; p++) {
        const [px, pz] = gPt(-1.2, side * (16.5 + p * 5.0));
        addBox(verts, px, fy - 3.0, pz, 0.56, 5.15, 0.56, gYaw, stone, [0, 0]);
        addBox(verts, px, fy + 2.15, pz, 0.68, 0.14, 0.68, gYaw, stoneLt, [0, 0]);
      }
    }
    // 二号校门旁「保卫室」（校园警务值班室精修：深埋基础 + 红蓝双色警灯条 + 发光警务门头牌 + 玻璃值班窗与雨遮 + 室外空调外机）
    const [gdX, gdZ] = gPt(-1.0, -21.5);
    const gdY = gy;
    addBox(verts, gdX, gdY - 3.6, gdZ, 7.8, 3.8, 5.4, gYaw, plinth, [6, 0]);
    addBox(verts, gdX, gdY + 0.1, gdZ, 7.6, 3.5, 5.2, gYaw, [0.88, 0.86, 0.82], [1, 1]);
    addBox(verts, gdX, gdY + 3.6, gdZ, 8.2, 0.35, 5.8, gYaw, [0.16, 0.30, 0.56], [0, 0]);
    // 屋顶红蓝双色发光警灯条
    const [plRedX, plRedZ] = gPt(-1.0, -22.1);
    const [plBluX, plBluZ] = gPt(-1.0, -20.9);
    addBox(verts, plRedX, gdY + 3.96, plRedZ, 0.85, 0.28, 0.34, gYaw, [0.98, 0.16, 0.18], [5, 1.65]);
    addBox(verts, plBluX, gdY + 3.96, plBluZ, 0.85, 0.28, 0.34, gYaw, [0.14, 0.54, 1.0], [5, 1.65]);
    // 保卫室正面发光「校园警务室 · 保卫处」招牌 + 玻璃窗遮阳檐 + 空调外机
    if (signage) {
      const [gsx, gsz] = gPt(-3.75, -21.5);
      signage.addSignQuad(gsx, gdY + 3.15, gsz, 4.8, 0.96, -axX, -axZ, 'guard_sign', 0.52);
    }
    const [awX, awZ] = gPt(-3.78, -21.5);
    addBox(verts, awX, gdY + 2.45, awZ, 4.2, 0.14, 0.72, gYaw, [0.22, 0.34, 0.52], [0, 0]);
    const [acX, acZ] = gPt(-1.0, -25.45);
    addBox(verts, acX, gdY + 1.85, acZ, 0.38, 0.62, 0.84, gYaw, [0.86, 0.87, 0.88], [0, 0]);
    addTerrainDiscDecal(lightVerts, gdX - axX * 3.8, gdZ - axZ * 3.8, 0.22, 7.0, [0.52, 0.74, 1.0, 0.38], [0.35, 0.55, 0.95, 0.0], 10);
    addSolidBoxCollider(gdX, gdZ, 7.8, 5.4, gYaw, '保卫室', true, gdY, gdY + 4.0);

    // 心形双弧对称沥青车行环道（左右对称外弯，北从 heartFork 无缝分叉、南无缝汇入吉美穿楼隧道北口 [-378,-56]！）
    const leftArc = [heartFork], rightArc = [heartFork];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      const d = 14 + t * 66;
      const bulge = Math.sin(t * Math.PI) * 18.5;
      leftArc.push(jPt(d, -(5.5 + bulge)));
      rightArc.push(jPt(d, 5.5 + bulge));
    }
    leftArc.push([-381.0, -60.5]);
    rightArc.push([-381.0, -60.5]);
    buildRoadPolyline(leftArc, 2.6, 'asphalt', false, false, { pinStart: true, pinEnd: true, ramp: true });
    buildRoadPolyline(rightArc, 2.6, 'asphalt', false, false, { pinStart: true, pinEnd: true, ramp: true });

    // （二号校门北侧林荫花园石板汀步路已移至全校道路 finalizeRoads 定稿后顺坡贴草精准铺设，既完全贴平草地不起高墙，又 100% 不被草坡吞没！）
    // 心形环道入口中央迎宾花坛 + 旧校门标志性「吉海」灰岩景石（用户确认：新校门为吉山、旧校门为吉海！）
    const [jhX, jhZ] = jPt(14.5, 0);
    const jhY = H(jhX, jhZ) + 0.32;
    addBox(verts, jhX, jhY - 0.8, jhZ, 6.4, 1.15, 4.2, gYaw, [0.76, 0.74, 0.69], [6, 0]);
    addBox(verts, jhX, jhY + 0.30, jhZ, 5.6, 0.24, 3.4, gYaw, [0.20, 0.46, 0.17], [0, 0]);
    // 阶梯收窄自然灰岩景石 + 鲜红「吉 海」刻字
    addBox(verts, jhX, jhY + 0.48, jhZ, 4.2, 0.92, 1.55, gYaw, [0.64, 0.63, 0.60], [6, 0]);
    addBox(verts, jhX, jhY + 1.38, jhZ, 3.4, 0.86, 1.32, gYaw, [0.72, 0.71, 0.68], [6, 0]);
    addBox(verts, jhX, jhY + 2.20, jhZ, 2.2, 0.46, 1.02, gYaw, [0.68, 0.67, 0.64], [6, 0]);
    addSolidBoxCollider(jhX, jhZ, 6.2, 4.0, gYaw, '吉海景石');
    if (signage) {
      signage.addSignQuad(jhX - axX * 0.80, jhY + 1.52, jhZ - axZ * 0.80, 3.1, 1.42, -axX, -axZ, 'stone_jihai', 0.22);
    }
    for (const sLat of [-2.4, 2.4]) {
      const [fx, fz] = jPt(14.5, sLat);
      addShrubCluster(fx, jhY + 0.56, fz, 0.78, [0.64, 0.16, 0.34], [0.86, 0.28, 0.48]);
    }
    addTerrainDiscDecal(lightVerts, jhX - axX * 1.4, jhZ - axZ * 1.4, 0.24, 7.0, [1.0, 0.84, 0.48, 0.48], [1.0, 0.70, 0.32, 0.0], 10);

    // 心形环道中央可步行石板阶梯（左右两侧为阶梯花坛 + 大王椰子 + 夜间白色圆球草坪灯 + 观景长椅与校园导览牌！）
    const jmY0 = H(...jPt(18, 0)) + 0.36, jmY1 = H(...jPt(76, 0)) + 0.36;
    for (let i = 0; i < 20; i++) {
      const t = i / 19;
      const d = 18 + t * 58;
      const [sx, sz] = jPt(d, 0);
      const sy = Math.max(jmY0 + (jmY1 - jmY0) * t, H(sx, sz) + 0.34);
      addBox(verts, sx, sy - 0.5, sz, 4.6, 0.54, 3.2, gYaw, [0.79, 0.75, 0.68], [0, 0]);
    }
    addWalkRamp(...jPt(18, 0), jmY0 + 0.04, ...jPt(76, 0), jmY1 + 0.04, 2.4);
    for (let d = 22; d <= 72; d += 10.0) {
      for (const side of [-1, 1]) {
        const [cx, cz] = jPt(d, side * 4.4);
        const cy = H(cx, cz) + 0.28;
        addBox(verts, cx, cy - 0.4, cz, 3.6, 0.72, 6.2, gYaw, [0.76, 0.73, 0.66], [0, 0]);
        addBox(verts, cx, cy + 0.30, cz, 3.0, 0.25, 5.2, gYaw, [0.22, 0.50, 0.19], [0, 0]);
        addShrubCluster(cx, cy + 0.52, cz, 0.95, [0.14, 0.38, 0.13], [0.24, 0.52, 0.18]);
        // 阶梯旁白色圆球庭院草坪灯（夜晚沿心形中轴一路亮起暖灯！）
        const [glx, glz] = jPt(d, side * 2.55);
        const gly = H(glx, glz) + 0.32;
        addBox(verts, glx, gly - 0.2, glz, 0.14, 0.95, 0.14, gYaw, frameDark, [0, 0]);
        addBox(verts, glx, gly + 0.75, glz, 0.34, 0.34, 0.34, 0, [1.0, 0.95, 0.80], [5, 1.35]);
        if (d % 20 === 2) {
          addTerrainDiscDecal(lightVerts, glx, glz, 0.20, 6.0, [1.0, 0.86, 0.52, 0.40], [1.0, 0.74, 0.36, 0.0], 8);
        }
      }
      const [plx, plz] = jPt(d, -13.5), [prx, prz] = jPt(d, 13.5);
      if (!inAnyBuilding(plx, plz, 2.2)) addPalmGeom(plx, plz, 0.92);
      if (!inAnyBuilding(prx, prz, 2.2)) addPalmGeom(prx, prz, 0.92);
    }
    // 心形广场中段观景木质长椅 + 「吉美综合楼 · 迎宾广场」校园导览牌
    for (const side of [-1, 1]) {
      const [bx, bz] = jPt(46, side * 7.6);
      addBench(bx, bz, gYaw + (side > 0 ? Math.PI : 0));
    }
    const [gdSignX, gdSignZ] = jPt(32, -7.2);
    const gdSignY = H(gdSignX, gdSignZ);
    addBox(verts, gdSignX, gdSignY - 0.3, gdSignZ, 2.4, 2.3, 0.18, gYaw, [0.16, 0.26, 0.42], [0, 0]);
    if (signage) {
      signage.addSignQuad(gdSignX - axX * 0.12, gdSignY + 1.35, gdSignZ - axZ * 0.12, 2.25, 0.88, -axX, -axZ, 'jimei_welcome', 0.35);
    }
  })();

  // 4b. 蓝顶「菜鸟驿站 · 校园快递服务中心」+ 大件快递货架/包裹堆/智能快递柜/快递三轮车 + 大停车场 + 西侧快递门岗
  (function buildCainiaoAndWestParking() {
    const cx = -482, cz = -80, yaw = -0.52;
    const ca = Math.cos(yaw), sa = Math.sin(yaw);
    const toW = (lx, lz) => [cx + lx * ca - lz * sa, cz + lx * sa + lz * ca];
    const baseY = H(cx, cz);
    const nx = -sa, nz = ca;
    // 蓝顶主快递大厅 + 副棚（航拍图 #3 右上标志性天蓝彩钢瓦屋顶！）
    const wallCol = [0.92, 0.93, 0.95], roofBlue = [0.10, 0.56, 0.88], steelCol = [0.24, 0.32, 0.42];
    const [m1x, m1z] = toW(0, -8);
    addBox(verts, m1x, baseY - 0.8, m1z, 22.0, 5.2, 8.8, yaw, wallCol, [1, 1]);
    addBox(verts, m1x, baseY + 4.4, m1z, 23.0, 0.55, 9.6, yaw, roofBlue, [0, 0]);
    addBox(verts, m1x, baseY + 4.95, m1z, 22.2, 0.45, 5.2, yaw, [0.16, 0.64, 0.94], [0, 0]);
    // 门前挑出雨棚 + 檐下暖白照明灯带（夜间把驿站门口照得透亮！）
    const [awX, awZ] = toW(0, -3.15);
    addBox(verts, awX, baseY + 3.25, awZ, 20.4, 0.14, 1.35, yaw, roofBlue, [0, 0]);
    addBox(verts, awX, baseY + 3.16, awZ, 18.0, 0.08, 0.22, yaw, [1.0, 0.96, 0.86], [5, 1.45]);
    addTerrainDiscDecal(lightVerts, awX, awZ, 0.22, 12.0, [0.96, 0.94, 0.84, 0.52], [0.85, 0.90, 1.0, 0.0], 12);
    // 门前 2 台菜鸟自助扫码出库高拍仪台（紧贴大厅墙根，绝不占主路）
    for (const sLx of [-4.2, 4.2]) {
      const [kx, kz] = toW(sLx, -3.25);
      addBox(verts, kx, baseY - 0.2, kz, 1.25, 1.05, 0.72, yaw, [0.12, 0.48, 0.88], [0, 0]);
      addBox(verts, kx, baseY + 0.85, kz, 1.32, 0.07, 0.78, yaw, [0.95, 0.96, 0.98], [0, 0]);
      addBox(verts, kx, baseY + 0.92, kz, 0.12, 0.85, 0.12, yaw, steelCol, [0, 0]);
      addBox(verts, kx, baseY + 1.72, kz, 0.36, 0.08, 0.32, yaw, [1.0, 0.98, 0.90], [5, 1.3]);
      // 扫码台上的牛皮纸待出库包裹
      addBox(verts, kx + ca * 0.25, baseY + 0.92, kz + sa * 0.25, 0.36, 0.26, 0.30, yaw + 0.2, [0.76, 0.58, 0.36], [0, 0]);
    }
    // 主大厅东端外侧：蓝黄「智能快递柜（菜鸟柜/丰巢）」+ 发光触控屏
    const [lkX, lkZ] = toW(11.65, -8.0);
    const lkY = H(lkX, lkZ);
    addBox(verts, lkX, lkY - 0.5, lkZ, 1.15, 2.65, 5.4, yaw, [0.10, 0.46, 0.86], [0, 0]);
    addBox(verts, lkX, lkY + 2.15, lkZ, 1.45, 0.16, 5.7, yaw, [0.94, 0.74, 0.16], [0, 0]);
    if (signage) {
      signage.addSignQuad(lkX + ca * 0.62, lkY + 1.18, lkZ + sa * 0.62, 4.8, 1.95, ca, sa, 'cainiao_locker', 0.45);
    }
    // 主大厅西端外侧：3 层蓝色金属大件快递货架 + 错落牛皮纸快递箱堆 + 蓝色拉货手推车
    const boxCols = [[0.78, 0.60, 0.38], [0.70, 0.52, 0.32], [0.84, 0.68, 0.46], [0.92, 0.90, 0.86]];
    for (let r = 0; r < 2; r++) {
      const [rx, rz] = toW(-12.4 - r * 1.9, -8.0);
      const ry = H(rx, rz);
      // 金属货架立柱与 3 层隔板
      for (const zOff of [-2.4, 0, 2.4]) {
        const [px, pz] = toW(-12.4 - r * 1.9, -8.0 + zOff);
        addBox(verts, px, ry - 0.4, pz, 0.95, 2.45, 0.10, yaw, steelCol, [0, 0]);
      }
      for (const shH of [0.22, 1.05, 1.85]) {
        addBox(verts, rx, ry + shH, rz, 0.95, 0.06, 5.0, yaw, [0.16, 0.52, 0.86], [0, 0]);
        for (let b = -2; b <= 2; b++) {
          const [bx, bz] = toW(-12.4 - r * 1.9, -8.0 + b * 0.92);
          const bw = 0.55 + ((b + r + 5) % 3) * 0.10;
          const bh = 0.34 + ((b * 2 + r + 7) % 3) * 0.12;
          addBox(verts, bx, ry + shH + 0.06, bz, bw, bh, 0.62, yaw + ((b % 2) * 0.12), boxCols[(b + r + 6) % boxCols.length], [0, 0]);
        }
      }
    }
    // 蓝色平板手推车 + 纸箱堆
    const [ctX, ctZ] = toW(-12.2, -4.4);
    const ctY = H(ctX, ctZ);
    addBox(verts, ctX, ctY + 0.16, ctZ, 1.25, 0.09, 0.75, yaw + 0.3, [0.12, 0.50, 0.90], [0, 0]);
    addBox(verts, ctX + ca * 0.55, ctY + 0.25, ctZ + sa * 0.55, 0.08, 0.95, 0.72, yaw + 0.3, steelCol, [0, 0]);
    addBox(verts, ctX, ctY + 0.25, ctZ, 0.58, 0.42, 0.48, yaw + 0.25, boxCols[0], [0, 0]);

    addSolidBoxCollider(m1x, m1z, 22.2, 9.0, yaw, '菜鸟驿站(快递站)', true, baseY, baseY + 5.2);
    // 副快递分拣棚
    const [m2x, m2z] = toW(-2, 6);
    const b2Y = H(m2x, m2z);
    addBox(verts, m2x, b2Y - 0.8, m2z, 16.5, 4.6, 7.2, yaw, wallCol, [1, 1]);
    addBox(verts, m2x, b2Y + 3.8, m2z, 17.4, 0.50, 8.0, yaw, roofBlue, [0, 0]);
    addSolidBoxCollider(m2x, m2z, 16.8, 7.4, yaw, '快递分拣区');
    // 副分拣棚东侧空地：经典蓝白「菜鸟电动快递三轮车」+ 卸货包裹堆（绝不占主路！）
    const [trX, trZ] = toW(8.8, 6.4);
    const trY = H(trX, trZ);
    addBox(verts, trX, trY + 0.28, trZ, 1.95, 1.48, 1.25, yaw + 0.15, [0.10, 0.54, 0.92], [0, 0]); // 蓝白货厢
    addBox(verts, trX, trY + 1.22, trZ, 1.98, 0.28, 1.28, yaw + 0.15, [0.95, 0.96, 0.98], [0, 0]); // 白色条纹
    addBox(verts, trX + ca * 1.32, trY + 0.28, trZ + sa * 1.32, 0.85, 1.15, 1.05, yaw + 0.15, [0.16, 0.20, 0.26], [0, 0]); // 驾驶车头
    addBox(verts, trX + ca * 1.42, trY + 1.05, trZ + sa * 1.42, 0.25, 0.45, 0.92, yaw + 0.15, [0.68, 0.84, 0.96], [0, 0]); // 挡风玻璃
    for (const [wx, wz] of [[-0.65, -0.58], [-0.65, 0.58], [1.45, 0]]) {
      const [wlx, wlz] = toW(8.8 + wx, 6.4 + wz);
      addBox(verts, wlx, trY + 0.02, wlz, 0.42, 0.42, 0.18, yaw + 0.15, [0.10, 0.11, 0.12], [0, 0]);
    }
    // 三轮车旁待分拣牛皮纸包裹堆
    for (let p = 0; p < 5; p++) {
      const [px, pz] = toW(6.8 + (p % 2) * 0.65, 8.2 + Math.floor(p / 2) * 0.58);
      const py = H(px, pz);
      addBox(verts, px, py + 0.02, pz, 0.52, 0.36 + (p % 3) * 0.14, 0.46, yaw + p * 0.18, boxCols[p % boxCols.length], [0, 0]);
    }

    // 菜鸟驿站醒目蓝底白字 3D 门头招牌 + 自助取件区 / 寄件窗口分区牌
    if (signage) {
      signage.addSignQuad(m1x + nx * 4.55, baseY + 3.82, m1z + nz * 4.55, 11.5, 1.65, nx, nz, 'cainiao', 0.46);
      signage.addSignQuad(m1x - nx * 4.55, baseY + 3.82, m1z - nz * 4.55, 11.5, 1.65, -nx, -nz, 'cainiao', 0.46);
      const [z1x, z1z] = toW(-5.5, -3.52);
      const [z2x, z2z] = toW(5.5, -3.52);
      signage.addSignQuad(z1x, baseY + 2.68, z1z, 5.2, 0.82, nx, nz, 'cainiao_zone', 0.42);
      signage.addSignQuad(z2x, baseY + 2.68, z2z, 5.2, 0.82, nx, nz, 'cainiao_send', 0.42);
    }
    // 快递站旁大停车场 + 停放车辆（官方图「大停车场」）
    buildParkingLot(-494, -44, yaw, 9, 2, 11);
    // 西侧快递区入口保安门岗（精修：玻璃观察窗 + 红白道闸杆 + 反光锥桶）
    const kx = -498, kz = -118, ky = H(kx, kz);
    addBox(verts, kx, ky - 0.5, kz, 4.2, 3.2, 3.2, yaw, [0.90, 0.91, 0.93], [0, 0]);
    addBox(verts, kx, ky + 1.15, kz, 4.28, 1.15, 2.2, yaw, [0.16, 0.26, 0.36], [0, 0]);
    addBox(verts, kx, ky + 2.7, kz, 4.8, 0.30, 3.8, yaw, roofBlue, [0, 0]);
    addBox(verts, kx + ca * 2.5, ky - 0.2, kz + sa * 2.5, 0.38, 1.25, 0.38, yaw, steelCol, [0, 0]);
    addBox(verts, kx + ca * 4.2, ky + 0.95, kz + sa * 4.2, 3.2, 0.10, 0.08, yaw, [0.92, 0.20, 0.16], [0, 0]);
    addSolidBoxCollider(kx, kz, 4.4, 3.4, yaw, '西侧快递门岗');

    // 三岭东侧校园次要出入口门岗（官方分布图「校园次要出入口」375, -390）
    const ex = 375, ez = -390, ey = H(ex, ez);
    addBox(verts, ex, ey - 0.6, ez, 4.8, 3.4, 3.6, -0.45, [0.88, 0.85, 0.78], [0, 0]);
    addBox(verts, ex, ey + 2.8, ez, 5.6, 0.35, 4.2, -0.45, [0.34, 0.38, 0.44], [0, 0]);
    addSolidBoxCollider(ex, ez, 5.0, 3.8, -0.45, '东侧次要出入口门岗');

    // 连接一号校门(西北主门) 与 二号校门(西门) 沿友谊路全长 460m 校园实体围栏（贴在沥青路外侧，绝不横穿路面！）
    (function buildGatesPerimeterFence() {
      const fencePts = [
        [-416, -168], [-398, -186], [-342, -216], [-250, -268], [-135, -332], axPt(261.5, -40.5)
      ];
      const stone = [0.88, 0.83, 0.73];
      const plinth = [0.58, 0.55, 0.50];
      const iron = [0.18, 0.21, 0.25];
      const bayLen = 6.0;
      for (let seg = 0; seg < fencePts.length - 1; seg++) {
        const a = fencePts[seg], b = fencePts[seg + 1];
        const dx = b[0] - a[0], dz = b[1] - a[1];
        const segL = Math.hypot(dx, dz);
        if (segL < 1) continue;
        const yaw = Math.atan2(dz, dx);
        const bays = Math.max(1, Math.round(segL / bayLen));
        const stepL = segL / bays;
        for (let k = 0; k < bays; k++) {
          const t0 = k / bays, t1 = (k + 1) / bays, tm = (t0 + t1) * 0.5;
          const x0 = a[0] + dx * t0, z0 = a[1] + dz * t0;
          const xm = a[0] + dx * tm, zm = a[1] + dz * tm;
          const y0 = H(x0, z0), ym = H(xm, zm);
          // 底部石砌矮墙 + 压顶石
          addBox(verts, xm, ym - 0.65, zm, stepL + 0.15, 1.45, 0.44, yaw, plinth, [6, 0]);
          addBox(verts, xm, ym + 0.80, zm, stepL + 0.12, 0.14, 0.52, yaw, stone, [0, 0]);
          // 暖砂岩围栏方柱 + 柱顶帽
          addBox(verts, x0, y0 - 0.65, z0, 0.56, 3.05, 0.56, yaw, stone, [0, 0]);
          addBox(verts, x0, y0 + 2.40, z0, 0.68, 0.16, 0.68, yaw, stone, [0, 0]);
          // 深灰铁艺上下横杆 + 竖向栅栏条（通透可望见友谊路，同时实体防穿墙）
          addBox(verts, xm, ym + 1.06, zm, stepL - 0.45, 0.08, 0.08, yaw, iron, [0, 0]);
          addBox(verts, xm, ym + 2.22, zm, stepL - 0.45, 0.09, 0.09, yaw, iron, [0, 0]);
          const pickets = 8;
          for (let p = 1; p < pickets; p++) {
            const tp = t0 + (t1 - t0) * (p / pickets);
            const px = a[0] + dx * tp, pz = a[1] + dz * tp;
            const py = H(px, pz);
            addBox(verts, px, py + 0.94, pz, 0.06, 1.32, 0.06, yaw, iron, [0, 0]);
          }
        }
        // 整段围栏注册实体防穿墙碰撞体
        const mx = (a[0] + b[0]) * 0.5, mz = (a[1] + b[1]) * 0.5;
        addSolidBoxCollider(mx, mz, segL, 0.85, yaw, '校园围栏');
      }
    })();

    // 山坡中式六角观景凉亭（对照视频 00:23 日落剪影亭，建于一岭西侧观景高坡 -455, 165；真六角三层攒尖顶+深埋台基）
    const px = -455, pz = 165;
    let pavMinY = H(px, pz), pavMaxY = H(px, pz);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const cy = H(px + Math.cos(a) * 3.2, pz + Math.sin(a) * 3.2);
      if (cy < pavMinY) pavMinY = cy;
      if (cy > pavMaxY) pavMaxY = cy;
    }
    const py = pavMaxY + 0.12;
    const pavBot = pavMinY - 2.6;
    const pavWood = [0.48, 0.16, 0.12], pavTile = [0.15, 0.30, 0.27], pavStone = [0.76, 0.74, 0.70];
    // 六边形深埋石台基
    const baseR = 3.35, deckY = py + 0.38;
    for (let i = 0; i < 6; i++) {
      const a0 = (i / 6) * Math.PI * 2, a1 = ((i + 1) / 6) * Math.PI * 2;
      const x0 = px + Math.cos(a0) * baseR, z0 = pz + Math.sin(a0) * baseR;
      const x1 = px + Math.cos(a1) * baseR, z1 = pz + Math.sin(a1) * baseR;
      const nx = Math.cos((a0 + a1) * 0.5), nz = Math.sin((a0 + a1) * 0.5);
      tri(verts, [px, deckY, pz], [x1, deckY, z1], [x0, deckY, z0], [0, 1, 0], pavStone, pavStone, pavStone, [0, 0], [0, 0], [0, 0], [8, 0]);
      quad(verts, [x1, pavBot, z1], [x0, pavBot, z0], [x0, deckY, z0], [x1, deckY, z1], [nx, 0, nz], [0.64, 0.62, 0.58], [6, 0]);
    }
    addWalkDeck(px, pz, 6.2, 6.2, 0, deckY + 0.02);
    // 6 根朱红凉亭立柱 + 檐枋
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      addBox(verts, px + Math.cos(a) * 2.45, deckY - 0.05, pz + Math.sin(a) * 2.45, 0.24, 3.25, 0.24, a, pavWood, [0, 0]);
    }
    // 真六角三层攒尖黛瓦亭顶 + 金色宝顶
    const tiers = [
      { rBot: 4.15, rTop: 2.65, y0: deckY + 3.10, y1: deckY + 3.92 },
      { rBot: 2.85, rTop: 1.45, y0: deckY + 3.85, y1: deckY + 4.62 },
      { rBot: 1.55, rTop: 0.16, y0: deckY + 4.56, y1: deckY + 5.38 }
    ];
    for (const tr of tiers) {
      for (let i = 0; i < 6; i++) {
        const a0 = (i / 6) * Math.PI * 2, a1 = ((i + 1) / 6) * Math.PI * 2;
        const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
        const nx = Math.cos((a0 + a1) * 0.5), nz = Math.sin((a0 + a1) * 0.5);
        quad(verts,
          [px + c0 * tr.rBot, tr.y0, pz + s0 * tr.rBot],
          [px + c1 * tr.rBot, tr.y0, pz + s1 * tr.rBot],
          [px + c1 * tr.rTop, tr.y1, pz + s1 * tr.rTop],
          [px + c0 * tr.rTop, tr.y1, pz + s0 * tr.rTop],
          [nx * 0.65, 0.76, nz * 0.65], pavTile, [0, 0]);
      }
    }
    addBox(verts, px, deckY + 5.32, pz, 0.36, 0.62, 0.36, 0.3, [0.96, 0.80, 0.36], [5, 0.95]);
  })();

  // 4c. 吉美(综合楼) 底层架空穿楼隧道（对照实拍图：井字混凝土顶梁 + 暖色吸顶灯 + 两侧砂岩贴砖矮墙/黑铁护栏/方柱/圆球灯 + 黄黑减速带 + 穿楼直通沥青路！）
  (function buildJimeiUnderpassTunnel() {
    const jm = findB('吉美');
    const pNW = [-366.05, -38.05], pSE = [-347.58, -9.26];
    const dx = pSE[0] - pNW[0], dz = pSE[1] - pNW[1];
    const tLen = Math.hypot(dx, dz);
    const ux = dx / tLen, uz = dz / tLen; // 沿隧道轴线向东南 (+0.540, +0.842)
    const rx = -uz, rz = ux;              // 隧道横向右侧
    const tYaw = Math.atan2(rz, rx);
    const tPt = (along, lat) => [pNW[0] + ux * along + rx * lat, pNW[1] + uz * along + rz * lat];

    // 铺设穿过吉美底层隧道直连心形环道与 1 号食堂的平整沥青路（北口干净衔接交叉广场，零叠面蹭色！）
    buildRoadPolyline([
      [-375.5, -52.2], [-366, -38], [-357, -23.5], [-348, -9], [-332, 16], [-318, 36]
    ], 4.2, 'asphalt', false, false, { pinStart: true });

    const ceilY = jm ? (jm.baseY + 6.0) : (walkHeightAt(-357, -23.5) + 5.8);
    const stone = [0.89, 0.83, 0.74], beamCol = [0.78, 0.74, 0.67], iron = [0.16, 0.19, 0.23];
    const [midX, midZ] = tPt(tLen * 0.5, 0);
    // 隧道混凝土实心顶板 + 7 道井字横梁 + 纵梁 + 14 盏暖白吸顶灯
    addBox(verts, midX, ceilY, midZ, 14.4, 0.42, tLen + 1.2, tYaw, beamCol, [0, 0]);
    for (let k = 0; k <= 6; k++) {
      const a = (k / 6) * tLen;
      const [bx, bz] = tPt(a, 0);
      addBox(verts, bx, ceilY - 0.55, bz, 14.2, 0.56, 0.48, tYaw, stone, [0, 0]);
      if (k < 6) {
        const aM = ((k + 0.5) / 6) * tLen;
        for (const lat of [-3.2, 3.2]) {
          const [lx, lz] = tPt(aM, lat);
          addBox(verts, lx, ceilY - 0.12, lz, 0.65, 0.10, 0.65, tYaw, [1.0, 0.94, 0.76], [5, 1.45]);
        }
      }
      // 两侧结构方柱 + 暖砂岩砖贴面矮墙 + 黑色铁艺护栏 + 白色圆球栏杆灯（1:1 还原实拍图！）
      for (const side of [-1, 1]) {
        const [cx, cz] = tPt(a, side * 5.8);
        const cy = walkHeightAt(bx, bz);
        addBox(verts, cx, cy - 0.5, cz, 0.85, ceilY - cy + 0.6, 0.85, tYaw, stone, [0, 0]);
        // 洞口两端圆球灯柱
        if (k === 0 || k === 6) {
          const [gx, gz] = tPt(a + (k === 0 ? -0.8 : 0.8), side * 5.2);
          addBox(verts, gx, cy + 2.1, gz, 0.14, 1.25, 0.14, tYaw, iron, [0, 0]);
          addBox(verts, gx, cy + 3.35, gz, 0.34, 0.34, 0.34, 0, [1.0, 0.97, 0.88], [5, 1.3]);
        }
      }
    }
    // 两侧连续贴砖矮墙与黑铁护栏
    for (const side of [-1, 1]) {
      const [wx, wz] = tPt(tLen * 0.5, side * 5.4);
      const wy = walkHeightAt(midX, midZ);
      addBox(verts, wx, wy - 0.6, wz, 0.95, 2.7, tLen + 2.4, tYaw, stone, [6, 0]);
      addBox(verts, wx, wy + 2.1, wz, 0.16, 1.15, tLen + 2.0, tYaw, iron, [0, 0]);
    }
    // 隧道出入口黄黑相间橡胶减速带 + 洞口「限高 4.5m / 减速慢行」醒目黄黑提示牌
    if (signage) {
      const [tlx, tlz] = tPt(-0.35, -5.8);
      const tly = walkHeightAt(tlx, tlz);
      signage.addSignQuad(tlx - ux * 0.48, tly + 3.85, tlz - uz * 0.48, 1.25, 1.05, -ux, -uz, 'tunnel_limit', 0.35);
      const [trx, trz] = tPt(tLen + 0.35, 5.8);
      const tryY = walkHeightAt(trx, trz);
      signage.addSignQuad(trx + ux * 0.48, tryY + 3.85, trz + uz * 0.48, 1.25, 1.05, ux, uz, 'tunnel_limit', 0.35);
    }
    for (const along of [-3.5, tLen + 3.5]) {
      const [rx0, rz0] = tPt(along, 0);
      const ry0 = walkHeightAt(rx0, rz0) + 0.03;
      for (let s = -4; s <= 4; s++) {
        const [sx, sz] = tPt(along, s * 0.88);
        const sCol = (Math.abs(s) % 2 === 0) ? [0.96, 0.72, 0.10] : [0.12, 0.13, 0.15];
        addBox(verts, sx, ry0, sz, 0.84, 0.09, 0.42, tYaw, sCol, [0, 0]);
      }
    }
  })();

  // 水泥马路 1（在吉美隧道建完后顺接隧道东南口 -318,36 并锁平起点，居中穿行一岭1-3/1-6栋与1-4/1-5栋之间直达1-7栋前圆形小广场，绝不撞楼零凸起！）
  const roadConcrete1Ling = [
    [-318, 36], [-292, 98], [-272, 108], [-252, 114], [-236, 124],
    [-212, 158], [-196, 176], [-182, 198], [-160, 226]
  ];
  buildRoadPolyline(roadConcrete1Ling, 3.6, 'concrete', false, true, { pinStart: true, maxGrade: 0.14 });
  // 吉美西北墙外侧连续白色水泥道：干净止于 (-384,-59) 接入吉美北交叉口，再铺统一平齐圆盘彻底消除四路叠面蹭色！
  buildRoadPolyline([
    [-444, -18], [-434, -30], [-415, -45], [-397, -56], [-384, -59]
  ], 3.3, 'concrete', false, false, { pinStart: true, pinEnd: true, ramp: true });
  // 吉美隧道北口 (-378,-56) 统一平齐交叉路口过渡盘（高出各路端 +3.5cm，彻底根治四路交叉 Z-fighting 蹭色！）
  (function buildJimeiJunctionCover() {
    const cx = -378.2, cz = -56.4, rad = 6.4, N = 22;
    const yTop = roadHeightAt(cx, cz) + 0.035;
    const col = [0.75, 0.74, 0.70];
    for (let i = 0; i < N; i++) {
      const a0 = (i / N) * Math.PI * 2, a1 = ((i + 1) / N) * Math.PI * 2;
      const x0 = cx + Math.cos(a0) * rad, z0 = cz + Math.sin(a0) * rad;
      const x1 = cx + Math.cos(a1) * rad, z1 = cz + Math.sin(a1) * rad;
      tri(verts, [cx, yTop, cz], [x1, yTop, z1], [x0, yTop, z0], [0, 1, 0], col, col, col, [0, 0], [0, 0], [0, 0], [8, 0]);
    }
    addWalkDeck(cx, cz, rad * 1.8, rad * 1.8, 0, yTop + 0.01);
  })();

  // 5. 环山红色健身绿道（精确 1:1 沿着卫星图南山脊「白色虚影」实路铺设，紧贴山脊实体护坡绝不镂空！）
  const redMountainTrail = [
    [-474, 134], [-446, 132], [-432, 154], [-420, 182], [-410, 218], [-400, 246],
    [-374, 272], [-346, 292], [-312, 296], [-278, 298], [-240, 302], [-200, 306],
    [-160, 306], [-120, 306], [-84, 316], [-58, 322], [-30, 316], [2, 306],
    [32, 294], [54, 276], [80, 268], [110, 262], [138, 266], [162, 264],
    [186, 250], [206, 220], [224, 190], [240, 152], [254, 114], [264, 76], [272, 42]
  ];
  buildRoadPolyline(redMountainTrail, 2.2, 'redtrail', false, false);
  // 白色虚影支路：红道南脊 [32,294] 锁平起点直通光明顶石板广场 [12,256]（不再半途断在草坡里！）
  buildRoadPolyline([[32, 294], [40, 276], [28, 263], [12, 256]], 2.1, 'redtrail', false, false, { pinStart: true });
  // 西山坡公园连贯步行道（起于西山U形水泥路 [-556,102]，首尾锁平汇入环山红道 [-446,132]，彻底消除断头路！）
  buildRoadPolyline([[-556, 102], [-516, 108], [-482, 126], [-446, 132]], 2.0, 'footpath', false, false, { pinStart: true, pinEnd: true });

  /* ---------------- 完整全校路网（严格清理多余假路、冲雨沟与断路，全部路口原生齐平融合！） ---------------- */
  // A. 图书馆楼梯正下方横向沥青主道已整合进 roadAsphaltMain 主干一，停车场顺路旋转(-0.46)并微南移，彻底避让沥青主路绝不挡路！
  buildParkingLot(56, -169, -0.46, 7, 2, 19);

  // B. 图书馆后面平整水泥大道（沿图书馆东南后墙外侧 12m 平顺延伸，中间铺满 118m 齐平石板后门广场，彻底告别路墙挡门！）
  const libBackRoadPts = [[111, -83], [116, -104], [122, -122], [174, -144], [226, -168], [244, -162], [262, -156]];
  buildRoadPolyline(libBackRoadPts, 3.8, 'concrete', false, false, { pinStart: true, pinEnd: true, ramp: true });
  (function buildLibraryBackAvenue() {
    // 1) 沿图书馆东南后墙 e1 (115.0,-128.6) -> (218.7,-185.2) 全长铺设 12m 宽齐平石板后门广场，
    //    精准贴合 libBackRoadPts 路面标高，无缝直连后门门廊与左右两侧大台阶，绝无死胡同低沟！
    const w0 = [115.0, -128.6], w1 = [218.7, -185.2];
    const wdx = w1[0] - w0[0], wdz = w1[1] - w0[1];
    const wLen = Math.hypot(wdx, wdz);
    const tx = wdx / wLen, tz = wdz / wLen;     // SW -> NE (+0.878, -0.479)
    const seX = -tz, seZ = tx;                  // SE 外法线 (+0.479, +0.878)
    const backYaw = Math.atan2(tz, tx);
    const promW = 12.8;
    const nSeg = 18;
    const segL = wLen / nSeg + 0.35;
    for (let k = 0; k < nSeg; k++) {
      const f = (k + 0.5) / nSeg;
      const wx = w0[0] + wdx * f, wz = w0[1] + wdz * f;
      const cx = wx + seX * (promW * 0.5), cz = wz + seZ * (promW * 0.5);
      const rx = wx + seX * (promW + 1.2), rz = wz + seZ * (promW + 1.2);
      const yDeck = roadHeightAt(rx, rz) + 0.02;
      const botY = Math.min(yDeck - 2.5, H(wx, wz) - 2.0, H(cx, cz) - 2.0);
      addBox(verts, cx, botY, cz, segL, yDeck - botY, promW, backYaw, [0.78, 0.76, 0.71], [8, 0]);
      addWalkDeck(cx, cz, segL + 0.4, promW + 0.6, backYaw, yDeck + 0.03);
    }

    // 2) 图书馆东南后门四柱门廊（建在齐平石板广场之上，推门即是平坦后门大道，彻底敞开！）
    const bxSE = (w0[0] + w1[0]) * 0.5, bzSE = (w0[1] + w1[1]) * 0.5;
    const backY = roadHeightAt(bxSE + seX * (promW + 1.2), bzSE + seZ * (promW + 1.2)) + 0.04;
    const stone = [0.92, 0.86, 0.75];
    const bpx = bxSE + seX * 2.6, bpz = bzSE + seZ * 2.6;
    addBox(verts, bpx, backY + 4.3, bpz, 15.6, 0.74, 4.8, backYaw, stone, [0, 0]);
    addBox(verts, bpx + seX * 2.42, backY + 4.92, bpz + seZ * 2.42, 15.8, 0.14, 0.12, backYaw, [1.0, 0.86, 0.50], [7, 1.15]);
    for (const lat of [-6.4, -2.2, 2.2, 6.4]) {
      const cx = bpx + tx * lat + seX * 1.7, cz = bpz + tz * lat + seZ * 1.7;
      addBox(verts, cx, backY - 0.1, cz, 0.56, 4.5, 0.56, backYaw, stone, [0, 0]);
    }
    for (const lat of [-3.6, 0, 3.6]) {
      addBox(verts, bpx + tx * lat, backY + 4.22, bpz + tz * lat, 0.72, 0.10, 0.72, backYaw, [1.0, 0.90, 0.66], [5, 1.3]);
    }
    addBuildingDoor(bxSE, backY, bzSE, seX, seZ, backYaw, { w: 5.4, h: 3.35, canopyD: 0.5, noSteps: true });
    // 图书馆全馆仅保留前门与后门两座正大门（已移除后墙两侧多余疏散侧门）

    // 2b. 图书馆后门左右双星特色门店（一左一右对称紧贴图书馆后墙，宽敞石板广场前排外摆遮阳伞咖啡桌！）
    //     左：瑞幸咖啡 (luckin coffee, f=0.375) | 右：甜品蛋糕店 (f=0.625)
    function buildLibraryBackShop(fPos, cfg) {
      const wx = w0[0] + wdx * fPos, wz = w0[1] + wdz * fPos;
      const yBase = roadHeightAt(wx + seX * (promW + 1.2), wz + seZ * (promW + 1.2)) + 0.04;
      const shopW = 10.4, shopD = 3.8, shopH = 3.95;
      const cx = wx + seX * (shopD * 0.5 + 0.15);
      const cz = wz + seZ * (shopD * 0.5 + 0.15);
      // 紧贴石板广场的实体店体 + 深色压脚踢脚线 + 顶部檐口
      addBox(verts, cx, yBase - 0.5, cz, shopW + 0.16, 0.72, shopD + 0.16, backYaw, cfg.trimCol, [0, 0]);
      addBox(verts, cx, yBase + 0.22, cz, shopW, shopH - 0.22, shopD, backYaw, cfg.wallCol, [0, 0]);
      addBox(verts, cx, yBase + shopH, cz, shopW + 0.36, 0.28, shopD + 0.36, backYaw, cfg.roofCol, [0, 0]);
      // 朝后门大道的明亮落地玻璃橱窗 + 柜台窗台 + 竖向金属门框 + 温暖室内灯光
      const fx = cx + seX * (shopD * 0.5 + 0.04), fz = cz + seZ * (shopD * 0.5 + 0.04);
      addBox(verts, fx, yBase + 0.22, fz, shopW - 0.8, 0.76, 0.20, backYaw, cfg.sillCol, [0, 0]);
      addBox(verts, fx, yBase + 0.98, fz, shopW - 1.0, 1.72, 0.14, backYaw, cfg.glassGlow, [5, 0.86]);
      for (const mLat of [-4.5, -1.5, 1.5, 4.5]) {
        addBox(verts, fx + tx * mLat, yBase + 0.22, fz + tz * mLat, 0.16, 2.52, 0.24, backYaw, cfg.trimCol, [0, 0]);
      }
      // 彩色招牌门头灯箱 + 顶部暖金 LED 轮廓灯带 + 高精品牌招牌
      const bx = cx + seX * (shopD * 0.5 + 0.22), bz = cz + seZ * (shopD * 0.5 + 0.22);
      addBox(verts, bx, yBase + 2.74, bz, shopW + 0.18, 1.24, 0.42, backYaw, cfg.accentCol, [0, 0]);
      addBox(verts, bx, yBase + 3.98, bz, shopW + 0.26, 0.11, 0.48, backYaw, [1.0, 0.93, 0.70], [7, 1.3]);
      if (signage) {
        signage.addSignQuad(bx + seX * 0.25, yBase + 3.36, bz + seZ * 0.25, shopW - 0.18, 1.12, seX, seZ, cfg.signId, 0.92);
      }
      // 门前时尚遮阳雨棚（蛋糕店带粉白条纹，瑞幸为深蓝极简雨棚）
      const awX = cx + seX * (shopD * 0.5 + 0.88), awZ = cz + seZ * (shopD * 0.5 + 0.88);
      if (cfg.stripedAwning) {
        const nStr = 8;
        const sw = (shopW + 0.1) / nStr;
        for (let i = 0; i < nStr; i++) {
          const off = (i - (nStr - 1) * 0.5) * sw;
          const sCol = (i % 2 === 0) ? cfg.accentCol : [0.98, 0.95, 0.92];
          addBox(verts, awX + tx * off, yBase + 2.58, awZ + tz * off, sw + 0.02, 0.14, 1.45, backYaw, sCol, [0, 0]);
        }
      } else {
        addBox(verts, awX, yBase + 2.58, awZ, shopW + 0.12, 0.14, 1.45, backYaw, cfg.accentCol, [0, 0]);
      }
      // 门前石板广场 2 组精致外摆遮阳伞咖啡/甜品小桌椅（留足中间通行宽道！）
      for (const tLat of [-2.8, 2.8]) {
        const tbx = cx + tx * tLat + seX * (shopD * 0.5 + 2.45);
        const tbz = cz + tz * tLat + seZ * (shopD * 0.5 + 2.45);
        // 桌柱 + 桌面 + 遮阳伞杆 + 伞面 + 两侧座椅
        addBox(verts, tbx, yBase, tbz, 0.14, 0.74, 0.14, backYaw, [0.24, 0.26, 0.30], [0, 0]);
        addBox(verts, tbx, yBase + 0.74, tbz, 1.16, 0.08, 1.16, backYaw, [0.95, 0.92, 0.86], [0, 0]);
        addBox(verts, tbx, yBase + 0.82, tbz, 0.08, 1.56, 0.08, backYaw, [0.32, 0.34, 0.38], [0, 0]);
        addBox(verts, tbx, yBase + 2.34, tbz, 2.05, 0.16, 2.05, backYaw + 0.35, cfg.umbrellaCol, [0, 0]);
        addBox(verts, tbx, yBase + 2.50, tbz, 1.25, 0.14, 1.25, backYaw + 0.35, cfg.umbrellaCol, [0, 0]);
        for (const cSide of [-0.95, 0.95]) {
          addBox(verts, tbx + tx * cSide, yBase, tbz + tz * cSide, 0.44, 0.46, 0.44, backYaw, cfg.chairCol, [0, 0]);
        }
      }
      addTerrainDiscDecal(lightVerts, cx + seX * 4.2, cz + seZ * 4.2, 0.26, 9.5, cfg.glowCol, [cfg.glowCol[0], cfg.glowCol[1], cfg.glowCol[2], 0.0], 12);
      addSolidBoxCollider(cx, cz, shopW + 0.2, shopD + 0.2, backYaw, cfg.name, true, yBase, yBase + shopH + 0.4);
    }

    // 图书馆后门左侧：瑞幸咖啡（标志性克莱因深蓝门头 + 蓝伞外摆区）
    buildLibraryBackShop(0.375, {
      name: '瑞幸咖啡', signId: 'lib_luckin',
      wallCol: [0.94, 0.96, 0.98], roofCol: [0.06, 0.16, 0.42],
      accentCol: [0.04, 0.15, 0.44], trimCol: [0.08, 0.20, 0.50],
      sillCol: [0.12, 0.22, 0.46], glassGlow: [1.0, 0.94, 0.82],
      umbrellaCol: [0.08, 0.24, 0.58], chairCol: [0.18, 0.28, 0.48],
      glowCol: [0.74, 0.86, 1.0, 0.34], stripedAwning: false
    });
    // 图书馆后门右侧：甜品蛋糕店（温柔奶油粉金烘焙屋 + 粉白条纹雨棚 + 甜品外摆区）
    buildLibraryBackShop(0.625, {
      name: '甜品蛋糕店', signId: 'lib_bakery',
      wallCol: [0.98, 0.94, 0.90], roofCol: [0.84, 0.44, 0.56],
      accentCol: [0.88, 0.42, 0.56], trimCol: [0.76, 0.36, 0.48],
      sillCol: [0.95, 0.84, 0.76], glassGlow: [1.0, 0.93, 0.80],
      umbrellaCol: [0.94, 0.56, 0.68], chairCol: [0.88, 0.66, 0.58],
      glowCol: [1.0, 0.82, 0.72, 0.38], stripedAwning: true
    });

    const whitePaint = [0.94, 0.95, 0.94];
    const barkCol = [0.36, 0.28, 0.22];
    const ivyCol = [0.14, 0.36, 0.13];
    const flowerCol = [0.86, 0.24, 0.44];
    const wallCol = [0.54, 0.52, 0.48];
    // 沿紧贴图书馆后门的主段布设绿藤矮墙、粉红花带与涂白树干行道树（路口前提前收尾，绝不挡路口！）
    for (let seg = 2; seg < libBackRoadPts.length - 2; seg++) {
      const a = libBackRoadPts[seg], b = libBackRoadPts[seg + 1];
      const dx = b[0] - a[0], dz = b[1] - a[1];
      const segL = Math.hypot(dx, dz);
      const yaw = Math.atan2(dz, dx);
      // 道路东南侧（靠山一侧）法线：dx>0, dz<0 -> (-dz, dx) 指向东南山坡！
      const ux = -dz / segL, uz = dx / segL;
      const steps = Math.max(2, Math.round(segL / 9.5));
      for (let k = 0; k < steps; k++) {
        const t = (k + 0.5) / steps;
        const bx = a[0] + dx * t + ux * 5.8;
        const bz = a[1] + dz * t + uz * 5.8;
        const by = walkHeightAt(a[0] + dx * t, a[1] + dz * t);
        addBox(verts, bx + ux * 1.4, by - 0.3, bz + uz * 1.4, segL / steps + 0.3, 2.4, 0.55, yaw, wallCol, [6, 0]);
        addBox(verts, bx + ux * 1.05, by + 0.4, bz + uz * 1.05, segL / steps + 0.2, 1.9, 0.22, yaw, ivyCol, [0, 0]);
        addShrubCluster(bx + ux * 0.5, by + 0.35, bz + uz * 0.5, 0.72, flowerCol, [0.94, 0.42, 0.58]);
        addBox(verts, bx - ux * 0.6, by, bz - uz * 0.6, 0.28, 1.45, 0.28, yaw, whitePaint, [0, 0]);
        addBox(verts, bx - ux * 0.6, by + 1.45, bz - uz * 0.6, 0.22, 3.2, 0.22, yaw, barkCol, [0, 0]);
        addShrubCluster(bx - ux * 0.6, by + 4.9, bz - uz * 0.6, 2.35, [0.16, 0.42, 0.14], [0.28, 0.56, 0.20]);
      }
    }
  })();

  // B2. 图书馆左右两侧实景步行大台阶（严格按用户红色箭头指示：
  //     左侧/西南侧：沿吉星墙外从前路一路向上连通图书馆后路 + 中段连接停车场支梯；
  //     右侧/东北侧：仅前段一边向上台阶 -> 中段平直走道 -> 末端平缓汇入图书馆后路！）
  (function buildLibrarySideStairs() {
    const stepCol = [0.82, 0.79, 0.73];
    const sideCol = [0.68, 0.65, 0.59];
    const railCol = [0.20, 0.23, 0.27];

    function buildStairFlight(p0, y0, p1, y1, width, withParapet) {
      const dx = p1[0] - p0[0], dz = p1[1] - p0[1];
      const len = Math.hypot(dx, dz);
      if (len < 1.0) return;
      const ux = dx / len, uz = dz / len;
      const rx = -uz, rz = ux;
      const yaw = Math.atan2(dz, dx);
      const dy = y1 - y0;
      // 先沿楼梯走廊削平下方草坡，彻底杜绝山坡绿草吞没台阶与扶手！
      if (terrain.carveRoad) {
        const cN = Math.max(4, Math.ceil(len / 3.0));
        const cPts = [], cYs = [];
        for (let k = 0; k <= cN; k++) {
          const f = k / cN;
          cPts.push([p0[0] + dx * f, p0[1] + dz * f]);
          cYs.push(y0 + dy * f - 0.38);
        }
        terrain.carveRoad(cPts, cYs, width * 0.68);
      }
      const nSteps = Math.max(4, Math.round(Math.max(len / 0.85, Math.abs(dy) / 0.24)));
      const treadL = (len / nSteps) + 0.14;
      for (let i = 0; i < nSteps; i++) {
        const t = (i + 0.5) / nSteps;
        const sx = p0[0] + dx * t, sz = p0[1] + dz * t;
        const sy = Math.max(y0 + dy * t, H(sx, sz) + 0.24);
        const baseD = Math.max(2.8, sy - H(sx, sz) + 1.8);
        addBox(verts, sx, sy - baseD, sz, treadL, baseD, width, yaw, stepCol, [0, 0]);
        if (withParapet) {
          for (const side of [-1, 1]) {
            const px = sx + rx * side * (width * 0.5 + 0.20);
            const pz = sz + rz * side * (width * 0.5 + 0.20);
            addBox(verts, px, sy - 0.8, pz, treadL + 0.08, 1.48, 0.36, yaw, sideCol, [6, 0]);
            if (i % 4 === 0) {
              addBox(verts, px, sy + 0.66, pz, 0.10, 0.42, 0.10, yaw, railCol, [0, 0]);
            }
          }
        }
      }
      addWalkRamp(p0[0], p0[1], y0 + 0.04, p1[0], p1[1], y1 + 0.04, width * 0.5, false);
    }

    function buildFlatLanding(p0, p1, y0, y1, width) {
      const dx = p1[0] - p0[0], dz = p1[1] - p0[1];
      const len = Math.hypot(dx, dz);
      if (len < 0.5) return;
      if (terrain.carveRoad) {
        const cN = Math.max(3, Math.ceil(len / 3.0));
        const cPts = [], cYs = [];
        for (let k = 0; k <= cN; k++) {
          const f = k / cN;
          cPts.push([p0[0] + dx * f, p0[1] + dz * f]);
          cYs.push(y0 + (y1 - y0) * f - 0.38);
        }
        terrain.carveRoad(cPts, cYs, width * 0.68);
      }
      const yaw = Math.atan2(dz, dx);
      const segs = Math.max(2, Math.round(len / 4.0));
      const segL = (len / segs) + 0.25;
      for (let i = 0; i < segs; i++) {
        const t = (i + 0.5) / segs;
        const sx = p0[0] + dx * t, sz = p0[1] + dz * t;
        const sy = Math.max(y0 + (y1 - y0) * t, H(sx, sz) + 0.24);
        const baseD = Math.max(2.6, sy - H(sx, sz) + 1.6);
        addBox(verts, sx, sy - baseD, sz, segL, baseD, width, yaw, stepCol, [0, 0]);
      }
      addWalkRamp(p0[0], p0[1], y0 + 0.04, p1[0], p1[1], y1 + 0.04, width * 0.5, false);
    }

    // 1) 西南侧（吉星左侧，面向运动场）：前主道 -> 沿墙上行大台阶 -> 汇入图书馆后路 + 中段停车场支梯
    const swBot = [69.5, -196.5];
    const swMid = [90.5, -159.5];
    const swTop = [109.5, -126.0];
    const swJoin = [120.0, -120.5];
    const ySwBot = roadHeightAt(swBot[0], swBot[1]);
    const ySwTop = roadHeightAt(swJoin[0], swJoin[1]);
    const ySwMid = Math.max((ySwBot + ySwTop) * 0.52, H(swMid[0], swMid[1]) + 0.25);
    // 主梯两段 + 顶平台直连图书馆后路
    buildStairFlight(swBot, ySwBot, swMid, ySwMid, 4.4, true);
    buildStairFlight(swMid, ySwMid, swTop, ySwTop, 4.4, true);
    buildFlatLanding(swTop, swJoin, ySwTop, ySwTop, 4.6);
    addWalkDeck(swMid[0], swMid[1], 5.6, 5.6, 0, ySwMid + 0.05);
    addBox(verts, swMid[0], ySwMid - 2.6, swMid[1], 5.4, 2.6, 5.4, 0, stepCol, [0, 0]);
    // 停车场侧斜向上支梯（对应下方红色弯箭头：从较低平台斜上汇入主梯中段！）
    const swPark = [75.5, -168.0];
    const ySwPark = H(swPark[0], swPark[1]) + 0.35;
    buildStairFlight(swPark, ySwPark, swMid, ySwMid, 3.4, true);

    // 2) 东北侧（吉星右侧，面向3号食堂）：仅前段一边向上台阶 -> 中段平直走道 -> 末端平缓汇入图书馆后路！
    const neBot = [184.5, -258.5];
    const neClimbEnd = [205.5, -221.5];
    const neFlatEnd = [223.5, -189.0];
    const neJoin = [235.5, -161.0];
    const yNeBot = roadHeightAt(neBot[0], neBot[1]);
    const yNeJoin = roadHeightAt(neJoin[0], neJoin[1]);
    const yNeFlat = Math.max(H(neClimbEnd[0], neClimbEnd[1]) + 0.65, yNeBot + 5.8);
    // 前段单向向上楼梯
    buildStairFlight(neBot, yNeBot, neClimbEnd, yNeFlat, 4.4, true);
    // 中段平直步行道
    buildFlatLanding(neClimbEnd, neFlatEnd, yNeFlat, yNeFlat, 4.4);
    // 末端平缓顺接汇入图书馆后路
    buildFlatLanding(neFlatEnd, neJoin, yNeFlat, yNeJoin, 4.4);
  })();

  // C. 吉贤西南与吉智东侧保留原始开放草坪与广场（已拆除多余绕楼沥青路）

  // D. 一岭宿舍区内部支路（止于宿舍楼前，彻底拆除冲雨山谷假路与红道下方重复白路！）
  buildRoadPolyline([[-292, 98], [-318, 125], [-330, 172], [-326, 205]], 3.1, 'concrete', false, false, { pinStart: true, maxGrade: 0.14 });
  buildRoadPolyline([[-292, 98], [-246, 94], [-212, 74], [-172, 108], [-155, 168]], 3.1, 'concrete', false, false, { pinStart: true, maxGrade: 0.14 });
  // 一岭红圈实位「一岭天猫校园超市」（正门面向一岭宿舍楼与楼前道路，配齐平石板小广场 + 移出道路绝不挡路的一岭配套房！）
  (function buildYilingTmallSupermarket() {
    const tx = -253.0, tz = 103.5, tYaw = Math.PI - 0.28;
    const ca = Math.cos(tYaw), sa = Math.sin(tYaw);
    const toW = (lx, lz) => [tx + lx * ca - lz * sa, tz + lx * sa + lz * ca];
    const fx = sa, fz = -ca; // 正门朝向东南/南侧一岭宿舍区（面对一岭四栋与三栋！）
    const ty = Math.max(H(tx, tz), H(...toW(-6.0, -2.9)), H(...toW(6.0, -2.9)), H(...toW(0, 2.9))) + 0.12;
    const tW = 12.0, tD = 5.8, tH = 4.2;
    // 红圈所在中心浅灰水泥小广场地坪（紧凑规整不压路）+ 深埋石砌台基
    addBox(verts, tx, ty - 3.4, tz, tW + 3.6, 3.44, tD + 3.2, tYaw, [0.78, 0.77, 0.74], [8, 0]);
    addWalkDeck(tx, tz, tW + 3.8, tD + 3.4, tYaw, ty + 0.05);
    const [apX, apZ] = toW(0, -(tD * 0.5 + 1.4));
    // 超市主体 + 天猫红顶檐 + 明亮暖光橱窗与玻璃门
    addBox(verts, tx, ty, tz, tW, tH, tD, tYaw, [0.94, 0.93, 0.90], [0, 0]);
    addBox(verts, tx, ty + tH, tz, tW + 0.8, 0.52, tD + 0.9, tYaw, [0.86, 0.12, 0.16], [0, 0]);
    addBox(verts, tx, ty + tH + 0.52, tz, tW + 0.3, 0.24, tD + 0.4, tYaw, [0.95, 0.95, 0.94], [0, 0]);
    const [glX, glZ] = toW(0, -(tD * 0.5 + 0.04));
    addBox(verts, glX, ty + 0.15, glZ, tW - 2.0, 2.65, 0.14, tYaw, [1.0, 0.95, 0.84], [7, 1.38]);
    for (const mLx of [-4.8, -1.8, 1.8, 4.8]) {
      const [mx, mz] = toW(mLx, -(tD * 0.5 + 0.08));
      addBox(verts, mx, ty + 0.10, mz, 0.20, 2.75, 0.18, tYaw, [0.18, 0.20, 0.24], [0, 0]);
    }
    // 天猫红雨棚 + 双面发光「天猫校园超市 · 一岭会员店」招牌
    const [cnX, cnZ] = toW(0, -(tD * 0.5 + 0.76));
    addBox(verts, cnX, ty + 2.95, cnZ, tW - 0.8, 0.14, 1.45, tYaw, [0.88, 0.14, 0.18], [0, 0]);
    if (signage) {
      const [sgX, sgZ] = toW(0, -(tD * 0.5 + 0.44));
      signage.addSignQuad(sgX, ty + 3.72, sgZ, 8.8, 1.32, fx, fz, 'tmall_yiling', 0.55);
      const [sgBX, sgBZ] = toW(0, tD * 0.5 + 0.44);
      signage.addSignQuad(sgBX, ty + 3.72, sgBZ, 8.8, 1.32, -fx, -fz, 'tmall_yiling', 0.48);
    }
    // 门口红色自动售货机 + 2 张外摆休闲小圆桌 + 夜间暖光
    const [vmX, vmZ] = toW(-4.8, -(tD * 0.5 + 0.58));
    addBox(verts, vmX, ty + 0.04, vmZ, 1.15, 1.98, 0.80, tYaw, [0.86, 0.18, 0.20], [0, 0]);
    addBox(verts, vmX + fx * 0.42, ty + 0.62, vmZ + fz * 0.42, 0.88, 1.10, 0.08, tYaw, [0.95, 0.98, 1.0], [5, 1.2]);
    for (const tLx of [3.5, 5.1]) {
      const [tbX, tbZ] = toW(tLx, -(tD * 0.5 + 1.55));
      addBox(verts, tbX, ty + 0.04, tbZ, 0.14, 0.76, 0.14, tYaw, [0.24, 0.26, 0.28], [0, 0]);
      addBox(verts, tbX, ty + 0.78, tbZ, 0.96, 0.08, 0.96, tYaw, [0.94, 0.94, 0.92], [0, 0]);
    }
    addTerrainDiscDecal(lightVerts, apX, apZ, 0.24, 12.0, [1.0, 0.92, 0.78, 0.54], [1.0, 0.84, 0.62, 0.0], 12);
    addSolidBoxCollider(tx, tz, tW + 0.4, tD + 0.4, tYaw, '天猫校园超市(一岭)', true, ty, ty + tH);

    // 移出道路绝不挡路的一岭配套配电房（紧靠一食堂东南侧绿地 -243.5, 76.5，彻底让开前方白色水泥主路！）
    const ux = -243.5, uz = 76.5, uYaw = -0.52;
    const uy = H(ux, uz) + 0.10;
    addBox(verts, ux, uy - 2.6, uz, 7.6, 2.7, 6.8, uYaw, [0.62, 0.60, 0.56], [6, 0]);
    addBox(verts, ux, uy, uz, 7.2, 5.6, 6.4, uYaw, [0.87, 0.82, 0.73], [1, 2]);
    addBox(verts, ux, uy + 5.6, uz, 7.6, 0.34, 6.8, uYaw, [0.76, 0.73, 0.68], [0, 0]);
    addSolidBoxCollider(ux, uz, 7.4, 6.6, uYaw, '一岭配套房', true, uy, uy + 5.9);
  })();
  // 吉美西南侧沿墙白路（按用户红箭头从 (-372,48) 顺弯向南直连一岭西支路 (-308,115)，不再横插隧道出口！）
  buildRoadPolyline([
    [-444, -18], [-430, 0], [-414, 24], [-398, 48], [-372, 48], [-354, 54], [-340, 68], [-326, 88], [-308, 115]
  ], 3.2, 'concrete', false, false, { pinStart: true, pinEnd: true, ramp: true });
  // 蓝绿球场步行通道（在一岭水泥路建完后立即铺设并锁平起点 (-212,74)，彻底消除路口凸起！）
  buildRoadPolyline([
    [-212, 74], [-194, 64], [-176, 56], [-154, 46]
  ], 2.0, 'footpath', false, false, { pinStart: true, pinEnd: true });
  buildRoadPolyline([
    [-176, 56], [-164, 64], [-146, 75], [-124, 86], [-102, 92], [-80, 92], [-62, 92]
  ], 2.0, 'footpath', false, false, { pinStart: true });

  // E. 二岭宿舍区真实内部水泥通道 & 二号食堂(2号食堂)门前平整连通路（全段与二岭平场完全齐平，走出宿舍门平地直达马路！）
  buildRoadPolyline([[2, 46], [12, 30], [45, 16], [57, 15]], 3.2, 'concrete', false, false, { pinStart: true, maxGrade: 0.14 });
  buildRoadPolyline([[45, 16], [85, 16]], 3.0, 'concrete', false, false, { pinStart: true, maxGrade: 0.14 });
  buildRoadPolyline([[-2, 68], [4, 118], [16, 138], [56, 158], [102, 176], [128, 174]], 3.0, 'concrete', false, false, { pinStart: true, maxGrade: 0.14 });
  // 二号食堂正门前宽敞水泥广场大道（自二岭东路 [0,82] 平滑T接，直贯二食堂打卡点 [-34,84] 接通蓝绿球场 [-62,92]，并向北绕商业服务直连吉思主路 [-36,34]！）
  buildRoadPolyline([
    [0, 82], [-18, 83], [-34, 84], [-50, 88], [-62, 92]
  ], 3.8, 'concrete', false, false, { pinStart: true, pinEnd: true });
  buildRoadPolyline([
    [-34, 84], [-38, 60], [-36, 34]
  ], 3.2, 'concrete', false, false, { pinStart: true, pinEnd: true });

  // 二号食堂东侧门「COTTI COFFEE · 库迪咖啡」实景门面（紧贴二食堂东侧外墙 edge 1，面朝二岭大路！）
  (function buildCanteen2CottiCoffee() {
    const c2 = findB('2号食堂');
    if (!c2 || !c2.ring || c2.ring.length < 4) return;
    const a = c2.ring[1], b = c2.ring[2]; // East side edge (-24.1,87.1)->(-10.1,148.3)
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const segL = Math.hypot(dx, dz) || 1;
    const tx = dx / segL, tz = dz / segL;
    let nx = tz, nz = -tx; // 向东外法线
    if ((a[0] + dx * 0.5 - c2.cx) * nx + (a[1] + dz * 0.5 - c2.cz) * nz < 0) { nx = -nx; nz = -nz; }
    const yaw = Math.atan2(tz, tx);
    // 放置在二食堂东侧门靠北黄金位 (t = 0.28)
    const wx = a[0] + dx * 0.28, wz = a[1] + dz * 0.28;
    const shopW = 9.4, shopD = 3.4, shopH = 3.85;
    const cx = wx + nx * (shopD * 0.5 + 0.12), cz = wz + nz * (shopD * 0.5 + 0.12);
    const yBase = Math.max(H(cx, cz), H(cx + nx * 2.5, cz + nz * 2.5)) + 0.08;
    const cottiRed = [0.78, 0.11, 0.16], cottiDark = [0.54, 0.08, 0.12], wallCol = [0.97, 0.96, 0.94];

    // 深埋地基 + 店体 + 库迪红顶部挑檐
    addBox(verts, cx, yBase - 2.6, cz, shopW + 0.2, 2.82, shopD + 0.2, yaw, [0.56, 0.54, 0.50], [6, 0]);
    addBox(verts, cx, yBase + 0.20, cz, shopW, shopH - 0.20, shopD, yaw, wallCol, [0, 0]);
    addBox(verts, cx, yBase + shopH, cz, shopW + 0.36, 0.28, shopD + 0.36, yaw, cottiDark, [0, 0]);
    // 朝东大玻璃取餐窗 + 暖木点单窗台 + 室内暖光
    const fx = cx + nx * (shopD * 0.5 + 0.04), fz = cz + nz * (shopD * 0.5 + 0.04);
    addBox(verts, fx, yBase + 0.20, fz, shopW - 0.8, 0.78, 0.22, yaw, [0.76, 0.58, 0.38], [0, 0]);
    addBox(verts, fx, yBase + 0.98, fz, shopW - 1.0, 1.68, 0.14, yaw, [1.0, 0.94, 0.82], [5, 0.92]);
    for (const mLat of [-4.0, -1.3, 1.3, 4.0]) {
      addBox(verts, fx + tx * mLat, yBase + 0.20, fz + tz * mLat, 0.14, 2.48, 0.24, yaw, cottiDark, [0, 0]);
    }
    // 库迪红发光招牌灯箱 + 暖金顶灯条 + 红白遮阳雨棚
    const bx = cx + nx * (shopD * 0.5 + 0.22), bz = cz + nz * (shopD * 0.5 + 0.22);
    addBox(verts, bx, yBase + 2.68, bz, shopW + 0.18, 1.20, 0.40, yaw, cottiRed, [0, 0]);
    addBox(verts, bx, yBase + 3.88, bz, shopW + 0.26, 0.10, 0.46, yaw, [1.0, 0.92, 0.68], [7, 1.32]);
    if (signage) {
      signage.addSignQuad(bx + nx * 0.24, yBase + 3.28, bz + nz * 0.24, shopW - 0.16, 1.08, nx, nz, 'cotti_coffee', 0.94);
    }
    const awX = cx + nx * (shopD * 0.5 + 0.82), awZ = cz + nz * (shopD * 0.5 + 0.82);
    addBox(verts, awX, yBase + 2.52, awZ, shopW + 0.10, 0.14, 1.35, yaw, cottiRed, [0, 0]);
    // 门前 2 组库迪红遮阳伞外摆咖啡桌椅
    for (const tLat of [-2.4, 2.4]) {
      const tbx = cx + tx * tLat + nx * (shopD * 0.5 + 2.35);
      const tbz = cz + tz * tLat + nz * (shopD * 0.5 + 2.35);
      const tby = H(tbx, tbz);
      addBox(verts, tbx, tby, tbz, 0.14, 0.74, 0.14, yaw, [0.24, 0.26, 0.30], [0, 0]);
      addBox(verts, tbx, tby + 0.74, tbz, 1.12, 0.08, 1.12, yaw, [0.96, 0.95, 0.92], [0, 0]);
      addBox(verts, tbx, tby + 0.82, tbz, 0.08, 1.54, 0.08, yaw, [0.30, 0.32, 0.36], [0, 0]);
      addBox(verts, tbx, tby + 2.32, tbz, 1.98, 0.16, 1.98, yaw + 0.3, cottiRed, [0, 0]);
      for (const cSide of [-0.90, 0.90]) {
        addBox(verts, tbx + tx * cSide, tby, tbz + tz * cSide, 0.42, 0.45, 0.42, yaw, cottiDark, [0, 0]);
      }
    }
    addTerrainDiscDecal(lightVerts, cx + nx * 4.0, cz + nz * 4.0, 0.24, 9.5, [1.0, 0.76, 0.68, 0.40], [1.0, 0.60, 0.50, 0.0], 12);
    addSolidBoxCollider(cx, cz, shopW + 0.2, shopD + 0.2, yaw, '库迪咖啡(二食堂)', true, yBase, yBase + shopH + 0.4);
  })();

  // F. 4岭主谷道(418,-34) 顺滑上山水泥斜坡直通「引领」山脊与环山红道(272,42) + 东侧次要出入口支路
  buildRoadPolyline([
    [418, -34], [395, -8], [372, 16], [336, 25], [302, 29], [272, 42]
  ], 3.3, 'concrete', false, false, { pinStart: true, pinEnd: true, ramp: true });
  buildRoadPolyline([[350, -345], [375, -390]], 3.4, 'concrete', false, false, { pinStart: true });

  // G. 「引领」网红五圆串联山谷观景步道广场（改用低调隐蔽小路连接）+ 引领生态水塘
  (function buildYinlingScenicPlaza() {
    const circles = [
      [276, 98, 6.5], [312, 114, 7.2], [298, 150, 6.8],
      [326, 178, 7.5], [358, 164, 7.0], [392, 180, 7.6], [420, 222, 6.8]
    ];
    buildRoadPolyline(circles.map(c => [c[0], c[1]]), 1.9, 'footpath', false, false);
    const stone = [0.84, 0.82, 0.77];
    const rimCol = [0.60, 0.58, 0.53];
    for (const [cx, cz, rad] of circles) {
      let maxY = H(cx, cz);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const hy = H(cx + Math.cos(a) * rad, cz + Math.sin(a) * rad);
        if (hy > maxY) maxY = hy;
      }
      const cy = maxY + 0.28;
      const N = 14;
      for (let i = 0; i < N; i++) {
        const a0 = (i / N) * Math.PI * 2, a1 = ((i + 1) / N) * Math.PI * 2;
        const x0 = cx + Math.cos(a0) * rad, z0 = cz + Math.sin(a0) * rad;
        const x1 = cx + Math.cos(a1) * rad, z1 = cz + Math.sin(a1) * rad;
        const p0 = [x0, cy, z0], p1 = [x1, cy, z1];
        tri(verts, [cx, cy, cz], p1, p0, [0, 1, 0], stone, stone, stone, [0, 0], [0, 0], [0, 0], [8, 0]);
        // 实心石砌围裙直落山坡，杜绝半边悬空成纸片圆盘
        const b0 = Math.min(cy - 1.6, H(x0, z0) - 1.4), b1 = Math.min(cy - 1.6, H(x1, z1) - 1.4);
        quad(verts, [x1, b1, z1], [x0, b0, z0], p0, p1, [Math.cos((a0 + a1) * 0.5), 0.1, Math.sin((a0 + a1) * 0.5)], rimCol, [6, 0]);
      }
      addWalkDeck(cx, cz, rad * 1.8, rad * 1.8, 0, cy + 0.04);
      addBollard(cx + rad * 0.78, cz);
    }
    // 引领生态水塘（四角高程采样深埋池壁，跨坡零悬空）
    const px = 278, pz = 68, pyaw = 0.25, pCa = Math.cos(pyaw), pSa = Math.sin(pyaw);
    const pMinY = Math.min(H(px, pz), H(px - 11 * pCa + 7 * pSa, pz - 11 * pSa - 7 * pCa), H(px + 11 * pCa - 7 * pSa, pz + 11 * pSa + 7 * pCa), H(px + 11 * pCa + 7 * pSa, pz + 11 * pSa - 7 * pCa), H(px - 11 * pCa - 7 * pSa, pz - 11 * pSa + 7 * pCa));
    const pMaxY = Math.max(H(px, pz), H(px - 11 * pCa + 7 * pSa, pz - 11 * pSa - 7 * pCa), H(px + 11 * pCa - 7 * pSa, pz + 11 * pSa + 7 * pCa), H(px + 11 * pCa + 7 * pSa, pz + 11 * pSa - 7 * pCa), H(px - 11 * pCa - 7 * pSa, pz - 11 * pSa + 7 * pCa));
    const pTop = pMaxY + 0.26, pBot = pMinY - 2.4;
    addBox(verts, px, pBot, pz, 22.0, pTop - pBot, 14.0, pyaw, [0.72, 0.70, 0.65], [6, 0]);
    addBox(verts, px, pTop + 0.02, pz, 19.0, 0.06, 11.2, pyaw, [0.16, 0.46, 0.50], [0, 0]);
  })();

  // 6. 一岭西南山坡生态蓄水塘 + 西南蓝顶后勤小楼（1:1 对照 8K 无人机航拍图 cee6cca1 / f64c91f2！）
  (function buildEcoPond() {
    const px = -420, pz = 284, pyaw = -0.35, ca = Math.cos(pyaw), sa = Math.sin(pyaw);
    const toP = (lx, lz) => [px + lx * ca - lz * sa, pz + lx * sa + lz * ca];
    const c1 = toP(-14, -8.25), c2 = toP(14, -8.25), c3 = toP(14, 8.25), c4 = toP(-14, 8.25);
    const pMinY = Math.min(H(px, pz), H(c1[0], c1[1]), H(c2[0], c2[1]), H(c3[0], c3[1]), H(c4[0], c4[1]));
    const pMaxY = Math.max(H(px, pz), H(c1[0], c1[1]), H(c2[0], c2[1]), H(c3[0], c3[1]), H(c4[0], c4[1]));
    const pTop = pMaxY + 0.26, pBot = pMinY - 2.6;
    addBox(verts, px, pBot, pz, 28.0, pTop - pBot, 16.5, pyaw, [0.76, 0.74, 0.69], [6, 0]);
    addBox(verts, px, pTop + 0.02, pz, 24.5, 0.06, 13.2, pyaw, [0.16, 0.44, 0.48], [0, 0]);

    // 航拍图 cee6cca1 前景左下角标志性蓝顶小楼与蓝色彩钢棚（西南山脊观景参照！）
    const bx = -542, bz = 148, byaw = 0.22;
    const by = H(bx, bz), bBot = by - 4.5;
    addBox(verts, bx, bBot, bz, 18.0, (by + 7.2) - bBot, 10.5, byaw, [0.90, 0.90, 0.87], [1, 2]);
    addBox(verts, bx, by + 7.2, bz, 18.4, 0.45, 10.9, byaw, [0.52, 0.54, 0.56], [0, 0]);
    const bca = Math.cos(byaw), bsa = Math.sin(byaw);
    addBox(verts, bx - 14.5 * bca, by + 3.4, bz - 14.5 * bsa, 14.0, 0.42, 7.6, byaw - 0.18, [0.08, 0.56, 0.92], [0, 0]);
    addBox(verts, bx + 11.2 * bca, by + 3.1, bz + 11.2 * bsa, 6.2, 0.40, 8.2, byaw, [0.08, 0.56, 0.92], [0, 0]);
  })();

  // 水泥马路 4：三岭北口(292,-354) -> 精确贴合右侧白车真实水泥弯道 -> 4岭食堂环岛(540,-94)
  const roadConcreteNorthEast = [
    [292, -354], [312, -354], [385, -345], [425, -328], [458, -318],
    [458, -280], [445, -242], [458, -212], [480, -172], [505, -135], [540, -94]
  ];
  buildRoadPolyline(roadConcreteNorthEast, 3.6, 'concrete', false, false, { pinStart: true, pinEnd: true });

  // 校门外实景商圈系统（严格对照高德卫星图与用户标注红线/红圈）：
  // 1) 一号校门外空旷门前广场 (d=264..304) -> 平滑衔接外侧真实友谊路双向大马路
  // 2) 友谊路大马路 (双向四车道 + 中央绿化带，按卫星图真实坐标铺设)
  // 3) 大马路右侧红线「相思湖小吃街」(14 座美食摊位 + 暖黄灯串 + 入口牌楼)
  // 4) 三个标志性超市「百佳汇超市」「赵一鸣零食」「恰货铺子」+ 高德卫星图周边全部商铺建筑群
  (function buildOutsideGateCommercialDistrict() {
    // 1. 友谊路双向大马路（严格贴合卫星图真实中心线：[-350,-252] -> [0,-460] -> [215,-588]）
    //    道路方向单位向量 ux=+0.8575, uz=-0.5145；右侧(朝校园/小吃街方向)法线 rx=+0.5145, rz=+0.8575
    const fux = 0.8575, fuz = -0.5145;
    const frx = 0.5145, frz = 0.8575;
    const fYaw = Math.atan2(fuz, fux); // 沿友谊路方向角
    const fPt = (s, lat) => [0 + fux * s + frx * lat, -460 + fuz * s + frz * lat];

    // 友谊路南/北双向双幅沥青大马路（仅在一号校门 T 字口 42m 范围内对齐校门广场，小吃街段自然贴地绝不高耸起墙！）
    const gateFlatY = H(...axPt(260, 0));
    const [gOutX, gOutZ] = axPt(314.3, 0);
    const youyiFlatFn = (x, z, yCur) => {
      const dist = Math.hypot(x - gOutX, z - gOutZ);
      if (dist >= 44.0) {
        // 小吃街段与右侧小吃街/摊位自然取低齐平，彻底消除路边高耸灰墙！
        const ySnackSide = H(x + frx * 8.7, z + frz * 8.7);
        return Math.min(yCur, (yCur + ySnackSide) * 0.5);
      }
      const t = Math.max(0, Math.min(1, (44.0 - dist) / 24.0));
      const w = t * t * (3 - 2 * t);
      return yCur * (1.0 - w) + gateFlatY * w;
    };
    const roadSE = [], roadNW = [];
    for (let s = -620; s <= 460; s += 20) {
      roadSE.push(fPt(s, 4.8));
      roadNW.push(fPt(s, -4.8));
    }
    buildRoadPolyline(roadSE, 3.6, 'asphalt', false, false, { yAdjustFn: youyiFlatFn });
    buildRoadPolyline(roadNW, 3.6, 'asphalt', false, false, { yAdjustFn: youyiFlatFn });

    // 2. 一号校门外完全水平平整广场（d=261..300，与友谊路严格同高零坡度！）+ 水平直连 T 字口（d=300..314.5，零翘起零挡墙！）
    const youyiGateSurfaceY = roadHeightAt(...axPt(314.3, 0));
    const plazaTargetBaseY = youyiGateSurfaceY - 0.30;
    buildRoadPolyline([axPt(261, 0), axPt(274, 0), axPt(287, 0), axPt(300, 0)], 13.8, 'concrete', false, false, { yAdjustFn: () => plazaTargetBaseY });
    buildRoadPolyline([axPt(300, 0), axPt(307.5, 0), axPt(314.5, 0)], 6.6, 'asphalt', false, false, { pinStart: true, pinEnd: true, ramp: true });

    // 2b. 二号校门(旧校门) 门外宽阔沥青出入口大道：自门洞 (-434.0,-153.4) 顺坡直连外侧友谊路东南路缘，首尾严格锁平零穿模！
    const g2x = -422 - 0.545 * 22.0, g2z = -135 - 0.838 * 22.0;
    const g2Pt = (d, lat) => [g2x + 0.545 * d - 0.838 * (lat || 0), g2z + 0.838 * d + 0.545 * (lat || 0)];
    buildRoadPolyline([[g2x, g2z], g2Pt(-11, 0), g2Pt(-22, 0), g2Pt(-31.2, 0)], 5.2, 'asphalt', false, false, { pinStart: true, pinEnd: true, ramp: true });

    // 友谊路中央绿植隔离带 + 路灯
    for (let s = -480; s <= 384; s += 24) {
      const [mx, mz] = fPt(s, 0);
      const my = H(mx, mz) + 0.30;
      addBox(verts, mx, my - 0.3, mz, 19.0, 0.52, 1.5, fYaw, [0.22, 0.48, 0.18], [0, 0]);
      addShrubCluster(mx, my + 0.24, mz, 0.78, [0.15, 0.40, 0.14], [0.25, 0.54, 0.18]);
      if (s % 48 === 0) addLamp(mx, mz, fYaw + Math.PI * 0.5, {
        roadCenter: fPt(s, 3.8), roadDir: [fux, fuz], roadHalfW: 4.5
      });
    }

    // 3. 大马路右侧红线「相思湖小吃街」（s=38..224, lat=13.5，紧贴友谊路右侧人行道一路延伸！）
    const snackPts = [];
    for (let s = 38; s <= 226; s += 20) snackPts.push(fPt(s, 13.5));
    buildRoadPolyline(snackPts, 3.4, 'concrete', false, false);

    // 小吃街入口发光牌楼（位于大马路右拐进小吃街口 s=44, lat=13.5）
    const [arX, arZ] = fPt(44, 13.5);
    const arY = H(arX, arZ) + 0.28;
    const archYaw = fYaw + Math.PI * 0.5;
    for (const side of [-1, 1]) {
      const [px, pz] = fPt(44, 13.5 + side * 3.8);
      addBox(verts, px, arY - 0.8, pz, 0.45, 5.6, 0.45, archYaw, [0.76, 0.14, 0.16], [0, 0]);
    }
    addBox(verts, arX, arY + 4.4, arZ, 8.4, 1.2, 0.55, archYaw, [0.72, 0.12, 0.14], [0, 0]);
    addBox(verts, arX, arY + 5.6, arZ, 8.8, 0.24, 0.75, archYaw, [0.96, 0.78, 0.32], [7, 1.3]);
    if (signage) {
      signage.addSignQuad(arX - fux * 0.34, arY + 5.0, arZ - fuz * 0.34, 7.6, 1.05, -fux, -fuz, 'snack_street', 0.85);
      signage.addSignQuad(arX + fux * 0.34, arY + 5.0, arZ + fuz * 0.34, 7.6, 1.05, fux, fuz, 'snack_street', 0.85);
    }

    // 3b. 相思湖小吃街实景商铺（12家实名美食小店 + 赵一鸣门口侧放「楊嫂豆花」+ 路侧鸡腿鸭腿/炒粉炒饭烟火夜市摊！）
    function addSnackStreetShop(sPos, latPos, w, d, opts) {
      const [sx, sz] = fPt(sPos, latPos);
      const yaw = fYaw + (opts.yawOff || 0);
      const ca = Math.cos(yaw), sa = Math.sin(yaw);
      const toL = (lx, lz) => [sx + lx * ca - lz * sa, sz + lx * sa + lz * ca];
      const cA = toL(-w * 0.5, -d * 0.5), cB = toL(w * 0.5, d * 0.5);
      const cC = toL(w * 0.5, -d * 0.5), cD = toL(-w * 0.5, d * 0.5);
      const minY = Math.min(H(sx, sz), H(cA[0], cA[1]), H(cB[0], cB[1]), H(cC[0], cC[1]), H(cD[0], cD[1]));
      const baseY = Math.max(H(sx, sz), H(cA[0], cA[1]), H(cB[0], cB[1]), H(cC[0], cC[1]), H(cD[0], cD[1])) + 0.18;
      const h = opts.h || 3.55;
      const wallCol = opts.wall || [0.95, 0.92, 0.86];
      const accent = opts.accent || [0.85, 0.22, 0.18];
      const roofCol = opts.roof || [0.42, 0.44, 0.48];
      const fnX = sa, fnZ = -ca; // 朝向局部 -Z（yaw=fYaw 时朝向小吃街，yawOff=π/2 时侧放朝向门前空地！）
      // 深埋接地石砌底座（零浮空）+ 小店建筑主体 + 屋顶压顶
      addBox(verts, sx, minY - 2.4, sz, w + 0.25, (baseY - (minY - 2.4)) + 0.08, d + 0.25, yaw, [0.58, 0.56, 0.52], [6, 0]);
      addBox(verts, sx, baseY, sz, w, h, d, yaw, wallCol, [0, 0]);
      addBox(verts, sx, baseY + h, sz, w + 0.36, 0.26, d + 0.36, yaw, roofCol, [0, 0]);
      // 朝街发光玻璃窗口 + 柜台台面 + 遮阳雨棚 + 醒目彩色门头灯箱
      const fx = sx + fnX * (d * 0.5 + 0.06), fz = sz + fnZ * (d * 0.5 + 0.06);
      addBox(verts, fx, baseY + 0.10, fz, w - 0.9, 0.95, 0.24, yaw, [0.86, 0.82, 0.75], [0, 0]);
      addBox(verts, fx, baseY + 1.05, fz, w - 1.1, 1.45, 0.14, yaw, [1.0, 0.94, 0.78], [5, 0.88]);
      // 门头外凸灯箱与顶部暖金灯带
      const bx = sx + fnX * (d * 0.5 + 0.22), bz = sz + fnZ * (d * 0.5 + 0.22);
      addBox(verts, bx, baseY + 2.52, bz, w + 0.18, 1.12, 0.38, yaw, accent, [0, 0]);
      addBox(verts, bx, baseY + 3.64, bz, w + 0.24, 0.10, 0.44, yaw, [1.0, 0.92, 0.64], [7, 1.25]);
      // 门前遮阳小棚
      const awX = sx + fnX * (d * 0.5 + 0.78), awZ = sz + fnZ * (d * 0.5 + 0.78);
      addBox(verts, awX, baseY + 2.42, awZ, w + 0.1, 0.12, 1.25, yaw, accent, [0, 0]);
      // 双面或正面高精发光中文招牌（走在小吃街或大马路上一眼认出每家店！）
      if (signage && opts.signId) {
        signage.addSignQuad(bx + fnX * 0.24, baseY + 3.08, bz + fnZ * 0.24, w - 0.12, 1.02, fnX, fnZ, opts.signId, 0.92);
        if (opts.doubleSign) {
          signage.addSignQuad(sx - fnX * (d * 0.5 + 0.12), baseY + 3.08, sz - fnZ * (d * 0.5 + 0.12), w - 0.12, 1.02, -fnX, -fnZ, opts.signId, 0.85);
        }
      }
      // 门口小方桌与暖光晕
      const tbx = sx + fnX * (d * 0.5 + 1.35), tbz = sz + fnZ * (d * 0.5 + 1.35);
      const tby = H(tbx, tbz) + 0.24;
      addBox(verts, tbx, tby + 0.68, tbz, 1.10, 0.08, 1.10, yaw, [0.85, 0.78, 0.66], [0, 0]);
      addBox(verts, tbx, tby, tbz, 0.14, 0.68, 0.14, yaw, [0.28, 0.30, 0.34], [0, 0]);
      addTerrainDiscDecal(lightVerts, tbx, tbz, 0.24, 7.2, [1.0, 0.84, 0.46, 0.38], [1.0, 0.68, 0.28, 0.0], 10);
      addSolidBoxCollider(sx, sz, w + 0.2, d + 0.2, yaw, opts.name, true, baseY, baseY + h + 0.3);
    }

    // 沿小吃街内侧排布 12 家实名小店（在百佳汇 s=100、赵一鸣 s=136、恰货 s=181 门前自然留出进出通道！）
    addSnackStreetShop(54,  19.0, 6.2, 3.6, { name: '蜜雪冰城',       signId: 'sn_mixue',      accent: [0.88, 0.10, 0.14], wall: [0.98, 0.96, 0.96] });
    addSnackStreetShop(64,  19.0, 6.2, 3.6, { name: '茶瀑布',         signId: 'sn_chapubu',    accent: [0.08, 0.52, 0.38], wall: [0.94, 0.97, 0.95] });
    addSnackStreetShop(74,  19.0, 6.4, 3.6, { name: '爱尚炒螺蛳粉',   signId: 'sn_aishang',    accent: [0.86, 0.28, 0.08], wall: [0.96, 0.92, 0.86] });
    addSnackStreetShop(84,  19.0, 6.2, 3.6, { name: '标记螺蛳粉',     signId: 'sn_biaoji',     accent: [0.58, 0.12, 0.10], wall: [0.94, 0.90, 0.84] });
    addSnackStreetShop(107, 19.0, 6.2, 3.6, { name: '四叔螺蛳粉',     signId: 'sn_sishu',      accent: [0.82, 0.16, 0.12], wall: [0.96, 0.92, 0.85] });
    addSnackStreetShop(117, 19.0, 6.0, 3.6, { name: '鲜卤百味',       signId: 'sn_xianlu',     accent: [0.48, 0.16, 0.08], wall: [0.94, 0.89, 0.82] });
    // 「楊嫂豆花」侧着放在「赵一鸣零食」(s=127.8..145.3, lat=26.9) 门口左侧边，绝不遮挡赵一鸣正门与招牌！
    addSnackStreetShop(125.4, 22.6, 5.0, 2.6, { name: '楊嫂豆花',     signId: 'sn_yangsao',    accent: [0.80, 0.44, 0.12], wall: [0.98, 0.95, 0.88], h: 3.35, yawOff: Math.PI * 0.5, doubleSign: true });
    addSnackStreetShop(148, 19.0, 6.2, 3.6, { name: '钟记冷粉饭',     signId: 'sn_zhongji',    accent: [0.08, 0.48, 0.56], wall: [0.94, 0.96, 0.96] });
    addSnackStreetShop(158, 19.0, 6.0, 3.6, { name: '雷记烧鸭',       signId: 'sn_leiji',      accent: [0.68, 0.10, 0.12], wall: [0.96, 0.92, 0.86] });
    addSnackStreetShop(168, 19.0, 6.4, 3.6, { name: '玉林风味水饺',   signId: 'sn_yulin',      accent: [0.78, 0.16, 0.14], wall: [0.96, 0.93, 0.87] });
    addSnackStreetShop(189, 19.0, 6.4, 3.6, { name: '陆艳的小卖部',   signId: 'sn_luyan',      accent: [0.12, 0.40, 0.78], wall: [0.94, 0.95, 0.97] });
    addSnackStreetShop(200, 19.0, 6.6, 3.6, { name: '岑海圆的糖水铺', signId: 'sn_cenhaiyuan', accent: [0.82, 0.28, 0.52], wall: [0.98, 0.94, 0.96] });
    addSnackStreetShop(211, 19.0, 6.2, 3.6, { name: 'll的杂货铺',     signId: 'sn_ll',         accent: [0.24, 0.26, 0.62], wall: [0.93, 0.94, 0.97] });

    // 路侧烟火夜市流动摊位：香酥大鸡腿·鸭腿 & 现炒粉·铁板炒饭 + 跨街暖黄灯串（lat=9.8，紧贴人行道不挡车行道！）
    const streetStalls = [
      { s: 56,  signId: 'sn_guoba',      name: '锅巴土豆',         col: [0.95, 0.36, 0.06], showLbl: true,  striped: false },
      { s: 72,  signId: 'sn_jitui',      name: '香酥大鸡腿·鸭腿',  col: [0.86, 0.24, 0.10], showLbl: true,  striped: false },
      { s: 94,  signId: 'sn_chaofen',    name: '现炒粉·铁板炒饭',  col: [0.94, 0.48, 0.10], showLbl: false, striped: false },
      { s: 120, signId: 'sn_shaolu',     name: '山哥烧卤饭·干捞粉', col: [0.90, 0.18, 0.16], showLbl: true,  striped: true  },
      { s: 134, signId: 'sn_kaomianjin', name: '烤面筋·新惠凤爪',  col: [0.78, 0.10, 0.18], showLbl: true,  striped: false },
      { s: 152, signId: 'sn_chaofen',    name: '现炒粉·铁板炒饭',  col: [0.92, 0.42, 0.08], showLbl: false, striped: false },
      { s: 174, signId: 'sn_guoba',      name: '锅巴土豆',         col: [0.95, 0.38, 0.08], showLbl: false, striped: false },
      { s: 198, signId: 'sn_jitui',      name: '香酥大鸡腿·鸭腿',  col: [0.88, 0.28, 0.10], showLbl: false, striped: false }
    ];
    for (let i = 0; i < streetStalls.length; i++) {
      const st = streetStalls[i];
      const [tx, tz] = fPt(st.s, 9.8);
      const ty = H(tx, tz) + 0.26;
      // 摊车柜台（不锈钢+品牌色围挡）+ 深埋底座
      addBox(verts, tx, ty - 0.8, tz, 3.8, 0.84, 1.65, fYaw, [0.56, 0.54, 0.50], [6, 0]);
      addBox(verts, tx, ty, tz, 3.8, 1.02, 1.60, fYaw, [0.90, 0.89, 0.86], [0, 0]);
      addBox(verts, tx, ty + 0.36, tz, 3.86, 0.46, 1.64, fYaw, st.col, [0, 0]);
      // 四角撑杆 + 彩色/红白条纹遮阳顶棚（实拍图#3 山哥烧卤饭红白条纹棚！）+ 顶灯
      for (const [ox, oz] of [[-1.75, -0.70], [1.75, -0.70], [-1.75, 0.70], [1.75, 0.70]]) {
        const [px, pz] = fPt(st.s + ox, 9.8 + oz);
        addBox(verts, px, ty + 1.0, pz, 0.08, 1.60, 0.08, fYaw, [0.24, 0.26, 0.30], [0, 0]);
      }
      if (st.striped) {
        for (let b = -3; b <= 3; b++) {
          const [bx, bz] = fPt(st.s + b * 0.56, 9.8);
          addBox(verts, bx, ty + 2.58, bz, 0.54, 0.22, 2.30, fYaw, (b % 2 === 0 ? [0.86, 0.14, 0.16] : [0.98, 0.98, 0.97]), [0, 0]);
        }
      } else {
        addBox(verts, tx, ty + 2.58, tz, 4.2, 0.22, 2.25, fYaw, st.col, [0, 0]);
      }
      addBox(verts, tx, ty + 2.45, tz, 3.2, 0.10, 0.16, fYaw, [1.0, 0.90, 0.62], [5, 1.45]);
      // 摊位双面发光中文招牌（小吃街内与友谊路上都清晰可见！）
      if (signage) {
        signage.addSignQuad(tx + frx * 1.15, ty + 2.74, tz + frz * 1.15, 3.9, 0.78, frx, frz, st.signId, 0.96);
        signage.addSignQuad(tx - frx * 1.15, ty + 2.74, tz - frz * 1.15, 3.9, 0.78, -frx, -frz, st.signId, 0.96);
      }
      // 实拍图#3 同款路边红色 A 字立牌（烤面筋·买二送一）与夜市矮折桌+塑料方凳！
      if (st.signId === 'sn_kaomianjin' || st.signId === 'sn_guoba') {
        const [ax, az] = fPt(st.s + 2.3, 11.4);
        const ay = H(ax, az) + 0.24;
        addBox(verts, ax, ay, az, 0.65, 1.10, 0.10, fYaw + 0.35, [0.80, 0.12, 0.16], [0, 0]);
        if (signage) {
          signage.addSignQuad(ax + frx * 0.08, ay + 0.60, az + frz * 0.08, 0.62, 0.92, frx, frz, st.signId, 0.85);
        }
      }
      // 夜市矮木折桌 + 塑料凳 + 奶茶杯（还原实拍图 #2 烟火气！）
      const [tbx, tbz] = fPt(st.s, 12.2);
      const tby = H(tbx, tbz) + 0.24;
      addBox(verts, tbx, tby + 0.56, tbz, 1.15, 0.06, 0.75, fYaw, [0.64, 0.44, 0.26], [0, 0]);
      addBox(verts, tbx, tby, tbz, 0.12, 0.56, 0.60, fYaw, [0.26, 0.24, 0.22], [0, 0]);
      addBox(verts, tbx + fux * 0.22, tby + 0.62, tbz + fuz * 0.22, 0.11, 0.18, 0.11, 0, [0.98, 0.95, 0.88], [0, 0]);
      for (const sOff of [-0.72, 0.72]) {
        const [stx, stz] = fPt(st.s + sOff, 12.2);
        addBox(verts, stx, tby, stz, 0.30, 0.36, 0.30, fYaw, (sOff < 0 ? [0.82, 0.18, 0.18] : [0.16, 0.44, 0.82]), [0, 0]);
      }
      addTerrainDiscDecal(lightVerts, tx, tz, 0.24, 8.2, [1.0, 0.78, 0.38, 0.44], [1.0, 0.62, 0.22, 0.0], 10);
      if (st.showLbl) {
        addSolidBoxCollider(tx, tz, 3.9, 1.7, fYaw, st.name, true, ty, ty + 2.9);
      }
    }
    // 百佳汇超市楼顶实拍同款发光霓虹大字：「茶瀑布 · 时尚美食」（对照实拍图 #2！）
    if (signage) {
      const bjY = H(104, -482) + 8.6;
      signage.addSignQuad(104 - frx * 4.2, bjY + 1.4, -482 - frz * 4.2, 16.5, 3.2, -frx, -frz, 'sn_shishang', 1.45);
    }
    // 整条小吃街跨街暖黄夜市灯串灯泡（s=52..216）
    for (let s = 52; s <= 216; s += 11) {
      const [lx, lz] = fPt(s, 13.8);
      const ly = H(lx, lz) + 0.28;
      addBox(verts, lx, ly + 3.75, lz, 0.26, 0.26, 0.26, 0, [1.0, 0.84, 0.42], [5, 1.5]);
    }

    // 4. 商业街建筑构建辅助（四角高程采样实心接地基础 + 真 UV 开窗外墙 + 商铺玻璃门面 + 彩色门头招牌，告别白盒子浮空！）
    function addCommercialShop(cx, cz, w, d, h, yaw, opts) {
      const ca = Math.cos(yaw), sa = Math.sin(yaw);
      const toW = (lx, lz) => [cx + lx * ca - lz * sa, cz + lx * sa + lz * ca];
      const hwS = w * 0.5, hdS = d * 0.5;
      const c0 = toW(-hwS, -hdS), c1 = toW(hwS, -hdS), c2 = toW(hwS, hdS), c3 = toW(-hwS, hdS);
      const minY = Math.min(H(cx, cz), H(c0[0], c0[1]), H(c1[0], c1[1]), H(c2[0], c2[1]), H(c3[0], c3[1]));
      const maxY = Math.max(H(cx, cz), H(c0[0], c0[1]), H(c1[0], c1[1]), H(c2[0], c2[1]), H(c3[0], c3[1]));
      const baseY = maxY + 0.10;
      const botY = minY - 3.6;
      const wallCol = (opts && opts.wall) || [0.90, 0.88, 0.84];
      const roofCol = (opts && opts.roof) || [0.54, 0.56, 0.60];
      const accent  = (opts && opts.accent) || null;
      const signId  = (opts && opts.signId) || null;
      const name    = (opts && opts.name) || '商业楼';
      const floors  = Math.max(2, Math.round(h / 3.2));
      const fnX = -frx, fnZ = -frz;
      // 1) 四角深埋接地基础 + 真实带 UV 窗格的商业外墙（彻底告别无窗空白盒子！）
      const corners = [c0, c1, c2, c3];
      const cBotW = [wallCol[0] * 0.90, wallCol[1] * 0.89, wallCol[2] * 0.88];
      for (let ei = 0; ei < 4; ei++) {
        const a = corners[ei], b = corners[(ei + 1) % 4];
        const segL = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const enx = (b[1] - a[1]) / (segL || 1), enz = -(b[0] - a[0]) / (segL || 1);
        const nrm = [enx, 0, enz];
        // 低矮石基(露地 <=0.9m) + 带窗主楼与下坡延展外墙
        const gTopA = Math.min(baseY, H(a[0], a[1]) + 0.90);
        const gTopB = Math.min(baseY, H(b[0], b[1]) + 0.90);
        const topY = baseY + h;
        quad(verts, [a[0], botY, a[1]], [b[0], botY, b[1]], [b[0], gTopB, b[1]], [a[0], gTopA, a[1]], nrm, [0.58, 0.56, 0.52], [6, 0], [0, 0], [segL, 0], [segL, gTopB - botY], [0, gTopA - botY]);
        quad(verts, [a[0], gTopA, a[1]], [b[0], gTopB, b[1]], [b[0], topY, b[1]], [a[0], topY, a[1]], nrm, cBotW, [3, floors], [0, 0], [segL, 0], [segL, h], [0, h]);
      }
      // 屋顶女儿墙与平顶/蓝色彩钢瓦坡顶
      addBox(verts, cx, baseY + h, cz, w + 0.45, 0.48, d + 0.45, yaw, roofCol, [0, 0]);
      if (opts && opts.pitchedBlue) {
        addBox(verts, cx, baseY + h + 0.48, cz, w - 0.4, 0.65, d * 0.62, yaw, [0.16, 0.42, 0.78], [0, 0]);
      }
      // 彩色商铺招牌门头带 + 底层明亮落地玻璃橱窗（超市专属！）或普通商铺玻璃门面
      if (accent) {
        const fx = cx + fnX * (d * 0.5 + 0.24), fz = cz + fnZ * (d * 0.5 + 0.24);
        addBox(verts, fx, baseY + 3.45, fz, w + 0.25, 1.55, 0.52, yaw, accent, [0, 0]);
        addBox(verts, fx, baseY + 4.98, fz, w + 0.35, 0.14, 0.58, yaw, [1.0, 0.92, 0.66], [7, 1.3]);
        addBox(verts, fx - fnX * 0.14, baseY + 0.25, fz - fnZ * 0.14, w - 1.6, 3.10, 0.18, yaw, [1.0, 0.94, 0.78], [5, 0.72]);
        addTerrainDiscDecal(lightVerts, fx + fnX * 2.5, fz + fnZ * 2.5, 0.24, 11.0, [1.0, 0.88, 0.58, 0.42], [1.0, 0.74, 0.38, 0.0], 12);
      } else {
        // 普通商业楼也在朝街立面配实体玻璃商铺大门与雨棚
        const nxD = -sa, nzD = ca;
        addBuildingDoor(cx + nxD * (d * 0.5), baseY, cz + nzD * (d * 0.5), nxD, nzD, yaw, { w: 3.2, h: 2.8, canopyD: 1.4 });
      }
      if (signage && signId) {
        const sx = cx + fnX * (d * 0.5 + 0.56), sz = cz + fnZ * (d * 0.5 + 0.56);
        signage.addSignQuad(sx, baseY + 4.22, sz, Math.min(w - 1.0, 11.5), 1.48, fnX, fnZ, signId, 0.78);
      }
      addSolidBoxCollider(cx, cz, w + 0.3, d + 0.3, yaw, name, !!(opts && opts.showLabel), baseY, baseY + h + 0.6);
    }

    // 三大标志性超市（按用户红圈与高德卫星图沿小吃街依次精准落位！）
    // 1) 百佳汇超市（靠校门侧第一个红圈）
    addCommercialShop(104, -482, 19.5, 12.5, 7.6, fYaw, {
      name: '百佳汇超市', showLabel: true, wall: [0.94, 0.95, 0.93], roof: [0.76, 0.78, 0.80],
      accent: [0.08, 0.58, 0.34], signId: 'shop_baijiahui'
    });
    // 2) 赵一鸣零食（中段第二个红圈，醒目红黄门头！）
    addCommercialShop(134, -502, 17.5, 12.0, 7.2, fYaw, {
      name: '赵一鸣零食', showLabel: true, wall: [0.96, 0.93, 0.88], roof: [0.68, 0.70, 0.74],
      accent: [0.88, 0.14, 0.14], signId: 'shop_zhaoyiming'
    });
    // 3) 恰货铺子（东北侧第三个红圈，活力亮橙黄门头！）
    addCommercialShop(172, -525, 18.5, 13.0, 7.4, fYaw, {
      name: '恰货铺子', showLabel: true, wall: [0.95, 0.92, 0.86], roof: [0.22, 0.44, 0.76],
      pitchedBlue: true, accent: [0.96, 0.50, 0.08], signId: 'shop_qiahuo'
    });

    // 高德卫星图校门外周边全部真实商业建筑群（蓝顶厂房/商铺、灰顶商业楼与马路对面楼群）
    addCommercialShop(120, -454, 24.0, 10.5, 6.8, fYaw + 0.98, { name: '校外商铺', roof: [0.58, 0.62, 0.66], pitchedBlue: true });
    addCommercialShop(154, -474, 23.0, 13.5, 7.4, fYaw, { name: '商业街蓝顶楼', roof: [0.16, 0.38, 0.72], pitchedBlue: true });
    addCommercialShop(178, -496, 20.0, 12.5, 7.2, fYaw, { name: '商业街北楼', roof: [0.18, 0.42, 0.76], pitchedBlue: true });
    addCommercialShop(208, -520, 18.0, 15.0, 10.2, fYaw + 0.95, { name: '东侧商住楼', wall: [0.91, 0.89, 0.84], roof: [0.64, 0.66, 0.68] });
    addCommercialShop(232, -490, 21.0, 13.5, 10.0, fYaw + 0.95, { name: '商业公寓楼', wall: [0.89, 0.86, 0.80], roof: [0.60, 0.62, 0.64] });
    addCommercialShop(200, -468, 16.0, 13.0, 6.8, fYaw, { name: '校外服务楼', roof: [0.42, 0.45, 0.48] });
    addCommercialShop(254, -538, 19.0, 12.5, 7.8, fYaw, { name: '东角商铺楼', roof: [0.22, 0.44, 0.74], pitchedBlue: true });
    // 友谊路西北侧（马路对面高德地图实景建筑群）
    addCommercialShop(42, -544, 34.0, 15.0, 8.2, fYaw, { name: '友谊路北商业楼', wall: [0.90, 0.88, 0.84], roof: [0.70, 0.72, 0.74] });
    addCommercialShop(-14, -524, 26.0, 11.5, 7.0, fYaw + 1.05, { name: '友谊路西商铺', wall: [0.92, 0.91, 0.88], roof: [0.76, 0.78, 0.80] });
    addCommercialShop(-125, -528, 22.0, 14.5, 7.8, fYaw + 1.02, { name: '蓝顶仓库楼', roof: [0.18, 0.36, 0.68], pitchedBlue: true });
  })();

  // 迎宾双侧新楼梯下方同步削坡锁定（止于 d=194，绝不掏空前方迎宾石板广场地基！）
  if (terrain.carveRoad) {
    const wPts = [], wYs = [];
    const yW0 = roadHeightAt(...axPt(171.8, 0));
    const yW1 = H(...axPt(204, 0)) + 0.25;
    for (let k = 0; k <= 8; k++) {
      const t = k / 8;
      wPts.push(axPt(172 + t * 22, 0));
      wYs.push(yW0 + (yW1 - yW0) * t - 0.25);
    }
    terrain.carveRoad(wPts, wYs, 15.0);
  }
  // 所有马路修完后再统一执行全局路基下压保底 + 中心水滴山峰拔高 + 低地基建筑墙根托底 + 压低全校灰石地基(<=0.95m) + 接地入户台阶定稿！
  if (terrain.finalizeRoads) terrain.finalizeRoads();
  if (terrain.supportBuildingBases) terrain.supportBuildingBases();

  // 中心高山峰面向下坡沥青路的实拍同款「开创教育无限可能」夜光白色镂空大字 + 坡道黄色震荡减速标线（紧跟高山峰终稿标高！）
  (function buildCentralHillNightSlogan() {
    const hx = -112.0, hz = -152.0;
    const nx = -0.42, nz = -0.907;
    const tx = -nz, tz = nx;
    const sYaw = Math.atan2(tz, tx);
    const hy = H(hx, hz);
    const signW = 24.5, signH = 4.8;
    for (let k = -3; k <= 3; k++) {
      const px = hx + tx * (k * 3.6), pz = hz + tz * (k * 3.6);
      const py = H(px, pz);
      addBox(verts, px, py - 2.0, pz, 0.14, (hy + 2.8) - (py - 2.0), 0.14, sYaw, [0.22, 0.25, 0.29], [0, 0]);
    }
    addBox(verts, hx, hy + 2.6, hz, signW - 1.2, 0.12, 0.14, sYaw, [0.22, 0.25, 0.29], [0, 0]);
    if (signage) {
      signage.addSignQuad(hx + nx * 0.22, hy + 5.0, hz + nz * 0.22, signW, signH, nx, nz, 'hill_slogan_kcyj', 1.45);
      signage.addSignQuad(hx - nx * 0.22, hy + 5.0, hz - nz * 0.22, signW, signH, -nx, -nz, 'hill_slogan_kcyj', 1.15);
    }
    addTerrainDiscDecal(lightVerts, hx + nx * 3.0, hz + nz * 3.0, 0.35, 16.0, [0.86, 0.94, 1.0, 0.42], [0.65, 0.82, 1.0, 0.0], 12);

    const rumblePts = [
      [[-76, -163], [-92, -171]],
      [[-95, -173], [-107, -189]],
      [[-108, -192], [-114, -208]]
    ];
    for (const [pA, pB] of rumblePts) {
      const dx = pB[0] - pA[0], dz = pB[1] - pA[1];
      const rYaw = Math.atan2(dz, dx);
      for (let s = 0; s < 4; s++) {
        const f = 0.25 + s * 0.14;
        const rx = pA[0] + dx * f, rz = pA[1] + dz * f;
        const ry = roadHeightAt(rx, rz) + 0.03;
        addBox(verts, rx, ry, rz, 0.28, 0.025, 6.8, rYaw, [0.96, 0.78, 0.14], [0, 0]);
      }
    }
  })();
  // 全校所有非二三教建筑按最终真实地面高度生成低矮石基(仅露地 <=0.95m)，陡坡下侧自动续接真实带窗负一楼/架空层立面，彻底告别 6~8m 超高灰砖地基！
  for (const pl of pendingPlinths) {
    const ga = H(pl.ax, pl.az), gc = H(pl.cx, pl.cz);
    const gm = H((pl.ax + pl.cx) * 0.5, (pl.az + pl.cz) * 0.5);
    const gMin = Math.min(ga, gc, gm);
    const gTopA = Math.min(pl.baseY, ga + 0.90);
    const gTopC = Math.min(pl.baseY, gc + 0.90);
    const botY = gMin - 3.2;
    const skCol = [0.58, 0.55, 0.50];
    // 1) 低矮贴地石砌护脚（顺坡贴合真实草地，仅露地面约 0.9m，绝不拔高成城堡墙！）
    const bA = [pl.ax, botY, pl.az], bC = [pl.cx, botY, pl.cz];
    const tA = [pl.ax, gTopA, pl.az], tC = [pl.cx, gTopC, pl.cz];
    tri(verts, bA, bC, tC, pl.n, skCol, skCol, skCol, [pl.u0, 0], [pl.u1, 0], [pl.u1, gTopC - botY], [6, 0]);
    tri(verts, bA, tC, tA, pl.n, skCol, skCol, skCol, [pl.u0, 0], [pl.u1, gTopC - botY], [pl.u0, gTopA - botY], [6, 0]);
    // 2) 若下坡侧存在落差(baseY > gTop)，自然向下延展同色带窗负一楼/架空层立面，与主楼无缝一体！
    const dhA = pl.baseY - gTopA, dhC = pl.baseY - gTopC;
    if (dhA > 0.08 || dhC > 0.08) {
      const pA = [pl.ax, pl.baseY, pl.az], pC = [pl.cx, pl.baseY, pl.cz];
      const vFloor = Math.max(1, Math.ceil(Math.max(dhA, dhC) / 3.1));
      const cLo = [pl.cBot[0] * 0.96, pl.cBot[1] * 0.96, pl.cBot[2] * 0.95];
      tri(verts, tA, tC, pC, pl.n, cLo, cLo, pl.cBot, [pl.u0, Math.max(0, 3.1 * vFloor - dhA)], [pl.u1, Math.max(0, 3.1 * vFloor - dhC)], [pl.u1, 3.1 * vFloor], [pl.style, vFloor]);
      tri(verts, tA, pC, pA, pl.n, cLo, pl.cBot, pl.cBot, [pl.u0, Math.max(0, 3.1 * vFloor - dhA)], [pl.u1, 3.1 * vFloor], [pl.u0, 3.1 * vFloor], [pl.style, vFloor]);
      if (pl.segLen >= 6) {
        const mx = (pl.ax + pl.cx) * 0.5 + pl.n[0] * 0.16, mz = (pl.az + pl.cz) * 0.5 + pl.n[2] * 0.16;
        addBox(verts, mx, pl.baseY - 0.12, mz, pl.segLen + 0.25, 0.26, 0.36, pl.edgeYaw, pl.colStone, [0, 0]);
      }
    }
  }
  // 二教(吉贤)与三教(吉智) 底层停车场出入口（按最终马路精确标高贴地落位，门口连接道精准止于路缘并深埋托底，绝不浮空、绝不压上沥青标线！）
  for (const ge of pendingGarageEntrances) {
    const { midX, midZ, nx, nz, dirX, dirZ, edgeYaw, baseY } = ge;
    // 动态探测门口到主干沥青路外缘的真实距离与精确路面标高
    let span = 2.8, ryRoad = roadHeightAt(midX + nx * 5.0, midZ + nz * 5.0);
    for (let dTry = 0.6; dTry <= 10.0; dTry += 0.35) {
      const hit = exactRoadAt(midX + nx * dTry, midZ + nz * dTry, 0.55);
      if (hit) {
        span = Math.max(1.2, dTry - 0.45);
        ryRoad = hit.y;
        break;
      }
    }
    const gy = Math.min(ryRoad, baseY - 2.35);
    if (baseY - gy < 1.8) continue;
    const gw = 8.4;
    const gh = Math.min(2.75, baseY - gy - 0.15);
    const gx = midX + nx * 0.22, gz = midZ + nz * 0.22;
    // 深暗停车场洞口与混凝土门框（底部深埋进路面绝不悬空！）
    addBox(verts, gx, gy - 1.2, gz, gw + 0.6, gh + 1.32, 0.38, edgeYaw, [0.54, 0.53, 0.50], [0, 0]);
    addBox(verts, gx + nx * 0.08, gy - 0.8, gz + nz * 0.08, gw, gh + 0.80, 0.30, edgeYaw, [0.09, 0.11, 0.13], [0, 0]);
    // 车库洞口顶部荧光照明灯条 + 黄黑限高警示杆
    addBox(verts, gx + nx * 0.18, gy + gh - 0.14, gz + nz * 0.18, gw - 0.8, 0.10, 0.16, edgeYaw, [0.96, 0.98, 1.0], [5, 1.3]);
    for (let s = -3; s <= 3; s++) {
      const bx = gx + nx * 0.30 + dirX * (s * (gw / 7.6));
      const bz = gz + nz * 0.30 + dirZ * (s * (gw / 7.6));
      addBox(verts, bx, gy + gh - 0.36, bz, gw / 8.0, 0.14, 0.12, edgeYaw, (Math.abs(s) % 2 === 0 ? [0.96, 0.78, 0.10] : [0.14, 0.15, 0.18]), [0, 0]);
    }
    // 实心深埋地基的贴地进出车道（与马路路面齐平且精准止于路缘，彻底消除浮空薄板！）
    const rx = midX + nx * (span * 0.5 + 0.2), rz = midZ + nz * (span * 0.5 + 0.2);
    const apronBot = Math.min(gy, H(rx, rz)) - 2.0;
    addBox(verts, rx, apronBot, rz, gw + 1.2, (ryRoad - 0.015) - apronBot, span + 0.4, edgeYaw, [0.24, 0.26, 0.29], [8, 1]);
  }

  // 二号校门北侧林荫花园石板汀步路（按终稿地形顺坡贴草无缝铺设：细碎石底带 + 顺坡贴地石板汀步，不起高墙也绝不被草吃掉！）
  (function buildFinalGardenStonePath() {
    const rawPts = [
      [-395.5, -123.5], [-386, -120], [-368, -118], [-346, -122], [-326, -134], [-314, -138], [-306.5, -136.0]
    ];
    // 加密平滑采样每 ~1.4m 一段，紧贴最终地形曲面（四角独立采高 H(x,z)+0.16，绝不凸起高墙也绝不沉进草里！）
    const pts = [];
    for (let i = 0; i < rawPts.length - 1; i++) {
      const a = rawPts[i], b = rawPts[i + 1];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const n = Math.max(2, Math.round(len / 1.4));
      for (let k = 0; k < n; k++) {
        const t = k / n;
        pts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
    }
    pts.push(rawPts[rawPts.length - 1]);
    // 轻度平滑拐角
    for (let pass = 0; pass < 2; pass++) {
      const tmp = pts.map(p => [p[0], p[1]]);
      for (let i = 1; i < pts.length - 1; i++) {
        tmp[i][0] = pts[i - 1][0] * 0.25 + pts[i][0] * 0.5 + pts[i + 1][0] * 0.25;
        tmp[i][1] = pts[i - 1][1] * 0.25 + pts[i][1] * 0.5 + pts[i + 1][1] * 0.25;
      }
      for (let i = 1; i < pts.length - 1; i++) pts[i] = tmp[i];
    }

    const baseCol = [0.76, 0.74, 0.68];
    const edgeCol = [0.64, 0.62, 0.56];
    const stCol1 = [0.60, 0.59, 0.56], stCol2 = [0.54, 0.53, 0.50];
    const halfW = 1.18;
    const hLift = 0.16; // 刚好贴平草地表面（零高地基！）且避开草面 Z-fighting 与地形穿模

    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const mx = (a[0] + b[0]) * 0.5, mz = (a[1] + b[1]) * 0.5;
      if (exactRoadAt(mx, mz, 0.75)) continue;
      const dx = b[0] - a[0], dz = b[1] - a[1];
      const segL = Math.hypot(dx, dz) || 1;
      const rx = -dz / segL, rz = dx / segL;
      const alx = a[0] - rx * halfW, alz = a[1] - rz * halfW;
      const arx = a[0] + rx * halfW, arz = a[1] + rz * halfW;
      const blx = b[0] - rx * halfW, blz = b[1] - rz * halfW;
      const brx = b[0] + rx * halfW, brz = b[1] + rz * halfW;
      const yAL = H(alx, alz) + hLift, yAR = H(arx, arz) + hLift;
      const yBL = H(blx, blz) + hLift, yBR = H(brx, brz) + hLift;
      // 1) 贴草柔顺浅暖灰碎石小径底面（四角完全跟随草坡，零翘起！）+ 浅埋 18cm 边缘收口
      quad(verts, [alx, yAL, alz], [arx, yAR, arz], [brx, yBR, brz], [blx, yBL, blz], [0, 1, 0], baseCol, [0, 0]);
      quad(verts, [blx, yBL - 0.18, blz], [alx, yAL - 0.18, alz], [alx, yAL, alz], [blx, yBL, blz], [-rx, 0.1, -rz], edgeCol, [0, 0]);
      quad(verts, [arx, yAR - 0.18, arz], [brx, yBR - 0.18, brz], [brx, yBR, brz], [arx, yAR, arz], [rx, 0.1, rz], edgeCol, [0, 0]);

      // 2) 顺坡贴合的深灰青石板汀步（四角随草坡倾斜，每一块都完整清晰绝不埋地！）
      const ux = dx / segL, uz = dz / segL;
      const latOff = (i % 2 === 0 ? 0.10 : -0.10);
      const cx = mx + rx * latOff, cz = mz + rz * latOff;
      const sw = 0.44, sd = 0.62; // 单块石板 0.88m x 1.24m
      const p0 = [cx - ux * sw - rx * sd, cz - uz * sw - rz * sd];
      const p1 = [cx + ux * sw - rx * sd, cz + uz * sw - rz * sd];
      const p2 = [cx + ux * sw + rx * sd, cz + uz * sw + rz * sd];
      const p3 = [cx - ux * sw + rx * sd, cz - uz * sw + rz * sd];
      const stLift = hLift + 0.045;
      const q0 = [p0[0], H(p0[0], p0[1]) + stLift, p0[1]];
      const q1 = [p1[0], H(p1[0], p1[1]) + stLift, p1[1]];
      const q2 = [p2[0], H(p2[0], p2[1]) + stLift, p2[1]];
      const q3 = [p3[0], H(p3[0], p3[1]) + stLift, p3[1]];
      const sc = (i % 2 === 0) ? stCol1 : stCol2;
      quad(verts, q0, q3, q2, q1, [0, 1, 0], sc, [6, 0]);
      // 4cm 石板立体侧边厚度
      const sdCol = [sc[0] * 0.78, sc[1] * 0.78, sc[2] * 0.78];
      quad(verts, [q0[0], q0[1] - 0.05, q0[2]], [q1[0], q1[1] - 0.05, q1[2]], q1, q0, [-rx, 0, -rz], sdCol, [0, 0]);
      quad(verts, [q2[0], q2[1] - 0.05, q2[2]], [q3[0], q3[1] - 0.05, q3[2]], q3, q2, [rx, 0, rz], sdCol, [0, 0]);
      quad(verts, [q1[0], q1[1] - 0.05, q1[2]], [q2[0], q2[1] - 0.05, q2[2]], q2, q1, [ux, 0, uz], sdCol, [0, 0]);
      quad(verts, [q3[0], q3[1] - 0.05, q3[2]], [q0[0], q0[1] - 0.05, q0[2]], q0, q3, [-ux, 0, -uz], sdCol, [0, 0]);
    }
  })();
  // 建筑门口入户设施：宿舍楼铺设简洁入户坪 + 仅在正前方 30m 内拉 1 条笔直干净、止于马路路缘（绝不伸进路面、不被草穿模！）的入户水泥道；其余建筑配贴地入户台阶
  const placedDoorConns = [];
  for (const ds of pendingDoorSteps) {
    if (!ds.connectRoad) {
      // 非宿舍楼（教学附属A/B、教学楼等）：保持简洁贴地入户台阶，不乱拉水泥通道
      const gOut = H(ds.x + ds.nx * 2.2, ds.z + ds.nz * 2.2);
      const drop = Math.max(0.24, ds.baseY - gOut);
      const nSt = Math.max(2, Math.min(10, Math.round(drop / 0.22)));
      const botBase = gOut - 0.85;
      for (let st = 0; st < nSt; st++) {
        const frac = (st + 1) / nSt;
        const sx = ds.x + ds.nx * (0.48 + st * 0.36), sz = ds.z + ds.nz * (0.48 + st * 0.36);
        const topY = ds.baseY - drop * frac + 0.04;
        const hStep = Math.max(0.32, topY - botBase);
        addBox(verts, sx, botBase, sz, ds.dw + 0.9, hStep, 0.42, ds.edgeYaw, ds.stepCol, [0, 0]);
      }
      continue;
    }
    const startDist = 2.0;
    const lx0 = ds.x + ds.nx * startDist, lz0 = ds.z + ds.nz * startDist;
    const landY = Math.max(ds.baseY - 0.04, H(lx0, lz0) + 0.28);
    const landW = Math.max(5.4, ds.dw + 2.2);
    const landD = 3.8;
    // 1) 宿舍门口齐平水泥入户坪（深埋石砌基础绝不悬空，抬高高于草面杜绝绿草穿透）
    const minLandH = Math.min(H(ds.x, ds.z), H(lx0, lz0), H(lx0 + ds.nx * 1.8, lz0 + ds.nz * 1.8)) - 2.6;
    addBox(verts, lx0, minLandH, lz0, landW, (landY - minLandH), landD, ds.edgeYaw, [0.78, 0.77, 0.74], [8, 0]);
    addWalkDeck(lx0, lz0, landW + 0.2, landD + 0.2, ds.edgeYaw, landY + 0.03);

    // 2) 仅在正前方 (dirDot >= 0.58) 32m 内搜寻最近主干马路接入点，且 24m 内不重复拉多余条带，终点精准止于马路外缘绝不伸进路面！
    const dupNear = placedDoorConns.some(p => Math.hypot(p[0] - lx0, p[1] - lz0) < 24.0);
    if (dupNear) continue;

    let bestPt = null, bestScore = 1e9;
    for (let k = 0; k < builtRoadSegs.length; k++) {
      const s = builtRoadSegs[k];
      if (s.type !== 'asphalt' && s.type !== 'concrete') continue;
      const dx = lx0 - s.x0, dz = lz0 - s.z0;
      const along = Math.max(0, Math.min(s.len, dx * s.ux + dz * s.uz));
      const rx = s.x0 + s.ux * along, rz = s.z0 + s.uz * along;
      const ry = s.y0 + (s.y1 - s.y0) * (along / (s.len || 1));
      const dist = Math.hypot(rx - lx0, rz - lz0);
      if (dist > 32) continue;
      const dirDot = dist > 0.1 ? ((rx - lx0) * ds.nx + (rz - lz0) * ds.nz) / dist : 1;
      // 严禁斜拉歪通道：必须是正前方直通的马路！
      if (dirDot < 0.58) continue;
      const score = dist;
      if (score < bestScore) {
        bestScore = score;
        bestPt = { x: rx, z: rz, y: ry, dist, halfW: s.halfW };
      }
    }

    if (bestPt && bestPt.dist > bestPt.halfW + 2.2) {
      const p0x = lx0 + ds.nx * 1.5, p0z = lz0 + ds.nz * 1.5;
      const fdx = bestPt.x - p0x, fdz = bestPt.z - p0z;
      const fullLen = Math.hypot(fdx, fdz);
      // 终点精准收在马路外路缘处，彻底杜绝任何水泥三角刺进马路表面！
      const segLen = fullLen - (bestPt.halfW + 0.10);
      if (segLen > 1.4) {
        const ux = fdx / fullLen, uz = fdz / fullLen;
        const p1x = p0x + ux * segLen, p1z = p0z + uz * segLen;
        const dx = p1x - p0x, dz = p1z - p0z;
        const rx = -uz, rz = ux;
        const hw = 2.0;
        const steps = Math.max(2, Math.ceil(segLen / 3.8));
        const y0 = landY, y1 = bestPt.y - 0.01;
        const pts = [];
        for (let i = 0; i <= steps; i++) {
          const t = i / steps;
          const px = p0x + dx * t, pz = p0z + dz * t;
          const py = (i === 0) ? y0 : ((i === steps) ? y1 : Math.max(y0 + (y1 - y0) * t, H(px, pz) + 0.34));
          pts.push([px, py, pz]);
        }
        // 削平下方草皮，杜绝绿草穿透水泥道
        if (terrain.carveRoad) {
          terrain.carveRoad(pts.map(p => [p[0], p[2]]), pts.map(p => p[1] - 0.35), hw + 0.8);
        }
        for (let i = 0; i < steps; i++) {
          const a = pts[i], b = pts[i + 1];
          const mx = (a[0] + b[0]) * 0.5, mz = (a[2] + b[2]) * 0.5;
          if (inAnyBuilding(mx, mz, 0.15)) continue;
          const aL = [a[0] - rx * hw, a[1], a[2] - rz * hw], aR = [a[0] + rx * hw, a[1], a[2] + rz * hw];
          const bL = [b[0] - rx * hw, b[1], b[2] - rz * hw], bR = [b[0] + rx * hw, b[1], b[2] + rz * hw];
          const botA = Math.min(a[1] - 2.6, H(a[0], a[2]) - 2.2), botB = Math.min(b[1] - 2.6, H(b[0], b[2]) - 2.2);
          // 光滑连贯斜顶水泥路面
          quad(verts, aL, aR, bR, bL, [0, 1, 0], [0.78, 0.77, 0.74], [8, 0]);
          // 两侧实心梯形挡土护坡墙（平滑贴坡，零锯齿零浮空！）
          quad(verts, [bL[0], botB, bL[2]], [aL[0], botA, aL[2]], aL, bL, [-rx, 0.1, -rz], [0.58, 0.56, 0.52], [6, 0]);
          quad(verts, [aR[0], botA, aR[2]], [bR[0], botB, bR[2]], bR, aR, [rx, 0.1, rz], [0.58, 0.56, 0.52], [6, 0]);
        }
        addWalkRamp(p0x, p0z, y0 + 0.03, p1x, p1z, y1 + 0.03, hw + 0.2, true);
        placedDoorConns.push([lx0, lz0]);
      }
    }
  }

  // 中轴横穿主路(d=168)前后终极平整接平系统（在马路削填定稿后构建，精确读取 roadHeightAt 做到零凸起零草坡穿模！）：
  // 1) 东南侧下层双道台阶 (d=149..162.8) + 接平马路的水泥石板过渡广场 (d=161..164.2)
  // 2) 西北侧迎宾双道对齐楼梯 (d=172.6..203.5，按用户红线左右对称对齐，平顺接上沥青马路与下层石板广场！)
  // 3) 迎宾大道石板广场 (d=203..266) 与中央精装花坛
  (function buildFinalizedAxisRoadsAndStairs() {
    const stairCol = [0.74, 0.70, 0.64];
    const wallCol = [0.83, 0.80, 0.74];
    const slabCol = [0.76, 0.72, 0.65];
    const grassCol = [0.22, 0.46, 0.18];

    // 精确读取中轴横向沥青主路(d=168)的最终完成标高
    const roadY_C = roadHeightAt(...axPt(168, 0));
    const roadY_L = roadHeightAt(...axPt(168, -10.8));
    const roadY_R = roadHeightAt(...axPt(168, 10.8));
    const roadY_SE = Math.max(roadY_C, roadY_L, roadY_R) + 0.02;

    // 1) 东南侧（中层广场 d=149 -> 接平横向沥青马路东南边 d=163.6）：
    //    铺满直抵两栋教学楼墙根的水泥石板过渡平台，彻底消除图1/图2中下层台阶与楼之间的绿沟缝！
    buildAxisPlaza(150.0, 164.2, 27.8, slabCol, (x, z) => Math.max(roadY_SE, H(x, z) + 0.34), 3.0);
    addWalkDeck(...axPt(157.0, 0), 55.6, 14.5, AX_YAW, roadY_SE);
    // 下层双道发光台阶（d=149.2..161.4，严丝合缝连接 midPlazaY 与 roadY_SE！）
    const N_LO = 10;
    const dLo0 = 149.2, dLo1 = 161.4;
    for (let i = 0; i < N_LO; i++) {
      const t = i / (N_LO - 1);
      const d = dLo0 + t * (dLo1 - dLo0);
      const linY = midPlazaY + (roadY_SE - midPlazaY) * t;
      const [cx, cz] = axPt(d, 0);
      const [lpx, lpz] = axPt(d, -10.8), [rpx, rpz] = axPt(d, 10.8);
      const y = Math.max(linY, H(cx, cz) + 0.38, H(lpx, lpz) + 0.38, H(rpx, rpz) + 0.38);
      const treadD = (dLo1 - dLo0) / N_LO + 0.24;
      for (const side of [-1, 1]) {
        const [sx, sz] = axPt(d, side * 10.8);
        addBox(verts, sx, y - 2.2, sz, 10.6, 2.24, treadD, AX_YAW, stairCol, [0, 0]);
        // 左右两侧石砌栏板收边
        const [w1x, w1z] = axPt(d, side * 5.25);
        const [w2x, w2z] = axPt(d, side * 16.35);
        addBox(verts, w1x, y - 1.8, w1z, 0.58, 2.26, treadD + 0.1, AX_YAW, wallCol, [0, 0]);
        addBox(verts, w2x, y - 1.8, w2z, 0.58, 2.26, treadD + 0.1, AX_YAW, wallCol, [0, 0]);
      }
      if (i % 3 === 1) {
        addBox(verts, cx, y - 2.0, cz, 9.6, 2.15, treadD * 3.1, AX_YAW, grassCol, [0, 0]);
        addShrubCluster(cx, y + 0.18, cz, 1.05, [0.15, 0.38, 0.14], [0.24, 0.50, 0.18]);
      }
    }
    addWalkRamp(...axPt(dLo0, 0), midPlazaY + 0.04, ...axPt(dLo1, 0), roadY_SE + 0.04, 16.8);

    // 辅助函数：四角独立采样最终路面标高的严格贴地斑马线条（零浮空、零厚块投影！）
    function addSlopedZebra(dCenter, latMin, latMax, stepLat) {
      const halfW = 0.32, halfD = 2.15;
      for (let zLat = latMin; zLat <= latMax + 0.01; zLat += stepLat) {
        const p0 = axPt(dCenter - halfD, zLat - halfW);
        const p1 = axPt(dCenter - halfD, zLat + halfW);
        const p2 = axPt(dCenter + halfD, zLat + halfW);
        const p3 = axPt(dCenter + halfD, zLat - halfW);
        const y0 = roadHeightAt(p0[0], p0[1]) + 0.024;
        const y1 = roadHeightAt(p1[0], p1[1]) + 0.024;
        const y2 = roadHeightAt(p2[0], p2[1]) + 0.024;
        const y3 = roadHeightAt(p3[0], p3[1]) + 0.024;
        quad(verts, [p0[0], y0, p0[1]], [p3[0], y3, p3[1]], [p2[0], y2, p2[1]], [p1[0], y1, p1[1]], [0, 1, 0], [0.95, 0.95, 0.93], [0, 0]);
      }
    }
    // 1) 图书馆楼梯正下方斑马线（d=54，四角顺坡紧贴最终沥青路面！）
    addSlopedZebra(54, -11.0, 11.0, 1.55);
    // 2) 迎宾大道横向沥青马路斑马线（d=168，四角顺坡紧贴最终沥青路面！）
    addSlopedZebra(168, -14.0, 14.0, 1.60);

    // 2) 西北侧迎宾大道石板广场（d=202.5..264，配深埋实心毛石大地基盒体托底，与一号新校门内外绝对水平对齐，彻底杜绝任何角度浮空纸片！）
    const welcomeFlatY = Math.max(H(...axPt(260, 0)) + 0.30, roadHeightAt(...axPt(274, 0)) - 0.005);
    const welcomePlazaY = () => welcomeFlatY;
    const [wpCx, wpCz] = axPt(233.0, 0);
    const wpBot = welcomeFlatY - 5.2;
    addBox(verts, wpCx, wpBot, wpCz, 44.2, (welcomeFlatY - 0.02) - wpBot, 61.5, AX_YAW, [0.60, 0.58, 0.54], [6, 0]);
    buildAxisPlaza(202.5, 263.5, 22.0, slabCol, welcomePlazaY);
    for (let d = 204; d <= 262; d += 10) {
      const [px, pz] = axPt(d, 0);
      addWalkDeck(px, pz, 44.5, 11.5, AX_YAW, welcomeFlatY);
    }

    // 2b) 一号校门入口蓝翼人行闸机阵列 + 中间水平红白电动道闸杆（左右严丝合缝居中对齐在同一水平广场面上！）
    const gateFloorY = welcomePlazaY(...axPt(260, 0), 260) + 0.01;
    const gSteel = [0.68, 0.72, 0.76], gDark = [0.16, 0.19, 0.23], gFlapBlue = [0.10, 0.44, 0.88];
    const gWarnYel = [0.95, 0.76, 0.12], gBarRed = [0.88, 0.18, 0.16], gBarWhite = [0.96, 0.96, 0.95];
    for (const side of [-1, 1]) {
      // 每侧 4 台不锈钢蓝翼人行闸机（左右严格对称对齐在 d=260.0 与 gateFloorY 上！）
      for (let gi = 0; gi < 4; gi++) {
        const lat = side * (12.4 - gi * 1.18);
        const [gx, gz] = axPt(260.0, lat);
        addBox(verts, gx, gateFloorY, gz, 0.34, 0.12, 1.48, AX_YAW, gi % 2 ? gWarnYel : gDark, [0, 0]);
        addBox(verts, gx, gateFloorY + 0.12, gz, 0.26, 0.96, 1.38, AX_YAW, gSteel, [0, 0]);
        addBox(verts, gx, gateFloorY + 1.08, gz, 0.24, 0.05, 1.30, AX_YAW, gDark, [0, 0]);
        if (gi < 3) {
          const [fx, fz] = axPt(260.0, lat - side * 0.59);
          addBox(verts, fx, gateFloorY + 0.34, fz, 0.54, 0.56, 0.08, AX_YAW, gFlapBlue, [0, 0]);
        }
      }
      // 车行道电动道闸机箱 + 正常水平笔直红白相间道闸横杆（与左右门禁完全一线对齐！）
      const [bx, bz] = axPt(260.0, side * 6.8);
      addBox(verts, bx, gateFloorY, bz, 0.62, 0.14, 0.72, AX_YAW, gWarnYel, [0, 0]);
      addBox(verts, bx, gateFloorY + 0.14, bz, 0.44, 1.10, 0.42, AX_YAW, gDark, [0, 0]);
      addBox(verts, bx, gateFloorY + 1.24, bz, 0.48, 0.14, 0.46, AX_YAW, gSteel, [0, 0]);
      // 7 节连续水平红白相间道闸横杆（水平笔直向中央伸展，中间留出小通道与隔离柱对齐！）
      for (let s = 0; s < 7; s++) {
        const [rx, rz] = axPt(260.0, side * (6.20 - s * 0.78));
        addBox(verts, rx, gateFloorY + 0.96, rz, 0.78, 0.11, 0.08, AX_YAW, (s % 2 === 0 ? gBarRed : gBarWhite), [0, 0]);
      }
    }
    // 车行道中央不锈钢隔离立柱（与两侧闸机/道闸一线居中对齐）
    const [midBx, midBz] = axPt(260.0, 0);
    addBox(verts, midBx, gateFloorY, midBz, 0.14, 0.98, 0.14, AX_YAW, gSteel, [0, 0]);
    addBox(verts, midBx, gateFloorY + 0.98, midBz, 0.18, 0.10, 0.18, AX_YAW, gWarnYel, [0, 0]);

    // 3) 西北侧对称双道迎宾步梯（用户红线精准位置：d=172.6..203.2，lat=±10.8，各宽 7.4m，
    //    与马路对面下层台阶完美居中对齐，顶端与沥青马路齐平、底端与迎宾石板广场无缝衔接！）
    const dStTop = 172.8, dStBot = 203.2;
    const stairW2 = 7.4;
    const N_WEL = 18;
    for (const side of [-1, 1]) {
      const latC = side * 10.8;
      const yTop = roadHeightAt(...axPt(171.8, latC)) + 0.02;
      const [botX, botZ] = axPt(dStBot + 0.5, latC);
      const yBot = welcomePlazaY(botX, botZ, dStBot + 0.5);

      // 顶端接平沥青马路的平整水泥石板过渡台（d=171.8..174.0）
      const [ltX, ltZ] = axPt(172.9, latC);
      addBox(verts, ltX, yTop - 2.4, ltZ, stairW2 + 1.2, 2.42, 2.6, AX_YAW, slabCol, [8, 0]);
      addWalkDeck(ltX, ltZ, stairW2 + 1.4, 2.8, AX_YAW, yTop + 0.02);

      // 18 级对称精装石材阶梯 + 两侧平整石砌栏板 + 夜景金色踏步灯带
      const treadD = (dStBot - dStTop) / N_WEL + 0.24;
      for (let i = 0; i < N_WEL; i++) {
        const t = (i + 0.5) / N_WEL;
        const d = dStTop + t * (dStBot - dStTop);
        const [sx, sz] = axPt(d, latC);
        const [e1x, e1z] = axPt(d, latC - stairW2 * 0.5);
        const [e2x, e2z] = axPt(d, latC + stairW2 * 0.5);
        const linY = yTop + (yBot - yTop) * t;
        const y = Math.max(linY, H(sx, sz) + 0.22, H(e1x, e1z) + 0.22, H(e2x, e2z) + 0.22);
        const baseD = Math.max(1.8, y - Math.min(H(sx, sz), H(e1x, e1z), H(e2x, e2z)) + 1.2);
        // 台阶主体
        addBox(verts, sx, y - baseD, sz, stairW2, baseD, treadD, AX_YAW, stairCol, [0, 0]);
        // 两侧平整对称石砌栏板（美观收边，高度统一）
        for (const wSide of [-1, 1]) {
          const [wx, wz] = axPt(d, latC + wSide * (stairW2 * 0.5 + 0.32));
          addBox(verts, wx, y - baseD, wz, 0.58, baseD + 0.52, treadD + 0.08, AX_YAW, wallCol, [0, 0]);
          addBox(verts, wx, y + 0.52, wz, 0.66, 0.10, treadD + 0.10, AX_YAW, [0.89, 0.86, 0.80], [0, 0]);
        }
      }
      // 梯口首尾点缀草坪灯柱
      addBollard(...axPt(dStTop + 0.5, latC + side * (stairW2 * 0.5 + 1.0)));
      addBollard(...axPt(dStBot - 0.5, latC + side * (stairW2 * 0.5 + 1.0)));
      // 注册平滑可行走斜坡表面
      addWalkRamp(...axPt(dStTop, latC), yTop + 0.03, ...axPt(dStBot, latC), yBot + 0.03, stairW2 * 0.5 + 0.3);
    }

    // 4) 迎宾大道中央精装矩形草坪花坛 + 彩色绿篱 + 白色圆球草坪灯 + 新校门内正中央「吉山」黄蜡石景石与造型罗汉松（1:1 还原实拍图！）
    for (let d = 208; d <= 244; d += 12) {
      const [gx, gz] = axPt(d, 0);
      const gy = welcomePlazaY(gx, gz, d);
      // 白色石材草坪路缘框 + 绿草坪
      addBox(verts, gx, gy - 0.16, gz, 14.1, 0.44, 11.2, AX_YAW, [0.85, 0.83, 0.78], [0, 0]);
      addBox(verts, gx, gy - 0.12, gz, 13.5, 0.48, 10.6, AX_YAW, [0.22, 0.48, 0.17], [0, 0]);
      if (d < 244) {
        const hedgeCol = ((d - 208) % 24 === 0) ? [0.42, 0.16, 0.24] : [0.28, 0.54, 0.16];
        addBox(verts, gx, gy + 0.32, gz, 11.2, 0.45, 2.2, AX_YAW, hedgeCol, [0, 0]);
      }
      for (const latB of [-5.2, 5.2]) {
        const [bx, bz] = axPt(d + 2.5, latB);
        const by = welcomePlazaY(bx, bz, d + 2.5);
        addBox(verts, bx, by + 0.25, bz, 0.38, 0.38, 0.38, 0, [1.0, 0.98, 0.92], [5, 1.1]);
      }
    }
    // 新校门里面正中间「吉山」黄褐景石（d=245, lat=0，面朝西北校门入口，背后矗立造型罗汉松！）
    const [jsx, jsz] = axPt(245.2, 0);
    const jsy = welcomePlazaY(jsx, jsz, 245.2) + 0.32;
    const rockA = [0.76, 0.57, 0.24], rockB = [0.68, 0.49, 0.20], rockC = [0.82, 0.63, 0.28];
    // 不规则梯形堆叠自然大黄蜡石造型（底宽 5.2m、顶收窄 2.6m、高 2.55m）
    addBox(verts, jsx, jsy - 0.1, jsz, 5.2, 0.95, 1.75, AX_YAW, rockB, [6, 0]);
    addBox(verts, jsx, jsy + 0.85, jsz, 4.3, 0.88, 1.55, AX_YAW, rockA, [6, 0]);
    addBox(verts, jsx, jsy + 1.70, jsz, 3.1, 0.65, 1.30, AX_YAW, rockC, [6, 0]);
    addBox(verts, jsx, jsy + 2.28, jsz, 1.9, 0.32, 1.00, AX_YAW, rockA, [6, 0]);
    addSolidBoxCollider(jsx, jsz, 5.3, 2.0, AX_YAW, '吉山景石');
    if (signage) {
      signage.addSignQuad(jsx + AX_NWX * 0.86, jsy + 1.22, jsz + AX_NWZ * 0.86, 3.6, 1.48, AX_NWX, AX_NWZ, 'stone_jishan', 0.22);
    }
    // 景石前方夜间暖金投射地灯
    for (const latL of [-1.6, 1.6]) {
      const [flx, flz] = axPt(247.4, latL);
      addBox(verts, flx, jsy + 0.02, flz, 0.26, 0.14, 0.26, AX_YAW, [0.18, 0.20, 0.22], [0, 0]);
      addBox(verts, flx, jsy + 0.14, flz, 0.20, 0.06, 0.20, AX_YAW, [1.0, 0.88, 0.56], [5, 1.4]);
    }
    addTerrainDiscDecal(lightVerts, jsx + AX_NWX * 1.4, jsz + AX_NWZ * 1.4, 0.25, 7.5, [1.0, 0.84, 0.46, 0.52], [1.0, 0.72, 0.32, 0.0], 12);
    // 景石正后方标志性层叠造型罗汉松（实拍图背景！）
    const [ptx, ptz] = axPt(241.6, 0.2);
    const pty = welcomePlazaY(ptx, ptz, 241.6) + 0.32;
    addBox(verts, ptx, pty - 0.1, ptz, 0.42, 4.4, 0.42, AX_YAW, [0.34, 0.24, 0.16], [0, 0]);
    const pinePads = [
      [0.0, 2.35, 1.85, 0.52],
      [-0.55, 3.15, 1.55, 0.48],
      [0.48, 3.75, 1.45, 0.46],
      [-0.15, 4.55, 1.35, 0.62],
      [0.0, 5.25, 0.88, 0.58]
    ];
    for (const [latOff, hOff, rad, thick] of pinePads) {
      const [px, pz] = axPt(241.6, 0.2 + latOff);
      addBox(verts, px, pty + hOff, pz, rad * 2.0, thick, rad * 1.75, AX_YAW, [0.11, 0.27, 0.11], [11, 0.4]);
      addBox(verts, px, pty + hOff + thick * 0.6, pz, rad * 1.5, thick * 0.6, rad * 1.3, AX_YAW, [0.16, 0.36, 0.14], [11, 0.6]);
    }
  })();

  // 4号食堂实拍精修（对照夜景实拍图：顶檐「四号食堂」深色立体字 + 西南立面 2-3F 暖砂岩柱廊与通透暖白明窗 + 东南长立面双层明窗 + 1F 商铺门厅绿光出口灯 + 门前行道小树）
  (function buildCanteen4Details() {
    const c4 = findB('4号食堂');
    if (!c4 || !c4.ring || c4.ring.length < 4) return;
    const baseY = c4.baseY;
    const hTotal = c4.h || 9.3;
    const stone = [0.86, 0.80, 0.70], stoneLt = [0.91, 0.86, 0.76], darkBand = [0.20, 0.22, 0.26];
    const warmWin = [1.0, 0.95, 0.82];

    function decorateFacade(pA, pB, isShortFront) {
      const dx = pB[0] - pA[0], dz = pB[1] - pA[1];
      const len = Math.hypot(dx, dz);
      const ux = dx / len, uz = dz / len;
      // 计算朝外法线（远离建筑中心）
      let nx = -uz, nz = ux;
      const mx = (pA[0] + pB[0]) * 0.5, mz = (pA[1] + pB[1]) * 0.5;
      if ((mx - c4.cx) * nx + (mz - c4.cz) * nz < 0) { nx = -nx; nz = -nz; }
      const fYaw = Math.atan2(uz, ux);
      const pt = (t, out) => [pA[0] + dx * t + nx * out, pA[1] + dz * t + nz * out];

      // 1F/2F 与 2F/3F 深灰楼层压顶横梁 + 屋顶暖砂岩高檐口
      for (const flY of [3.15, 6.20]) {
        const [bx, bz] = pt(0.5, 0.26);
        addBox(verts, bx, baseY + flY, bz, len - 1.6, 0.42, 0.44, fYaw, darkBand, [0, 0]);
      }
      const [fx, fz] = pt(0.5, 0.30);
      addBox(verts, fx, baseY + hTotal - 0.15, fz, len + 0.6, 1.55, 0.62, fYaw, stoneLt, [0, 0]);

      if (isShortFront) {
        // 顶檐右侧「四号食堂」深褐黑立体大字招牌（实拍图同位置！）
        if (signage) {
          const [sx, sz] = pt(0.36, 0.64);
          signage.addSignQuad(sx, baseY + hTotal + 0.62, sz, 9.6, 1.95, nx, nz, 'canteen4_sign', 0.18);
        }
        // 5 根通高暖砂岩方柱廊（1F-3F 贯通，营造实拍图进深柱廊感）
        const bays = 5;
        for (let k = 0; k <= bays; k++) {
          const t = 0.08 + (k / bays) * 0.84;
          const [px, pz] = pt(t, 0.48);
          addBox(verts, px, baseY - 0.6, pz, 0.92, hTotal + 0.6, 0.96, fYaw, stone, [0, 0]);
          if (k < bays) {
            const tm = 0.08 + ((k + 0.5) / bays) * 0.84;
            const bayW = (len * 0.84 / bays) - 1.05;
            // 2F & 3F 敞亮暖白发光大窗面（夜晚如实拍图般灯火通明！）
            for (const wy of [3.62, 6.66]) {
              const [wx, wz] = pt(tm, 0.12);
              addBox(verts, wx, baseY + wy, wz, bayW, 2.45, 0.14, fYaw, warmWin, [7, 1.45]);
            }
            // 1F 深色玻璃商铺入口 + 绿色安全出口/门店指示微光
            const [dx1, dz1] = pt(tm, 0.14);
            addBox(verts, dx1, baseY + 0.05, dz1, bayW, 2.95, 0.16, fYaw, [0.12, 0.16, 0.20], [0, 0]);
            if (k % 2 === 1) {
              const [ex, ez] = pt(tm, 0.26);
              addBox(verts, ex, baseY + 2.45, ez, 0.52, 0.24, 0.12, fYaw, [0.14, 0.96, 0.48], [5, 1.25]);
            }
          }
        }
        // 门前紧贴建筑墙根的 3.4m 窄幅人行步坪（绝不伸出压上门口斜坡马路，彻底杜绝路面翘起！）+ 3 株小行道树 + 夜间暖白光斑
        const [apX, apZ] = pt(0.5, 1.9);
        addBox(verts, apX, baseY - 2.4, apZ, len + 0.6, 2.42, 3.6, fYaw, [0.76, 0.74, 0.70], [8, 0]);
        addWalkDeck(apX, apZ, len + 0.8, 3.8, fYaw, baseY + 0.03);
        for (const tTree of [0.24, 0.52, 0.78]) {
          const [tx, tz] = pt(tTree, 2.2);
          addBox(verts, tx, baseY - 0.1, tz, 0.22, 1.4, 0.22, 0, [0.86, 0.86, 0.83], [0, 0]);
          addBox(verts, tx, baseY + 1.3, tz, 0.18, 1.8, 0.18, 0, [0.34, 0.24, 0.16], [0, 0]);
          addShrubCluster(tx, baseY + 3.1, tz, 1.45, [0.14, 0.36, 0.13], [0.24, 0.48, 0.17]);
        }
        const [lx, lz] = pt(0.5, 5.5);
        addTerrainDiscDecal(lightVerts, lx, lz, 0.24, 16.0, [1.0, 0.93, 0.78, 0.55], [1.0, 0.85, 0.62, 0.0], 14);
      } else {
        // 东南长立面：10 跨连续 2F & 3F 暖白明窗 + 暖砂岩竖挺 + 1F 商铺暗窗
        const bays = 10;
        for (let k = 0; k <= bays; k++) {
          const t = 0.04 + (k / bays) * 0.92;
          const [px, pz] = pt(t, 0.32);
          addBox(verts, px, baseY - 0.6, pz, 0.62, hTotal + 0.5, 0.55, fYaw, stone, [0, 0]);
          if (k < bays) {
            const tm = 0.04 + ((k + 0.5) / bays) * 0.92;
            const bayW = (len * 0.92 / bays) - 0.72;
            for (const wy of [3.62, 6.66]) {
              const [wx, wz] = pt(tm, 0.14);
              addBox(verts, wx, baseY + wy, wz, bayW, 2.40, 0.14, fYaw, warmWin, [7, 1.42]);
            }
            const [dx1, dz1] = pt(tm, 0.14);
            addBox(verts, dx1, baseY + 0.05, dz1, bayW, 2.95, 0.16, fYaw, [0.13, 0.16, 0.19], [0, 0]);
          }
        }
        const [lx, lz] = pt(0.5, 5.0);
        addTerrainDiscDecal(lightVerts, lx, lz, 0.24, 18.0, [1.0, 0.92, 0.76, 0.48], [1.0, 0.84, 0.60, 0.0], 14);
      }
    }

    // ring[2]->ring[3] 为西南短立面（正面朝向弯道），ring[1]->ring[2] 为东南长立面（朝向环岛）
    decorateFacade(c4.ring[2], c4.ring[3], true);
    decorateFacade(c4.ring[1], c4.ring[2], false);
  })();

  // 四岭「风雨球馆」（原四岭配套A，1:1 复刻实拍图：四周高大暖砂岩方柱全通透可步入 + 白色钢结构网架顶棚 + 35盏高棚LED圆灯 +
  // 珊瑚红底翠绿球场：双联超大篮球场(4座黑液压篮架) + 标准排球场(高网) + 3片标准羽毛球场(实拍同款黄配重网柱) + 红棚自动售货机器材室！）
  (function buildFengyuSportsPavilion() {
    const b = scene.buildings.find(x => x.name === '风雨球馆');
    if (!b || !b.ring || b.ring.length < 4) return;
    const p0 = b.ring[0], p1 = b.ring[1], p2 = b.ring[2], p3 = b.ring[3];
    const cx = (p0[0] + p1[0] + p2[0] + p3[0]) * 0.25;
    const cz = (p0[1] + p1[1] + p2[1] + p3[1]) * 0.25;
    const lenX = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]); // ~63.8m
    const lenZ = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]); // ~42.1m
    const ux = (p1[0] - p0[0]) / lenX, uz = (p1[1] - p0[1]) / lenX;
    const vx = -uz, vz = ux; // 朝向东南（4号食堂与马路侧）
    const yaw = Math.atan2(uz, ux);
    const toW = (lx, lz) => [cx + lx * ux + lz * vx, cz + lx * uz + lz * vz];

    const baseY = (preBaseY.has(b) ? preBaseY.get(b) : H(cx, cz)) + 0.10;
    const roofH = 10.4;
    const stone = [0.87, 0.82, 0.73], stoneLt = [0.92, 0.88, 0.79];
    const trussW = [0.90, 0.91, 0.92], ceilingW = [0.94, 0.95, 0.94];
    const redFloor = [0.78, 0.30, 0.22], greenCourt = [0.14, 0.62, 0.40], white = [0.96, 0.97, 0.98];
    const darkSteel = [0.16, 0.18, 0.22], postYel = [0.92, 0.68, 0.10];

    // 1. 实心深埋台基 + 全馆珊瑚红防滑塑胶大地面（100% 开放可自由走进来打球！并严禁馆内刷新任何树木草簇！）
    addNoFoliageBox(cx, cz, lenX + 5.0, lenZ + 5.0, yaw);
    addBox(verts, cx, baseY - 3.8, cz, lenX + 0.8, 3.82, lenZ + 0.8, yaw, [0.60, 0.58, 0.54], [6, 0]);
    addWalkDeck(cx, cz, lenX + 0.6, lenZ + 0.6, yaw, baseY + 0.05);
    const fA = toW(-lenX * 0.5, -lenZ * 0.5), fB = toW(lenX * 0.5, -lenZ * 0.5);
    const fC = toW(lenX * 0.5, lenZ * 0.5), fD = toW(-lenX * 0.5, lenZ * 0.5);
    quad(verts, [fA[0], baseY + 0.02, fA[1]], [fD[0], baseY + 0.02, fD[1]], [fC[0], baseY + 0.02, fC[1]], [fB[0], baseY + 0.02, fB[1]], [0, 1, 0], redFloor, [0, 0]);

    // 2. 四周高大暖砂岩结构方柱（每根独立碰撞，柱间完全通透望见夜空与校园！）+ 外围低矮安全护栏
    const colXs = [-30.6, -18.4, -6.1, 6.1, 18.4, 30.6];
    for (const lx of colXs) {
      for (const lz of [-19.8, 19.8]) {
        const [px, pz] = toW(lx, lz);
        addBox(verts, px, baseY - 0.2, pz, 1.45, roofH + 0.2, 1.45, yaw, stone, [0, 0]);
        addSolidBoxCollider(px, pz, 1.55, 1.55, yaw, '风雨球馆立柱');
      }
    }
    for (const lz of [-6.8, 6.8]) {
      for (const lx of [-30.6, 30.6]) {
        const [px, pz] = toW(lx, lz);
        addBox(verts, px, baseY - 0.2, pz, 1.45, roofH + 0.2, 1.45, yaw, stone, [0, 0]);
        addSolidBoxCollider(px, pz, 1.55, 1.55, yaw, '风雨球馆立柱');
      }
    }
    // 北/东/西外沿低矮安全栏杆（南侧面向 4 号食堂与主路留出宽阔无障碍进出通道！）
    const [nrX, nrZ] = toW(0, -20.2);
    addBox(verts, nrX, baseY + 0.96, nrZ, lenX - 2.0, 0.08, 0.08, yaw, darkSteel, [0, 0]);
    const [erX, erZ] = toW(31.0, 0);
    addBox(verts, erX, baseY + 0.96, erZ, 0.08, 0.08, lenZ - 2.0, yaw, darkSteel, [0, 0]);

    // 3. 标志性大跨度白色钢结构网架屋顶 + 暖砂岩高檐口 + 「风雨球馆」立体招牌 + 35 盏高亮圆盘高棚 LED 灯（照亮全馆！）
    addBox(verts, cx, baseY + roofH, cz, lenX + 1.4, 0.42, lenZ + 1.4, yaw, ceilingW, [0, 0]);
    // 四周暖砂岩檐口压梁
    for (const lz of [-20.8, 20.8]) {
      const [bx, bz] = toW(0, lz);
      addBox(verts, bx, baseY + roofH - 0.45, bz, lenX + 1.8, 1.35, 0.65, yaw, stoneLt, [0, 0]);
    }
    for (const lx of [-31.6, 31.6]) {
      const [bx, bz] = toW(lx, 0);
      addBox(verts, bx, baseY + roofH - 0.45, bz, 0.65, 1.35, lenZ + 1.8, yaw, stoneLt, [0, 0]);
    }
    if (signage) {
      const [sgX, sgZ] = toW(0, 21.20);
      signage.addSignQuad(sgX, baseY + roofH + 0.22, sgZ, 11.5, 1.55, vx, vz, 'fengyu_sign', 0.25);
      const [sg2X, sg2Z] = toW(-32.02, 0);
      signage.addSignQuad(sg2X, baseY + roofH + 0.22, sg2Z, 11.5, 1.55, -ux, -uz, 'fengyu_sign', 0.25);
    }
    // 室内顶部白色钢网架纵横主桁架梁（1:1 复刻 3 张实拍图的网架天花质感！）
    for (let j = -2; j <= 2; j++) {
      const [tx, tz] = toW(0, j * 8.2);
      addBox(verts, tx, baseY + roofH - 0.82, tz, lenX - 1.2, 0.18, 0.16, yaw, trussW, [0, 0]);
      addBox(verts, tx, baseY + roofH - 0.22, tz, lenX - 1.2, 0.16, 0.16, yaw, trussW, [0, 0]);
    }
    for (let i = -4; i <= 4; i++) {
      const [tx, tz] = toW(i * 7.2, 0);
      addBox(verts, tx, baseY + roofH - 0.82, tz, 0.16, 0.18, lenZ - 1.2, yaw, trussW, [0, 0]);
      addBox(verts, tx, baseY + roofH - 0.22, tz, 0.16, 0.16, lenZ - 1.2, yaw, trussW, [0, 0]);
    }
    // 7 x 5 = 35 盏高棚圆盘 LED 照明灯（晚上灯火通明、球场翠绿亮眼！）
    for (let i = -3; i <= 3; i++) {
      for (let j = -2; j <= 2; j++) {
        const [lx, lz] = toW(i * 8.6, j * 7.8);
        addBox(verts, lx, baseY + roofH - 0.96, lz, 0.72, 0.14, 0.72, yaw, [1.0, 0.98, 0.94], [5, 1.85]);
      }
    }
    for (const [gx, gz] of [[-18, 0], [0, 0], [18, 0]]) {
      const [lx, lz] = toW(gx, gz);
      addTerrainDiscDecal(lightVerts, lx, lz, 0.25, 22.0, [0.98, 0.99, 1.0, 0.48], [0.90, 0.95, 1.0, 0.0], 14);
    }

    // 4. 西北角实拍同款「器材值班室 + 红雨棚自动售货机 + 绿色安全出口灯」（同时承载「风雨球馆」主名牌标签！）
    const [rmX, rmZ] = toW(-26.2, -16.8);
    addBox(verts, rmX, baseY, rmZ, 8.2, 3.6, 5.0, yaw, stoneLt, [0, 0]);
    addBox(verts, rmX + vx * 2.55, baseY + 3.05, rmZ + vz * 2.55, 0.52, 0.22, 0.10, yaw, [0.14, 0.96, 0.48], [5, 1.3]);
    // 标志性小红棚 + 发光白色饮料自动售货机（图 2 右下 & 图 3 左后同款！）
    const [vmX, vmZ] = toW(-21.2, -18.0);
    addBox(verts, vmX, baseY, vmZ, 1.6, 2.2, 1.1, yaw, [0.94, 0.95, 0.97], [0, 0]);
    addBox(verts, vmX + vx * 0.58, baseY + 0.55, vmZ + vz * 0.58, 1.25, 1.35, 0.08, yaw, [0.96, 0.99, 1.0], [5, 1.35]);
    addBox(verts, vmX + vx * 0.28, baseY + 2.38, vmZ + vz * 0.28, 2.4, 0.22, 1.45, yaw, [0.84, 0.14, 0.16], [0, 0]);
    addSolidBoxCollider(rmX, rmZ, 8.4, 5.2, yaw, '风雨球馆', true, baseY, baseY + roofH);

    const cy = baseY + 0.05;
    function drawGreenRect(lcx, lcz, w, d) {
      const a = toW(lcx - w * 0.5, lcz - d * 0.5), bP = toW(lcx + w * 0.5, lcz - d * 0.5);
      const cP = toW(lcx + w * 0.5, lcz + d * 0.5), dP = toW(lcx - w * 0.5, lcz + d * 0.5);
      quad(verts, [a[0], cy, a[1]], [dP[0], cy, dP[1]], [cP[0], cy, cP[1]], [bP[0], cy, bP[1]], [0, 1, 0], greenCourt, [0, 0]);
      // 白色外框边线
      const [tX, tZ] = toW(lcx, lcz - d * 0.5), [bX, bZ] = toW(lcx, lcz + d * 0.5);
      const [lX, lZ] = toW(lcx - w * 0.5, lcz), [rX, rZ] = toW(lcx + w * 0.5, lcz);
      addBox(verts, tX, cy + 0.01, tZ, w, 0.02, 0.10, yaw, white, [0, 0]);
      addBox(verts, bX, cy + 0.01, bZ, w, 0.02, 0.10, yaw, white, [0, 0]);
      addBox(verts, lX, cy + 0.01, lZ, 0.10, 0.02, d, yaw, white, [0, 0]);
      addBox(verts, rX, cy + 0.01, rZ, 0.10, 0.02, d, yaw, white, [0, 0]);
    }

    // 5a. 超大双联篮球场区（占球馆西半部超 55% 面积：2 片并排 14.6m x 27.6m 标准大篮球场 + 4 座实拍同款黑色液压移动大篮架！）
    for (const bcX of [-20.2, -3.4]) {
      drawGreenRect(bcX, 1.2, 14.6, 27.6);
      // 中线 + 两端珊瑚红三秒区漆面
      const [mcX, mcZ] = toW(bcX, 1.2);
      addBox(verts, mcX, cy + 0.015, mcZ, 14.6, 0.02, 0.10, yaw, white, [0, 0]);
      for (const endS of [-1, 1]) {
        const [kX, kZ] = toW(bcX, 1.2 + endS * 10.8);
        addBox(verts, kX, cy + 0.01, kZ, 4.9, 0.015, 5.8, yaw, redFloor, [0, 0]);
        // 实拍图 2 同款「黑色重型液压移动篮球架」（梯形黑配重底座 + 黑色前伸臂 + 透明白框篮板 + 橙色篮筐！）
        const bz = 1.2 + endS * 14.8;
        const [hX, hZ] = toW(bcX, bz);
        addBox(verts, hX, baseY + 0.04, hZ, 1.25, 0.95, 1.85, yaw, darkSteel, [0, 0]);
        const [pX, pZ] = toW(bcX, bz - endS * 0.45);
        addBox(verts, pX, baseY + 0.95, pZ, 0.34, 2.25, 0.34, yaw, darkSteel, [0, 0]);
        const [aX, aZ] = toW(bcX, bz - endS * 1.15);
        addBox(verts, aX, baseY + 3.05, aZ, 0.24, 0.22, 1.55, yaw, darkSteel, [0, 0]);
        const [bbX, bbZ] = toW(bcX, bz - endS * 1.88);
        addBox(verts, bbX, baseY + 2.75, bbZ, 1.85, 1.08, 0.09, yaw, white, [0, 0]);
        addBox(verts, bbX, baseY + 2.82, bbZ, 1.65, 0.88, 0.11, yaw, [0.76, 0.84, 0.90], [0, 0]);
        const [rmX2, rmZ2] = toW(bcX, bz - endS * 2.18);
        addBox(verts, rmX2, baseY + 2.95, rmZ2, 0.48, 0.06, 0.48, yaw, [0.94, 0.36, 0.12], [0, 0]);
      }
    }

    // 5b. 标准排球场（东北区 lx=+8..+26, lz=-16..-6.5：18m x 9m 翠绿塑胶排球场 + 高耸排球网柱与 2.35m 高白沿排球网！）
    drawGreenRect(17.2, -11.4, 18.0, 9.0);
    const [vmMidX, vmMidZ] = toW(17.2, -11.4);
    addBox(verts, vmMidX, cy + 0.015, vmMidZ, 0.10, 0.02, 9.0, yaw, white, [0, 0]);
    for (const sAtk of [-3.0, 3.0]) {
      const [ax, az] = toW(17.2 + sAtk, -11.4);
      addBox(verts, ax, cy + 0.015, az, 0.08, 0.02, 9.0, yaw, white, [0, 0]);
    }
    for (const sz of [-4.9, 4.9]) {
      const [px, pz] = toW(17.2, -11.4 + sz);
      addBox(verts, px, baseY + 0.04, pz, 0.12, 2.48, 0.12, yaw, [0.16, 0.44, 0.78], [0, 0]);
    }
    addBox(verts, vmMidX, baseY + 2.34, vmMidZ, 0.05, 0.10, 9.8, yaw, white, [0, 0]);
    addBox(verts, vmMidX, baseY + 1.46, vmMidZ, 0.03, 0.88, 9.6, yaw, [0.24, 0.28, 0.30], [0, 0]);

    // 5c. 3 片标准羽毛球场（东南区 lx=+7.8..+28.2, lz=+1.0..+14.8：实拍图 1/3 同款翠绿场地 + 亮黄色带轮配重底座网柱 + 羽球网！）
    for (const bmX of [10.4, 17.8, 25.2]) {
      drawGreenRect(bmX, 8.0, 6.1, 13.4);
      const [mX, mZ] = toW(bmX, 8.0);
      addBox(verts, mX, cy + 0.015, mZ, 6.1, 0.02, 0.08, yaw, white, [0, 0]);
      addBox(verts, mX, cy + 0.015, mZ, 0.08, 0.02, 13.4, yaw, white, [0, 0]);
      // 实拍图 1/3 标志性亮黄色带轮配重底座羽毛球网柱 + 白色网沿！
      for (const sx of [-3.25, 3.25]) {
        const [px, pz] = toW(bmX + sx, 8.0);
        addBox(verts, px, baseY + 0.04, pz, 0.62, 0.16, 0.36, yaw, postYel, [0, 0]); // 黄色配重箱底座
        addBox(verts, px, baseY + 0.18, pz, 0.07, 1.44, 0.07, yaw, postYel, [0, 0]); // 黄色立杆
      }
      addBox(verts, mX, baseY + 1.52, mZ, 6.45, 0.08, 0.04, yaw, white, [0, 0]);
      addBox(verts, mX, baseY + 0.90, mZ, 6.35, 0.62, 0.02, yaw, [0.26, 0.30, 0.32], [0, 0]);
    }

    // 6. 风雨球馆西北侧紧邻小停车场（8车位 x 2排，顺着球馆长边规整停放，带实心护坡地基与防刷树保护！）
    const [pkX, pkZ] = toW(2.0, -32.2);
    buildParkingLot(pkX, pkZ, yaw, 8, 2, 7);
  })();

  // 四岭二栋旁道路实拍「两级阶梯毛面混凝土挡土墙 + 垂挂绿藤 + 墙顶涂白树干行道树 + 排水沟盖板 + 黄色消防通道框线」
  (function buildSiling42RetainingWall() {
    const wallPts = [[472, -52], [488, -63], [505, -75], [522, -84.5]];
    const wallCol1 = [0.58, 0.44, 0.30]; // 锈黄斑驳毛面混凝土下墙
    const wallCol2 = [0.64, 0.51, 0.36]; // 上级挡土墙
    const seamCol  = [0.36, 0.28, 0.21]; // 模板竖向伸缩缝
    const curbCol  = [0.76, 0.74, 0.70]; // 混凝土路缘石
    const grateCol = [0.22, 0.24, 0.27]; // 排水沟金属/混凝土篦子
    const yellowLn = [0.94, 0.76, 0.14]; // 黄色消防通道标线

    for (let s = 0; s < wallPts.length - 1; s++) {
      const a = wallPts[s], b = wallPts[s + 1];
      const dx = b[0] - a[0], dz = b[1] - a[1];
      const segL = Math.hypot(dx, dz);
      const ux = dx / segL, uz = dz / segL;
      // 朝向西北山坡侧法线（远离四岭4-2栋）
      const nx = uz, nz = -ux;
      const yaw = Math.atan2(uz, ux);
      const steps = Math.max(3, Math.round(segL / 3.2));
      const subL = segL / steps;

      for (let k = 0; k < steps; k++) {
        const t = (k + 0.5) / steps;
        const rx = a[0] + dx * t, rz = a[1] + dz * t;
        const ry = roadHeightAt(rx, rz);

        // 1. 贴路黄色消防通道边线（距路中心 3.1m）
        const ylx = rx + nx * 3.15, ylz = rz + nz * 3.15;
        addBox(verts, ylx, ry + 0.025, ylz, subL + 0.05, 0.02, 0.16, yaw, yellowLn, [0, 0]);
        if (s === 1 && k === 2) {
          // 消防通道黄色网格禁停框
          const fx = rx + nx * 1.4, fz = rz + nz * 1.4;
          addBox(verts, fx, ry + 0.025, fz, 6.0, 0.02, 0.14, yaw, yellowLn, [0, 0]);
          addBox(verts, fx - ux * 2.95, ry + 0.025, fz - uz * 2.95, 0.14, 0.02, 3.4, yaw, yellowLn, [0, 0]);
          addBox(verts, fx + ux * 2.95, ry + 0.025, fz + uz * 2.95, 0.14, 0.02, 3.4, yaw, yellowLn, [0, 0]);
        }

        // 2. 路缘石 + 长条排水沟盖板（距路中心 3.7m..4.35m）
        const cx = rx + nx * 3.72, cz = rz + nz * 3.72;
        addBox(verts, cx, ry - 0.15, cz, subL + 0.04, 0.34, 0.28, yaw, curbCol, [0, 0]);
        const gx = rx + nx * 4.18, gz = rz + nz * 4.18;
        addBox(verts, gx, ry + 0.01, gz, subL + 0.04, 0.10, 0.52, yaw, grateCol, [0, 0]);

        // 3. 下级高挡土墙（厚实深埋，高度 2.15m，带模板竖缝）
        const w1x = rx + nx * 4.78, w1z = rz + nz * 4.78;
        addBox(verts, w1x, ry - 1.2, w1z, subL + 0.08, 3.35, 0.72, yaw, wallCol1, [6, 0]);
        // 模板竖向接缝线
        const sx = a[0] + dx * (k / steps) + nx * 4.40, sz = a[1] + dz * (k / steps) + nz * 4.40;
        addBox(verts, sx, ry + 0.05, sz, 0.08, 2.12, 0.08, yaw, seamCol, [0, 0]);

        // 4. 阶间种植台垂挂绿藤（绿意垂落墙头，还原实拍图！）
        const vx = rx + nx * 4.65, vz = rz + nz * 4.65;
        addShrubCluster(vx, ry + 2.18, vz, 0.62 + (k % 2) * 0.18, [0.10, 0.34, 0.09], [0.22, 0.50, 0.14]);
        if (k % 2 === 0) {
          addBox(verts, vx - nx * 0.25, ry + 1.65, vz - nz * 0.25, 1.35, 0.55, 0.24, yaw, [0.16, 0.42, 0.12], [11, 0.3]);
        }

        // 5. 上级挡土墙（后退 0.78m，高出下墙 0.92m）
        const w2x = rx + nx * 5.56, w2z = rz + nz * 5.56;
        addBox(verts, w2x, ry + 0.6, w2z, subL + 0.08, 2.48, 0.68, yaw, wallCol2, [6, 0]);

        // 6. 墙顶涂白树干行道树（每隔两段种一株，与实拍图一致！）
        if (k % 2 === 1) {
          const tx = rx + nx * 6.35, tz = rz + nz * 6.35;
          const ty = ry + 3.02;
          addBox(verts, tx, ty - 0.2, tz, 0.20, 1.15, 0.20, 0, [0.88, 0.88, 0.85], [0, 0]);
          addBox(verts, tx, ty + 0.95, tz, 0.16, 2.6, 0.16, 0, [0.34, 0.26, 0.18], [0, 0]);
          addShrubCluster(tx, ty + 3.6, tz, 1.55, [0.12, 0.34, 0.11], [0.20, 0.46, 0.15]);
        }
      }
      const mx = (a[0] + b[0]) * 0.5 + nx * 4.9, mz = (a[1] + b[1]) * 0.5 + nz * 4.9;
      addSolidBoxCollider(mx, mz, segL, 1.4, yaw, '四岭二栋挡土墙');
    }
  })();

  addRoundabout(-105, -3, 7.6, 'asphalt');
  addRoundabout(-293, 108, 6.2, 'concrete');
  addRoundabout(540, -94, 7.8, 'concrete');

  // 三岭3-3栋与三岭3-4栋之间「天猫校园超市(三岭会员店)」（面朝三岭大马路，配厚实深埋石砌地基、前步坪与通向大路的宽台阶！）
  (function buildSanlingTmallSupermarket() {
    // 严格居中于三岭3-3栋南墙(p3=[276.54,-161.93])与三岭3-4栋北墙(p0=[272.51,-143.28]) 14m 间距内，正面朝西南大路！
    const tx = 277.6, tz = -154.4;
    const tYaw = Math.atan2(0.8606, 0.5091); // local +X 沿两楼间横向(0.509,0.861)，local +Z 沿(-0.861,+0.509)直面大马路！
    const ca = Math.cos(tYaw), sa = Math.sin(tYaw);
    const toW = (lx, lz) => [tx + lx * ca - lz * sa, tz + lx * sa + lz * ca];
    const fx = -sa, fz = ca; // 正门外法线 (-0.861, +0.509)，直面三岭大马路 [262,-156]
    const tW = 9.4, tD = 7.2, tH = 4.3;

    const c1 = toW(-tW * 0.5, -tD * 0.5), c2 = toW(tW * 0.5, -tD * 0.5);
    const c3 = toW(tW * 0.5, tD * 0.5), c4 = toW(-tW * 0.5, tD * 0.5);
    const [rdX, rdZ] = toW(0, tD * 0.5 + 7.8);
    const roadYFront = roadHeightAt(rdX, rdZ);
    const maxCornerH = Math.max(H(tx, tz), H(c1[0], c1[1]), H(c2[0], c2[1]), H(c3[0], c3[1]), H(c4[0], c4[1]));
    const minCornerH = Math.min(H(tx, tz), H(c1[0], c1[1]), H(c2[0], c2[1]), H(c3[0], c3[1]), H(c4[0], c4[1]), roadYFront);
    const ty = Math.max(maxCornerH + 0.55, roadYFront + 0.85);
    const baseBot = minCornerH - 4.2;

    // 1. 厚实深埋毛石混凝土大地基（托起整个超市与门前平坪，斜坡侧绝不悬空！）+ 地基压顶石线脚
    const [fdX, fdZ] = toW(0, 1.3);
    addBox(verts, fdX, baseBot, fdZ, tW + 1.6, ty - baseBot, tD + 4.4, tYaw, [0.56, 0.54, 0.50], [6, 0]);
    addBox(verts, fdX, ty - 0.16, fdZ, tW + 1.85, 0.20, tD + 4.65, tYaw, [0.80, 0.78, 0.74], [8, 0]);
    addWalkDeck(fdX, fdZ, tW + 1.8, tD + 4.6, tYaw, ty + 0.05);

    // 2. 门前平台直通三岭大马路宽敞混凝土大台阶（无缝接平大路路缘，一步从马路走上超市地基平台！）
    const [stTopX, stTopZ] = toW(0, tD * 0.5 + 3.5);
    const [stBotX, stBotZ] = toW(0, tD * 0.5 + 7.5);
    const nSt = Math.max(3, Math.min(10, Math.round(Math.abs(ty - roadYFront) / 0.22) + 1));
    const stepSpan = 4.0;
    for (let i = 0; i < nSt; i++) {
      const f = (i + 0.5) / nSt;
      const [sx, sz] = toW(0, tD * 0.5 + 3.5 + f * stepSpan);
      const sy = ty + (roadYFront - ty) * f;
      addBox(verts, sx, baseBot, sz, 6.2, Math.max(0.4, sy - baseBot), stepSpan / nSt + 0.14, tYaw, [0.78, 0.76, 0.72], [0, 0]);
    }
    // 台阶两侧厚实石砌矮护墙
    for (const side of [-1, 1]) {
      const [wx, wz] = toW(side * 3.32, tD * 0.5 + 5.5);
      addBox(verts, wx, baseBot, wz, 0.44, (ty + 0.55) - baseBot, stepSpan + 0.3, tYaw, [0.64, 0.62, 0.58], [6, 0]);
    }
    addWalkRamp(stTopX, stTopZ, ty + 0.04, stBotX, stBotZ, roadYFront + 0.04, 3.2, false);

    // 3. 天猫校园超市主体（暖白墙 + 天猫红顶檐 + 明亮暖光玻璃橱窗门厅 + 天猫红遮阳雨棚 + 发光招牌）
    addBox(verts, tx, ty, tz, tW, tH, tD, tYaw, [0.94, 0.93, 0.90], [0, 0]);
    addBox(verts, tx, ty + tH, tz, tW + 0.7, 0.52, tD + 0.8, tYaw, [0.86, 0.12, 0.16], [0, 0]);
    addBox(verts, tx, ty + tH + 0.52, tz, tW + 0.25, 0.24, tD + 0.35, tYaw, [0.95, 0.95, 0.94], [0, 0]);
    const [glX, glZ] = toW(0, tD * 0.5 + 0.04);
    addBox(verts, glX, ty + 0.14, glZ, tW - 1.6, 2.70, 0.14, tYaw, [1.0, 0.95, 0.84], [7, 1.38]);
    for (const mLx of [-3.8, -1.4, 1.4, 3.8]) {
      const [mx, mz] = toW(mLx, tD * 0.5 + 0.08);
      addBox(verts, mx, ty + 0.10, mz, 0.18, 2.80, 0.18, tYaw, [0.18, 0.20, 0.24], [0, 0]);
    }
    const [cnX, cnZ] = toW(0, tD * 0.5 + 0.82);
    addBox(verts, cnX, ty + 3.00, cnZ, tW - 0.6, 0.14, 1.55, tYaw, [0.88, 0.14, 0.18], [0, 0]);
    if (signage) {
      const [sgX, sgZ] = toW(0, tD * 0.5 + 0.46);
      signage.addSignQuad(sgX, ty + 3.82, sgZ, 8.2, 1.36, fx, fz, 'tmall_sanling', 0.55);
    }
    // 门口自助售货机 + 外摆休闲小圆桌 + 夜间暖光
    const [vmX, vmZ] = toW(-3.7, tD * 0.5 + 0.62);
    addBox(verts, vmX, ty + 0.04, vmZ, 1.10, 1.95, 0.78, tYaw, [0.86, 0.18, 0.20], [0, 0]);
    addBox(verts, vmX + fx * 0.41, ty + 0.62, vmZ + fz * 0.41, 0.84, 1.08, 0.08, tYaw, [0.95, 0.98, 1.0], [5, 1.2]);
    for (const tLx of [2.4, 3.8]) {
      const [tbX, tbZ] = toW(tLx, tD * 0.5 + 2.05);
      addBox(verts, tbX, ty + 0.04, tbZ, 0.14, 0.76, 0.14, tYaw, [0.24, 0.26, 0.28], [0, 0]);
      addBox(verts, tbX, ty + 0.78, tbZ, 0.92, 0.08, 0.92, tYaw, [0.94, 0.94, 0.92], [0, 0]);
    }
    addTerrainDiscDecal(lightVerts, stTopX, stTopZ, 0.24, 12.0, [1.0, 0.92, 0.78, 0.54], [1.0, 0.84, 0.62, 0.0], 12);
    addNoFoliageBox(fdX, fdZ, tW + 4.0, tD + 10.0, tYaw);
    addSolidBoxCollider(tx, tz, tW + 0.4, tD + 0.4, tYaw, '天猫校园超市(三岭)', true, ty, ty + tH);
  })();

  // 二岭2-5栋与二岭2-6栋之间空白地块：打高地基（+2.25m 抬高毛石台基 + 宽阔前露台 + 直抵路缘大台阶）新建「天猫校园超市 · 二岭店」直面二岭大路！
  (function buildErling2526TmallSupermarket() {
    // 严格居中于二岭2-6栋南墙(10.6,62.4)->(27.1,72.1)与二岭2-5栋北墙(5.4,83.3)->(24.0,78.7)之间空地，正面向西(-X)直对二岭主大路 [-2,68]->[4,118]！
    const tx = 12.0, tz = 73.2;
    const tYaw = Math.PI * 0.5; // local +X = (0, +1) 沿南北大路展开，local +Z = (-1, 0) 正面向西直对大路！
    const ca = Math.cos(tYaw), sa = Math.sin(tYaw);
    const toW = (lx, lz) => [tx + lx * ca - lz * sa, tz + lx * sa + lz * ca];
    const fx = -sa, fz = ca; // (-1, 0)
    const tW = 9.8, tD = 6.8, tH = 4.4;

    const c1 = toW(-tW * 0.5, -tD * 0.5), c2 = toW(tW * 0.5, -tD * 0.5);
    const c3 = toW(tW * 0.5, tD * 0.5), c4 = toW(-tW * 0.5, tD * 0.5);
    // 动态测距直达大马路路缘（确保大台阶刚好贴齐马路边缘、绝不压路！）
    let stEndZ = 10.0;
    for (let zTry = 6.6; zTry <= 16.0; zTry += 0.30) {
      const [px, pz] = toW(0, zTry);
      if (exactRoadAt(px, pz, 0.35)) { stEndZ = Math.max(7.2, zTry - 0.30); break; }
      stEndZ = zTry;
    }
    const [rdX, rdZ] = toW(0, stEndZ + 1.8);
    const roadYFront = roadHeightAt(rdX, rdZ);
    const maxCornerH = Math.max(H(tx, tz), H(c1[0], c1[1]), H(c2[0], c2[1]), H(c3[0], c3[1]), H(c4[0], c4[1]));
    const minCornerH = Math.min(H(tx, tz), H(c1[0], c1[1]), H(c2[0], c2[1]), H(c3[0], c3[1]), H(c4[0], c4[1]), roadYFront);
    // 打高一点的实心高台地基（高出门口二岭大路约 2.25m，气派醒目！）
    const ty = Math.max(maxCornerH + 1.65, roadYFront + 2.25);
    const baseBot = minCornerH - 4.5;

    // 1. 高耸厚实毛石混凝土大地基（托起超市主体 + 3.0m 宽阔前观景露台）+ 顶沿浅色压顶石 + 安全护栏
    const [fdX, fdZ] = toW(0, 1.2);
    const padW = tW + 1.8, padD = tD + 3.4;
    addBox(verts, fdX, baseBot, fdZ, padW, ty - baseBot, padD, tYaw, [0.56, 0.54, 0.50], [6, 0]);
    addBox(verts, fdX, ty - 0.22, fdZ, padW + 0.30, 0.26, padD + 0.30, tYaw, [0.84, 0.82, 0.77], [8, 0]);
    addWalkDeck(fdX, fdZ, padW + 0.3, padD + 0.3, tYaw, ty + 0.05);
    const railCol = [0.22, 0.25, 0.30];
    const stStartZ = 1.2 + padD * 0.5; // +6.3m
    for (const side of [-1, 1]) {
      const [rx, rz] = toW(side * (padW * 0.5 - 0.14), 3.3);
      addBox(verts, rx, ty + 0.04, rz, 0.10, 1.00, 3.0, tYaw, railCol, [0, 0]);
      const [fxR, fzR] = toW(side * 4.35, stStartZ - 0.14);
      addBox(verts, fxR, ty + 0.04, fzR, 2.9, 1.00, 0.10, tYaw, railCol, [0, 0]);
    }

    // 2. 从二岭大路路缘直登高台平台的宽大石材台阶（严丝合缝止于大路边，零压路！）
    const stepSpan = Math.max(2.6, stEndZ - stStartZ);
    const nSt = Math.max(8, Math.round(Math.abs(ty - roadYFront) / 0.20));
    for (let i = 0; i < nSt; i++) {
      const f = (i + 0.5) / nSt;
      const [sx, sz] = toW(0, stStartZ + f * stepSpan);
      const sy = ty + (roadYFront - ty) * f;
      addBox(verts, sx, baseBot, sz, 5.4, Math.max(0.4, sy - baseBot), stepSpan / nSt + 0.16, tYaw, [0.80, 0.78, 0.74], [0, 0]);
    }
    for (const side of [-1, 1]) {
      const [wx, wz] = toW(side * 2.95, stStartZ + stepSpan * 0.5);
      addBox(verts, wx, baseBot, wz, 0.44, (ty + 0.58) - baseBot, stepSpan + 0.24, tYaw, [0.64, 0.62, 0.58], [6, 0]);
    }
    const [stTopX, stTopZ] = toW(0, stStartZ);
    const [stBotX, stBotZ] = toW(0, stStartZ + stepSpan);
    addWalkRamp(stTopX, stTopZ, ty + 0.04, stBotX, stBotZ, roadYFront + 0.04, 2.8, false);

    // 3. 天猫校园超市主体（暖白外墙 + 天猫红立体招牌檐口 + 暖光落地玻璃橱窗 + 红色遮阳雨棚 + 「天猫校园超市 · 二岭店」发光招牌）
    addBox(verts, tx, ty, tz, tW, tH, tD, tYaw, [0.95, 0.94, 0.91], [0, 0]);
    addBox(verts, tx, ty + tH, tz, tW + 0.75, 0.56, tD + 0.85, tYaw, [0.86, 0.12, 0.16], [0, 0]);
    addBox(verts, tx, ty + tH + 0.56, tz, tW + 0.28, 0.24, tD + 0.36, tYaw, [0.96, 0.96, 0.95], [0, 0]);
    const [glX, glZ] = toW(0, tD * 0.5 + 0.04);
    addBox(verts, glX, ty + 0.14, glZ, tW - 1.5, 2.80, 0.14, tYaw, [1.0, 0.95, 0.84], [7, 1.42]);
    for (const mLx of [-4.0, -1.5, 1.5, 4.0]) {
      const [mx, mz] = toW(mLx, tD * 0.5 + 0.08);
      addBox(verts, mx, ty + 0.10, mz, 0.18, 2.90, 0.18, tYaw, [0.18, 0.20, 0.24], [0, 0]);
    }
    const [cnX, cnZ] = toW(0, tD * 0.5 + 0.82);
    addBox(verts, cnX, ty + 3.10, cnZ, tW - 0.5, 0.15, 1.55, tYaw, [0.88, 0.14, 0.18], [0, 0]);
    if (signage) {
      const [sgX, sgZ] = toW(0, tD * 0.5 + 0.46);
      signage.addSignQuad(sgX, ty + 3.95, sgZ, 8.2, 1.36, fx, fz, 'tmall_erling', 0.68);
    }
    // 门口双台红蓝自助售货机 + 露台休闲圆桌 + 自动清空空地与台阶前挡路树木
    for (const [vx, vCol] of [[-4.0, [0.86, 0.18, 0.20]], [-2.9, [0.16, 0.46, 0.84]]]) {
      const [vmX, vmZ] = toW(vx, tD * 0.5 + 0.62);
      addBox(verts, vmX, ty + 0.04, vmZ, 1.00, 1.92, 0.74, tYaw, vCol, [0, 0]);
      addBox(verts, vmX + fx * 0.39, ty + 0.60, vmZ + fz * 0.39, 0.76, 1.02, 0.08, tYaw, [0.95, 0.98, 1.0], [5, 1.2]);
    }
    for (const tLx of [2.4, 3.9]) {
      const [tbX, tbZ] = toW(tLx, tD * 0.5 + 1.95);
      addBox(verts, tbX, ty + 0.04, tbZ, 0.14, 0.76, 0.14, tYaw, [0.24, 0.26, 0.28], [0, 0]);
      addBox(verts, tbX, ty + 0.78, tbZ, 0.88, 0.08, 0.88, tYaw, [0.94, 0.94, 0.92], [0, 0]);
    }
    addNoFoliageBox(fdX, fdZ, padW + 5.0, padD + 11.0, tYaw);
    addSolidBoxCollider(tx, tz, tW + 0.4, tD + 0.4, tYaw, '天猫校园超市(二岭)', true, ty, ty + tH);
  })();

  // 二教(吉贤)前方「数科院商业街 · 青春商场 & 科技楼创新中心」一体化现代建筑群
  // 1:1 复刻规划鸟瞰效果图：两列 × 三排 = 6 栋平行条形米白竖向格栅现代楼群 + 中央商业步行峡谷 + 可步入 2F 空中连廊天桥与观景露台 + 友谊路双侧生态植草砖停车场！
  (function buildJixianFrontTechAndMall() {
    const yaw = -0.549; // 平行友谊路与吉贤门前沥青主道
    const ca = Math.cos(yaw), sa = Math.sin(yaw);
    const fnx = -sa, fnz = ca; // 朝向东南校园/吉贤/体育场的外法线 (+0.522, +0.853)
    const rux = ca, ruz = sa;  // 沿街道向右(东北，朝中轴线/一号校门)单位向量 (+0.853, -0.522)

    const cx = -59.5, cz = -309.3;
    const toW = (lx, lz) => [cx + lx * ca - lz * sa, cz + lx * sa + lz * ca];
    const plW = 134.0, plD = 66.0;

    // 采样地块周边标高，稳固接地零悬空
    const samplePts = [
      [0, 0], [-plW * 0.5, -plD * 0.5], [plW * 0.5, -plD * 0.5],
      [plW * 0.5, plD * 0.5], [-plW * 0.5, plD * 0.5],
      [0, -plD * 0.5], [0, plD * 0.5], [-plW * 0.5, 0], [plW * 0.5, 0]
    ];
    let maxH = -1e9, minH = 1e9;
    for (const [sx, sz] of samplePts) {
      const [wx, wz] = toW(sx, sz);
      const hy = H(wx, wz);
      if (hy > maxH) maxH = hy;
      if (hy < minH) minH = hy;
    }
    const baseY = maxH + 0.36;
    const botY = minH - 5.2;

    const ivoryFin   = [0.93, 0.92, 0.89]; // 效果图标志性米白竖向格栅立柱
    const facadeWarm = [0.87, 0.85, 0.81]; // 楼身浅暖石材
    const glassDk    = [0.16, 0.22, 0.29]; // 通高深灰蓝玻璃幕墙
    const roofConc   = [0.73, 0.75, 0.77]; // 浅灰现代混凝土平屋面
    const parapetW   = [0.95, 0.95, 0.93]; // 屋顶洁白女儿墙压顶
    const plazaGrey  = [0.80, 0.81, 0.82]; // 浅灰石材步行广场
    const canyonWarm = [0.84, 0.76, 0.66]; // 中央商业街暖色砖石铺装
    const steelDk    = [0.22, 0.25, 0.29]; // 深灰钢结构与扶手
    const woodDeck   = [0.68, 0.50, 0.34]; // 商业外摆原木台面
    const glassRail  = [0.48, 0.72, 0.88]; // 空中连廊清透玻璃护栏
    const turfGreen  = [0.28, 0.50, 0.24]; // 生态植草砖停车场绿地

    function cBox(lx, yOff, lz, sx, sy, sz, col, param) {
      const [wx, wz] = toW(lx, lz);
      addBox(verts, wx, baseY + yOff, wz, sx, sy, sz, yaw, col, param || [0, 0]);
    }
    function cCol(lx, lz, sx, sz, name, isMain, hTop) {
      const [wx, wz] = toW(lx, lz);
      addSolidBoxCollider(wx, wz, sx, sz, yaw, name, !!isMain, baseY, baseY + (hTop || 13.0));
    }

    // 1. 整体台基 + 134m × 66m 现代商业综合体全平整铺装步坪 + 东南校园路无障碍坡道衔接
    addBox(verts, cx, botY, cz, plW + 1.6, baseY - botY, plD + 1.6, yaw, [0.58, 0.58, 0.56], [6, 0]);
    addBox(verts, cx, baseY - 0.14, cz, plW + 1.8, 0.18, plD + 1.8, yaw, plazaGrey, [8, 0]);
    addWalkDeck(cx, cz, plW + 2.0, plD + 2.0, yaw, baseY + 0.04);
    // 中央商业步行峡谷暖色石材主轴铺装 + 西北入口暖砖迎宾广场
    cBox(0, 0.01, 4.0, 17.6, 0.05, 58.0, canyonWarm, [8, 0]);
    cBox(0, 0.02, -25.5, 24.0, 0.05, 14.0, [0.80, 0.62, 0.52], [8, 0]);

    // 动态测距连接东南侧校园沥青路（双入口平滑坡道，绝不压路）
    for (const rampLx of [-34.0, 0.0, 34.0]) {
      let linkSpan = 1.5;
      for (let dTry = 0.8; dTry <= 14.0; dTry += 0.4) {
        const [px, pz] = toW(rampLx, plD * 0.5 + dTry);
        if (exactRoadAt(px, pz, 0.85)) { linkSpan = Math.max(1.0, dTry - 0.55); break; }
        linkSpan = dTry;
      }
      const [w0x, w0z] = toW(rampLx, plD * 0.5 + 0.2);
      const [w1x, w1z] = toW(rampLx, plD * 0.5 + linkSpan);
      const yRoad = roadHeightAt(...toW(rampLx, plD * 0.5 + linkSpan + 2.4));
      const nLk = Math.max(3, Math.ceil(linkSpan / 1.6));
      for (let i = 0; i < nLk; i++) {
        const f = (i + 0.5) / nLk;
        const [sx, sz] = toW(rampLx, plD * 0.5 + 0.2 + f * (linkSpan - 0.2));
        const sy = baseY + (yRoad - baseY) * f;
        addBox(verts, sx, Math.min(botY, sy - 2.6), sz, 11.0, Math.max(0.5, sy - Math.min(botY, sy - 2.6)), (linkSpan / nLk) + 0.16, yaw, plazaGrey, [8, 0]);
      }
      addWalkRamp(w0x, w0z, baseY + 0.04, w1x, w1z, yRoad + 0.04, 5.6, false);
    }

    // 2. 西北沿友谊路双侧「生态植草砖树荫停车场」(lz ∈ [-32, -19]，精准还原效果图左下角绿荫停车阵列！)
    const carPalette = [
      [0.92, 0.93, 0.95], [0.20, 0.24, 0.30], [0.68, 0.72, 0.76],
      [0.78, 0.22, 0.22], [0.22, 0.42, 0.72], [0.82, 0.74, 0.56]
    ];
    let parkCarIdx = 0;
    for (const side of [-1, 1]) {
      const pCenX = side * 39.5, pCenZ = -25.8, pkW = 49.0, pkD = 12.6;
      cBox(pCenX, 0.01, pCenZ, pkW, 0.05, pkD, turfGreen);
      // 停车道灰砖行车带 + 分格绿篱树池
      cBox(pCenX, 0.03, pCenZ, pkW - 2.0, 0.04, 3.6, [0.66, 0.68, 0.70]);
      for (let i = 0; i < 8; i++) {
        const cxCar = pCenX - 20.5 + i * 5.85;
        // 每两车之间栽一棵树荫行道树（复刻效果图绿意盎然的林荫车位！）
        if (i % 2 === 0) {
          const [tx, tz] = toW(cxCar - 2.6, pCenZ);
          addBox(verts, tx, baseY + 0.05, tz, 0.34, 2.3, 0.34, yaw, [0.38, 0.28, 0.19], [0, 0]);
          addShrubCluster(tx, tz, baseY + 2.8, 1.85, [0.16, 0.44, 0.16], [0.26, 0.58, 0.20]);
        }
        // 上下两排停放小轿车
        for (const rowZ of [-3.6, 3.6]) {
          if ((i + (rowZ > 0 ? 1 : 0)) % 5 === 0) continue; // 留少量空车位更自然
          const cc = carPalette[(parkCarIdx++) % carPalette.length];
          cBox(cxCar, 0.18, pCenZ + rowZ, 1.78, 0.62, 3.95, cc);
          cBox(cxCar, 0.78, pCenZ + rowZ + 0.12, 1.56, 0.54, 2.05, [cc[0] * 0.86, cc[1] * 0.86, cc[2] * 0.88]);
          cBox(cxCar, 0.84, pCenZ + rowZ + 0.12, 1.60, 0.40, 1.72, [0.16, 0.22, 0.28]);
        }
      }
    }

    // 3. 核心建筑群：两列（西翼科技研发商业块 + 东翼青春商业广场块）× 三排 = 6 栋平行条形现代竖向格栅楼！
    const F2 = 4.45;   // 二层连廊与楼板标高
    const F3 = 8.45;   // 三层楼板标高
    const H_BLDG = 12.65; // 三层平屋顶总高
    const rowSpecs = [
      { rowIdx: 0, lz: -9.8,  d: 13.4, labelW: '科技楼 · 1号研发商业楼', labelE: '青春商场 · 1号商业楼', roofCores: [-16, 15] },
      { rowIdx: 1, lz:  8.6,  d: 12.2, labelW: '科技楼 · 2号创新中心',   labelE: '青春商场 · 2号文创楼', roofCores: [14] },
      { rowIdx: 2, lz: 25.8,  d: 11.6, labelW: '科技楼 · 3号产教融合楼', labelE: '青春商场 · 3号运动休闲楼', roofCores: [-15] }
    ];

    for (const side of [-1, 1]) {
      const colX = side * 36.2; // 西列 lx=-36.2 ([-63.2, -9.2]), 东列 lx=+36.2 ([+9.2, +63.2])
      const bW = 54.0;
      for (const rs of rowSpecs) {
        const bD = rs.d;
        const bName = side < 0 ? rs.labelW : rs.labelE;
        // 1F 内退式商业骑廊玻璃核心 + 2F-3F 深灰玻璃幕墙主体
        cBox(colX, 0.0, rs.lz, bW - 2.6, F2 - 0.15, bD - 2.6, glassDk);
        cBox(colX, F2, rs.lz, bW - 1.2, H_BLDG - F2 - 0.3, bD - 1.2, glassDk);
        // 三道宽厚米白水平楼层腰檐（1F顶 / 2F顶 / 屋面檐口）
        cBox(colX, F2 - 0.22, rs.lz, bW + 0.35, 0.44, bD + 0.35, ivoryFin);
        cBox(colX, F3 - 0.18, rs.lz, bW + 0.28, 0.38, bD + 0.28, ivoryFin);
        cBox(colX, H_BLDG - 0.42, rs.lz, bW + 0.65, 0.56, bD + 0.65, parapetW);
        // 现代浅灰混凝土平屋面 + 白色四周女儿墙压顶边
        cBox(colX, H_BLDG + 0.12, rs.lz, bW - 0.9, 0.14, bD - 0.9, roofConc);
        cBox(colX, H_BLDG + 0.14, rs.lz - bD * 0.5 + 0.22, bW + 0.5, 0.68, 0.42, parapetW);
        cBox(colX, H_BLDG + 0.14, rs.lz + bD * 0.5 - 0.22, bW + 0.5, 0.68, 0.42, parapetW);
        cBox(colX - bW * 0.5 + 0.22, H_BLDG + 0.14, rs.lz, 0.42, 0.68, bD + 0.4, parapetW);
        cBox(colX + bW * 0.5 - 0.22, H_BLDG + 0.14, rs.lz, 0.42, 0.68, bD + 0.4, parapetW);

        // 效果图最具辨识度的建筑语言：南北两长立面通高密集米白竖向格栅柱列（间距 2.15m，光影韵律极强！）
        const nFins = 24;
        for (let fi = 0; fi <= nFins; fi++) {
          const fx = colX - bW * 0.5 + (fi / nFins) * bW;
          const isEnd = (fi === 0 || fi === nFins);
          const finW = isEnd ? 0.92 : 0.36;
          // 1F 稀疏骑廊大柱，2F-3F 密集竖向格栅
          if (isEnd || fi % 3 === 0) {
            cBox(fx, 0.0, rs.lz - bD * 0.5 + 0.26, finW + 0.12, H_BLDG, 0.56, ivoryFin);
            cBox(fx, 0.0, rs.lz + bD * 0.5 - 0.26, finW + 0.12, H_BLDG, 0.56, ivoryFin);
          } else {
            cBox(fx, F2 - 0.1, rs.lz - bD * 0.5 + 0.24, finW, H_BLDG - F2 + 0.1, 0.48, ivoryFin);
            cBox(fx, F2 - 0.1, rs.lz + bD * 0.5 - 0.24, finW, H_BLDG - F2 + 0.1, 0.48, ivoryFin);
          }
        }
        // 东西两端实墙包角与玻璃窗带
        for (const endS of [-1, 1]) {
          const ex = colX + endS * (bW * 0.5 - 0.24);
          cBox(ex, 0.0, rs.lz - bD * 0.34, 0.52, H_BLDG, bD * 0.32, facadeWarm);
          cBox(ex, 0.0, rs.lz + bD * 0.34, 0.52, H_BLDG, bD * 0.32, facadeWarm);
        }

        // 屋顶极简白色矩形电梯/楼梯间凸起（还原效果图每栋楼顶的干净几何体块！）
        for (const cOff of rs.roofCores) {
          const rx = colX + cOff * side;
          cBox(rx, H_BLDG + 0.20, rs.lz, 7.2, 2.75, 4.4, parapetW);
          cBox(rx, H_BLDG + 2.95, rs.lz, 7.4, 0.18, 4.6, roofConc);
        }

        // 面向中央商业街一侧的 1F 暖调橱窗框与 2F 商业挑台
        const innerX = colX - side * (bW * 0.5 - 0.4);
        cBox(innerX, 0.1, rs.lz, 0.28, 3.6, bD - 3.0, [0.92, 0.80, 0.58], [7, 0.55]);
        // 注册实体碰撞体（仅建筑实心体块，中央 18m 商业步行峡谷与排间庭院巷道 100% 畅通可逛！）
        cCol(colX, rs.lz, bW + 0.3, bD + 0.3, bName, rs.rowIdx === 0, H_BLDG + 2.8);
      }
    }

    // 4. 可真正步入行走的「2F 空中连廊天桥网络 + 中央大步梯 + 东南 2F 观景大露台」（复刻效果图灵魂！）
    // 4a. 三座横跨中央商业峡谷的 2F 空中玻璃天桥（lx ∈ [-9.6, +9.6]，高 F2 = 4.45m，下方 4.1m 净空完全畅通！）
    for (const bz of [-9.8, 3.0, 16.5]) {
      const bSpanD = (bz === 3.0) ? 4.4 : 3.8;
      cBox(0, F2 - 0.24, bz, 19.6, 0.28, bSpanD, ivoryFin);
      addWalkDeck(...toW(0, bz), 19.6, bSpanD, yaw, baseY + F2 + 0.04, true);
      // 两侧玻璃+深灰钢护栏
      for (const s of [-1, 1]) {
        cBox(0, F2 + 0.04, bz + s * (bSpanD * 0.5 - 0.08), 19.2, 0.96, 0.08, glassRail);
        cBox(0, F2 + 1.00, bz + s * (bSpanD * 0.5 - 0.08), 19.4, 0.09, 0.12, steelDk);
      }
    }
    // 4b. 沿中央商业街两侧的 2F 连续外挑走廊（lx = ±8.4，纵向无缝串联全部 3 排楼宇与天桥！）
    for (const side of [-1, 1]) {
      const corX = side * 8.4;
      cBox(corX, F2 - 0.24, 8.0, 2.6, 0.28, 49.0, ivoryFin);
      addWalkDeck(...toW(corX, 8.0), 2.8, 49.4, yaw, baseY + F2 + 0.04, true);
      // 内侧护栏（避开天桥接口）
      cBox(corX - side * 1.22, F2 + 0.50, -3.4, 0.08, 0.92, 9.0, glassRail);
      cBox(corX - side * 1.22, F2 + 0.50,  9.8, 0.08, 0.92, 9.2, glassRail);
      cBox(corX - side * 1.22, F2 + 0.50, 22.8, 0.08, 0.92, 8.5, glassRail);
    }
    // 4c. 东南端 2F 抬升式观景大露台广场（lz ∈ [21.5, 32.5]，lx ∈ [-9.6, +9.6]，俯瞰校园与体育场！）
    cBox(0, F2 - 0.26, 27.0, 19.6, 0.30, 11.2, plazaGrey, [8, 0]);
    addWalkDeck(...toW(0, 27.0), 19.6, 11.4, yaw, baseY + F2 + 0.04, true);
    // 2F 观景露台下方挑空方柱与东南缘安全玻璃护栏
    for (const px of [-7.8, 0.0, 7.8]) {
      cBox(px, 0.0, 31.8, 0.56, F2 - 0.24, 0.56, ivoryFin);
    }
    cBox(0, F2 + 0.50, 32.45, 19.4, 0.98, 0.09, glassRail);
    cBox(0, F2 + 1.00, 32.45, 19.6, 0.10, 0.14, steelDk);
    // 4d. 中央商业街景观大步梯（从 1F lz=13.5 拾级直登 2F 观景露台 lz=21.8！）
    const stBotZ = 13.5, stTopZ = 21.8, nStair = 16;
    const stStepD = (stTopZ - stBotZ) / nStair;
    for (let i = 0; i < nStair; i++) {
      const f = (i + 0.5) / nStair;
      const sz = stBotZ + (stTopZ - stBotZ) * f;
      const sy = F2 * f;
      cBox(0, 0.0, sz, 6.2, sy + 0.14, stStepD + 0.08, [0.85, 0.84, 0.81]);
      for (const hs of [-1, 1]) {
        cBox(hs * 3.05, sy + 0.14, sz, 0.10, 1.02, stStepD + 0.04, steelDk);
      }
    }
    addWalkRamp(...toW(0, stBotZ), baseY + 0.05, ...toW(0, stTopZ), baseY + F2 + 0.05, 3.1, false);

    // 5. 商业步行街活力细节：露天阳伞咖啡座、庭院花箱绿植、入口集市小亭 + 招牌（科技楼 / 青春商场 / 8家特色商铺！）
    for (const uz of [-22.0, -14.5, -4.5, 8.6]) {
      for (const ux of [-4.6, 4.6]) {
        cBox(ux, 0.04, uz, 0.10, 2.55, 0.10, steelDk);
        cBox(ux, 0.76, uz, 1.15, 0.08, 1.15, woodDeck);
        cBox(ux, 2.48, uz, 2.65, 0.14, 2.65, (ux < 0) ? [0.92, 0.78, 0.44] : [0.95, 0.92, 0.84]);
      }
    }
    // 排间巷道花坛绿植
    for (const side of [-1, 1]) {
      for (const az of [-0.6, 17.2]) {
        for (const ax of [side * 22.0, side * 46.0]) {
          cBox(ax, 0.04, az, 6.4, 0.46, 2.0, [0.84, 0.82, 0.78]);
          addShrubCluster(...toW(ax, az), baseY + 0.72, 1.15, [0.18, 0.46, 0.18], [0.28, 0.60, 0.22]);
        }
      }
    }

    // 6. 建筑主标识与商业街店铺发光招牌（克制精致，白昼夜景皆美观）
    if (signage) {
      // 西列「科技楼 · 创新中心」朝向友谊路 & 校园大路双面主牌
      const [tw1x, tw1z] = toW(-36.2, -16.8);
      signage.addSignQuad(tw1x, baseY + H_BLDG - 1.2, tw1z, 18.0, 2.9, -fnx, -fnz, 'tech_building_sign', 0.68);
      const [tw2x, tw2z] = toW(-36.2, 31.9);
      signage.addSignQuad(tw2x, baseY + H_BLDG - 1.2, tw2z, 18.0, 2.9, fnx, fnz, 'tech_building_sign', 0.68);
      // 东列「数科院商业街 · 青春商场」朝向友谊路 & 校园大路双面主牌
      const [mw1x, mw1z] = toW(36.2, -16.8);
      signage.addSignQuad(mw1x, baseY + H_BLDG - 1.2, mw1z, 18.5, 2.9, -fnx, -fnz, 'mall_street_sign', 0.55);
      const [mw2x, mw2z] = toW(36.2, 31.9);
      signage.addSignQuad(mw2x, baseY + H_BLDG - 1.2, mw2z, 18.5, 2.9, fnx, fnz, 'mall_street_sign', 0.55);
      // 中央商业峡谷两侧 1F 特色商铺招牌（面向中央步行街！）
      const westShops = [[-9.8, 'shop_milktea'], [8.6, 'shop_barber'], [25.8, 'shop_gym']];
      const eastShops = [[-9.8, 'shop_snacks'], [8.6, 'shop_esports'], [25.8, 'shop_billiards']];
      for (const [sz, slot] of westShops) {
        const [sx, sZ] = toW(-9.05, sz);
        signage.addSignQuad(sx, baseY + 3.65, sZ, 8.6, 1.38, rux, ruz, slot, 0.35);
      }
      for (const [sz, slot] of eastShops) {
        const [sx, sZ] = toW(9.05, sz);
        signage.addSignQuad(sx, baseY + 3.65, sZ, 8.6, 1.38, -rux, -ruz, slot, 0.35);
      }
      // 2F 天桥两侧「青春影院 KTV / 数科院书吧桌游」招牌
      const [c2x, c2z] = toW(-9.05, 8.6);
      signage.addSignQuad(c2x, baseY + F2 + 3.25, c2z, 8.4, 1.32, rux, ruz, 'shop_cinema', 0.30);
      const [b2x, b2z] = toW(9.05, 8.6);
      signage.addSignQuad(b2x, baseY + F2 + 3.25, b2z, 8.4, 1.32, -rux, -ruz, 'shop_bookbar', 0.30);
    }

    addNoFoliageBox(cx, cz, plW + 6.0, plD + 6.0, yaw);
  })();

  // 图书馆前至运动场 & 图书馆东翼至三岭6栋弯道高坡主道「防坠落实体安全护栏」（沿用户红线精准紧贴悬崖路缘，实体碰撞防掉落山下！）
  (function buildLibRoadCliffGuardrail() {
    const railCol = [0.22, 0.25, 0.30];
    const postCol = [0.84, 0.85, 0.87];
    const curbCol = [0.68, 0.67, 0.64];
    const glowCol = [1.0, 0.82, 0.38];
    let segIdx = 0;

    function addCliffGuardrailSeg(s, nx, nz) {
      const off = s.halfW + 0.42;
      const ax = s.x0 + nx * off, az = s.z0 + nz * off, ay = s.y0 + 0.04;
      const bx = s.x1 + nx * off, bz = s.z1 + nz * off, by = s.y1 + 0.04;
      const fx = (ax + bx) * 0.5, fz = (az + bz) * 0.5, fy = (ay + by) * 0.5;
      const yaw = Math.atan2(s.uz, s.ux);
      // 连续石砌矮踢脚线 + 上中下三道深灰安全钢护栏横杆
      addBox(verts, fx, fy - 0.16, fz, s.len + 0.14, 0.34, 0.24, yaw, curbCol, [0, 0]);
      addBox(verts, fx, fy + 0.48, fz, s.len + 0.12, 0.07, 0.07, yaw, railCol, [0, 0]);
      addBox(verts, fx, fy + 0.86, fz, s.len + 0.12, 0.07, 0.07, yaw, railCol, [0, 0]);
      addBox(verts, fx, fy + 1.24, fz, s.len + 0.14, 0.09, 0.11, yaw, postCol, [0, 0]);
      const nSub = Math.max(2, Math.round(s.len / 1.1));
      for (let j = 0; j < nSub; j++) {
        const f = j / nSub;
        const px = ax + (bx - ax) * f, pz = az + (bz - az) * f, py = ay + (by - ay) * f;
        const isMain = (j === 0);
        addBox(verts, px, py + 0.10, pz, isMain ? 0.14 : 0.05, 1.18, isMain ? 0.14 : 0.05, yaw, isMain ? postCol : railCol, [0, 0]);
        if (isMain && segIdx % 3 === 0) {
          addBox(verts, px, py + 1.30, pz, 0.16, 0.10, 0.16, yaw, glowCol, [5, 1.15]);
        }
      }
      addSolidBoxCollider(fx, fz, s.len + 0.2, 0.55, yaw, '坡道安全护栏');
      segIdx++;
    }

    for (let k = 0; k < builtRoadSegs.length; k++) {
      const s = builtRoadSegs[k];
      if (s.len < 0.3) continue;
      const mx = (s.x0 + s.x1) * 0.5, mz = (s.z0 + s.z1) * 0.5;
      // 1) 运动场西北角(-24,-164) -> 图书馆西侧斑马线(107,-216) 沥青高坡西北路缘
      if (s.type === 'asphalt' && s.ux > 0.45 && mx >= -24 && mx <= 107 && mz >= -222 && mz <= -158) {
        addCliffGuardrailSeg(s, s.uz, -s.ux);
      }
      // 2) 图书馆东侧斑马线(141,-235) -> 3号食堂路口(200,-273) 沥青高坡西北路缘
      else if (s.type === 'asphalt' && s.ux > 0.45 && mx >= 141 && mx <= 200 && mz >= -276 && mz <= -234) {
        addCliffGuardrailSeg(s, s.uz, -s.ux);
      }
      // 3) 3号食堂路口(202,-276) -> 停车场外弯 -> 三岭3-6栋北口(286,-353) 水泥弯道外侧悬崖路缘
      else if (s.type === 'concrete' && s.ux < -0.05 && mx >= 200 && mx <= 286 && mz >= -356 && mz <= -276) {
        addCliffGuardrailSeg(s, -s.uz, s.ux);
      }
    }
  })();

  // 「军事秘密」全封闭蓝色不透明围挡区（严格按用户红线全圈合围：4.4m 高不透明宝蓝彩钢围挡 + 实体碰撞 + 4 面「军事秘密」警示牌！）
  (function buildMilitarySecretZone() {
    const poly = [
      [-165, -315], [-138, -242], [-136, -198], [-146, -162],
      [-160, -124], [-176, -80],  [-212, -92],  [-252, -110],
      [-284, -130], [-296, -168], [-318, -202], [-334, -220],
      [-250, -268]
    ];
    let cX = 0, cZ = 0;
    for (const p of poly) { cX += p[0]; cZ += p[1]; }
    cX /= poly.length; cZ /= poly.length;

    const blueA = [0.07, 0.34, 0.74]; // 不透明宝蓝彩钢板主色
    const blueB = [0.10, 0.40, 0.80]; // 浅一阶蓝彩钢板压型条纹
    const trimW = [0.92, 0.94, 0.96]; // 顶部与底部白色钢架收边条
    const postC = [0.18, 0.24, 0.34]; // 深灰钢立柱
    const baseC = [0.62, 0.63, 0.65]; // 混凝土基础底座
    const wallH = 4.4;

    for (let e = 0; e < poly.length; e++) {
      const a = poly[e], b = poly[(e + 1) % poly.length];
      const dx = b[0] - a[0], dz = b[1] - a[1];
      const segLen = Math.hypot(dx, dz);
      const ux = dx / segLen, uz = dz / segLen;
      let nx = -uz, nz = ux;
      const midX = (a[0] + b[0]) * 0.5, midZ = (a[1] + b[1]) * 0.5;
      // 确保法线指向围栏外侧（远离中心 cX, cZ）
      if ((midX - cX) * nx + (midZ - cZ) * nz < 0) { nx = -nx; nz = -nz; }
      const yaw = Math.atan2(uz, ux);
      const nSub = Math.max(2, Math.round(segLen / 3.4));
      const subL = segLen / nSub;

      for (let k = 0; k < nSub; k++) {
        const f0 = k / nSub, f1 = (k + 1) / nSub, fm = (f0 + f1) * 0.5;
        const px = a[0] + dx * fm, pz = a[1] + dz * fm;
        const y0 = H(a[0] + dx * f0, a[1] + dz * f0);
        const y1 = H(a[0] + dx * f1, a[1] + dz * f1);
        const ym = Math.max(y0, y1, H(px, pz));
        const yBot = Math.min(y0, y1, H(px, pz)) - 2.2;
        // 1) 实心深埋防窥底部混凝土基座 + 4.4m 高全不透明蓝色彩钢围挡墙体（彻底遮挡内部视线！）
        addBox(verts, px, yBot, pz, subL + 0.16, (ym + 0.36) - yBot, 0.36, yaw, baseC, [0, 0]);
        addBox(verts, px, ym + 0.32, pz, subL + 0.14, wallH, 0.24, yaw, (k % 2 === 0 ? blueA : blueB), [0, 0]);
        // 2) 上下白色金属压条 + 竖向钢立柱
        addBox(verts, px, ym + 0.32, pz, subL + 0.16, 0.14, 0.30, yaw, trimW, [0, 0]);
        addBox(verts, px, ym + 0.32 + wallH, pz, subL + 0.16, 0.16, 0.32, yaw, trimW, [0, 0]);
        const jx = a[0] + dx * f0, jz = a[1] + dz * f0;
        addBox(verts, jx, y0 - 0.5, jz, 0.24, wallH + 1.0, 0.34, yaw, postC, [0, 0]);
      }
      // 整段实体碰撞体，只保留纯蓝色铁皮围挡，不显示任何文字招牌或地标名称
      addSolidBoxCollider(midX, midZ, segLen + 0.3, 0.75, yaw, '');
    }
  })();
  // 全校交叉路口已由 buildRoadPolyline 原生无缝齐平融合（彻底清除全部 16 个凸起灰圆饼！），仅保留 1 岭 1-7 栋前独立圆形石板小广场
  addJunctionPad(-160, 226, 8.2, 'concrete');
  // 二号校门严格贴平路面的斑马线与黄色网格线（100% 落在路面内，零浮空悬出、零路口圆盘闪烁！）
  (function buildGate2FinalMarkings() {
    const g2x = -422 - 0.545 * 22.0, g2z = -135 - 0.838 * 22.0;
    const g2Yaw = Math.atan2(0.545, -0.838);
    const g2Pt = (d, lat) => [g2x + 0.545 * d - 0.838 * (lat || 0), g2z + 0.838 * d + 0.545 * (lat || 0)];
    for (let lat = -4.2; lat <= 4.21; lat += 1.4) {
      const [zx, zz] = g2Pt(-8.8, lat);
      addBox(verts, zx, roadHeightAt(zx, zz) + 0.03, zz, 0.56, 0.03, 3.2, g2Yaw, [0.94, 0.94, 0.92], [0, 0]);
    }
    for (let k = -2; k <= 2; k++) {
      const [yx1, yz1] = g2Pt(-15.5, k * 1.65);
      const yY = roadHeightAt(yx1, yz1) + 0.03;
      addBox(verts, yx1, yY, yz1, 0.14, 0.025, 3.6, g2Yaw + 0.78, [0.94, 0.76, 0.18], [0, 0]);
      addBox(verts, yx1, yY, yz1, 0.14, 0.025, 3.6, g2Yaw - 0.78, [0.94, 0.76, 0.18], [0, 0]);
    }
  })();

  // 三岭 1、2、3 栋后退留出安全缓冲带 + 专属高架人行连接桥（从侧开大门齐平延伸接上三岭主路，人车分流绝不出门被车撞！）
  (function buildSanlingEntryBridges() {
    const roadSegs = [[202, -274], [222, -234], [242, -196], [262, -156], [274, -112]];
    const deckCol = [0.79, 0.77, 0.72];
    const beamCol = [0.64, 0.62, 0.58];
    const postCol = [0.88, 0.84, 0.76];
    const railCol = [0.19, 0.22, 0.26];

    function rayHitRoad(ox, oz, dx, dz) {
      let bestT = 1e9;
      for (let i = 0; i < roadSegs.length - 1; i++) {
        const a = roadSegs[i], b = roadSegs[i + 1];
        const sx = b[0] - a[0], sz = b[1] - a[1];
        const den = dx * sz - dz * sx;
        if (Math.abs(den) < 1e-6) continue;
        const rx = a[0] - ox, rz = a[1] - oz;
        const t = (rx * sz - rz * sx) / den;
        const u = (rx * dz - rz * dx) / den;
        if (t > 2.0 && u >= -0.08 && u <= 1.08 && t < bestT) bestT = t;
      }
      return bestT < 1e8 ? bestT : 15.5;
    }

    const targets = [
      { prefix: '3号食堂', tOnE3: 0.46, width: 11.4 }, // 宽幅连廊广场桥同时连通三岭1栋侧大门与3号食堂西门
      { prefix: '三岭3-2栋', tOnE3: 0.50, width: 5.6 },
      { prefix: '三岭3-3栋', tOnE3: 0.50, width: 5.6 }
    ];

    for (const cfg of targets) {
      const b = findB(cfg.prefix);
      if (!b || !b.ring || b.ring.length < 4) continue;
      const a = b.ring[3], c = b.ring[0]; // 西侧短边 e3（侧开大门立面）
      const ex = c[0] - a[0], ez = c[1] - a[1];
      const eLen = Math.hypot(ex, ez) || 1;
      // 垂直于 e3 指向西侧三岭马路的单位外法线
      const nx = ez / eLen, nz = -ex / eLen;
      const rx = -nz, rz = nx; // 桥面横向右侧单位向量
      const brYaw = Math.atan2(nz, nx);
      const sx = a[0] + ex * cfg.tOnE3, sz = a[1] + ez * cfg.tOnE3;

      const hitDist = rayHitRoad(sx, sz, nx, nz);
      const span = Math.max(7.5, hitDist - 3.2); // 顺滑搭接至三岭水泥马路东缘，零断缝！
      const exPt = sx + nx * span, ezPt = sz + nz * span;
      const yStart = b.baseY + 0.04;
      const yEnd = roadHeightAt(exPt, ezPt) + 0.03;

      // 1) 分段实心混凝土人行桥面 + 桥底承重主梁
      const nSeg = Math.max(6, Math.round(span / 1.65));
      const segL = span / nSeg + 0.14;
      for (let i = 0; i < nSeg; i++) {
        const f = (i + 0.5) / nSeg;
        const px = sx + nx * (span * f), pz = sz + nz * (span * f);
        const py = yStart + (yEnd - yStart) * f;
        addBox(verts, px, py - 0.14, pz, segL, 0.18, cfg.width, brYaw, deckCol, [8, 0]);
        addBox(verts, px, py - 0.62, pz, segL, 0.48, cfg.width - 0.35, brYaw, beamCol, [0, 0]);
        // 左右两侧防撞矮路缘
        for (const side of [-1, 1]) {
          const cx = px + rx * (side * (cfg.width * 0.5 - 0.14));
          const cz = pz + rz * (side * (cfg.width * 0.5 - 0.14));
          addBox(verts, cx, py + 0.04, cz, segL, 0.24, 0.24, brYaw, postCol, [0, 0]);
          // 上下两道深灰安全铁艺扶手横杆
          addBox(verts, cx, py + 0.62, cz, segL, 0.06, 0.07, brYaw, railCol, [0, 0]);
          addBox(verts, cx, py + 1.04, cz, segL, 0.08, 0.09, brYaw, railCol, [0, 0]);
        }
      }

      // 2) 桥下实心钢筋混凝土桥墩立柱（扎根自然山坡绝不悬空！）
      for (const fPier of [0.34, 0.72]) {
        const px = sx + nx * (span * fPier), pz = sz + nz * (span * fPier);
        const py = yStart + (yEnd - yStart) * fPier - 0.55;
        for (const side of [-1, 1]) {
          const cx = px + rx * (side * (cfg.width * 0.36));
          const cz = pz + rz * (side * (cfg.width * 0.36));
          const botY = H(cx, cz) - 2.0;
          if (py - botY > 0.3) {
            addBox(verts, cx, botY, cz, 0.62, py - botY, 0.62, brYaw, beamCol, [6, 0]);
          }
        }
      }

      // 3) 护栏石柱、加密竖向栏杆条与桥头暖色指引灯柱
      const nPosts = Math.max(3, Math.round(span / 3.2));
      for (let k = 0; k <= nPosts; k++) {
        const f = k / nPosts;
        const px = sx + nx * (span * f), pz = sz + nz * (span * f);
        const py = yStart + (yEnd - yStart) * f;
        for (const side of [-1, 1]) {
          const cx = px + rx * (side * (cfg.width * 0.5 - 0.14));
          const cz = pz + rz * (side * (cfg.width * 0.5 - 0.14));
          const isEnd = (k === 0 || k === nPosts);
          addBox(verts, cx, py + 0.04, cz, isEnd ? 0.28 : 0.18, 1.12, isEnd ? 0.28 : 0.18, brYaw, postCol, [0, 0]);
          if (isEnd) {
            addBox(verts, cx, py + 1.16, cz, 0.24, 0.18, 0.24, brYaw, [1.0, 0.90, 0.62], [5, 1.25]);
          }
        }
      }
      const nBal = Math.max(8, Math.round(span / 0.85));
      for (let k = 1; k < nBal; k++) {
        const f = k / nBal;
        const px = sx + nx * (span * f), pz = sz + nz * (span * f);
        const py = yStart + (yEnd - yStart) * f;
        for (const side of [-1, 1]) {
          const cx = px + rx * (side * (cfg.width * 0.5 - 0.14));
          const cz = pz + rz * (side * (cfg.width * 0.5 - 0.14));
          addBox(verts, cx, py + 0.26, cz, 0.05, 0.78, 0.05, brYaw, railCol, [0, 0]);
        }
      }
      // 桥头马路衔接处暖色夜景光晕
      addTerrainDiscDecal(lightVerts, exPt, ezPt, 0.24, 7.5, [1.0, 0.84, 0.50, 0.36], [1.0, 0.68, 0.28, 0.0], 10);

      // 4) 注册为完整可行走斜坡桥面（行人可直接从三岭马路跨桥走入各栋宿舍大门！）
      addWalkRamp(sx, sz, yStart + 0.03, exPt, ezPt, yEnd + 0.03, cfg.width * 0.5, false);
    }
  })();

  // 搭建 14 座真实「享坐车」摆渡车候车站牌（蓝白立柱 + 橙白「享坐车」顶灯 + 候车凳）
  for (const st of shuttleStops) {
    const px0 = (st.poleX !== undefined) ? st.poleX : (st.x + 4.8);
    const pz0 = (st.poleZ !== undefined) ? st.poleZ : (st.z + 3.2);
    const [sx, sz] = findClearSpot(px0, pz0, 1, 0.5, 0);
    const sy = Math.max(H(sx, sz) + 0.16, walkHeightAt(sx, sz));
    addBox(verts, sx, sy - 0.3, sz, 0.16, 2.75, 0.16, 0, [0.88, 0.90, 0.92], [0, 0]);
    addBox(verts, sx, sy + 2.15, sz, 0.95, 0.62, 0.14, 0, [0.16, 0.52, 0.88], [0, 0]);
    addBox(verts, sx, sy + 2.55, sz, 0.98, 0.20, 0.18, 0, [1.0, 0.62, 0.16], [5, 1.25]);
    addTerrainDiscDecal(lightVerts, sx, sz, 0.22, 4.5, [1.0, 0.72, 0.32, 0.32], [1.0, 0.60, 0.22, 0.0], 10);
  }

  // 享坐车真实往返巡航路线（逐点严格对齐实铺沥青+水泥马路，并自动吸附至最新平滑路网中心线，100% 绝不开出大马路！）
  const shuttlePathPts = [
    [-482, -80], [-442, -122], [-425.3, -141.0], [-404, -146], [-396, -160],
    [-372, -176], [-340, -196], [-324, -182], [-308, -154], [-296, -122], [-290, -108],
    [-320, -109], [-352, -104], [-374, -84], [-378, -56], [-366, -38], [-357, -23.5],
    [-348, -9], [-332, 16], [-318, 36], [-292, 98],
    [-318, 36], [-332, 16], [-348, -9], [-357, -23.5], [-366, -38], [-378, -56],
    [-374, -84], [-352, -104], [-320, -109], [-290, -108],
    [-242, -86], [-185, -56], [-128, -14], [-98, 2], [-52, 32], [-22, 34], [2, 46], [-2, 68],
    [2, 46], [-22, 34], [-52, 32], [-98, 2], [-128, -14], [-102, -4], [-86, -42], [-74, -84], [-68, -120],
    [-48, -144], [-34, -155], [-52, -162], [-72, -162], [-94, -172], [-108, -190], [-115, -210],
    [-106, -218], [-88, -230], [-64, -246], [-36, -264], [-8, -280], [20, -296], [42, -310],
    [69, -325], [97, -341], [125, -358], [156, -377], [188, -396], [220, -415], [246, -430],
    [256, -424], [268, -402], [280, -378], [292, -354], [256, -350],
    [222, -312], [202, -274], [222, -234], [242, -196], [262, -156], [274, -112],
    [292, -68], [332, -46], [385, -34], [435, -34], [472, -52], [505, -75], [540, -94],
    [550, -56], [562, -18], [571, 24], [572, 68], [578, 106], [586, 114], [614, 122], [644, 139], [674, 156]
  ];
  // 将摆渡车轨迹每 4.5m 细分并精准吸附到最新铺设的沥青/水泥大马路中心线上，彻底杜绝任何弯道压草或开出马路！
  function snapToPavedRoadCenter(x, z) {
    let bestX = x, bestZ = z, bestD = 12.0;
    for (let k = 0; k < builtRoadSegs.length; k++) {
      const s = builtRoadSegs[k];
      if (s.type !== 'asphalt' && s.type !== 'concrete') continue;
      if (x < s.minx - 10 || x > s.maxx + 10 || z < s.minz - 10 || z > s.maxz + 10) continue;
      const dx = x - s.x0, dz = z - s.z0;
      const along = Math.max(0, Math.min(s.len, dx * s.ux + dz * s.uz));
      const px = s.x0 + s.ux * along, pz = s.z0 + s.uz * along;
      const d = Math.hypot(x - px, z - pz);
      if (d < bestD) { bestD = d; bestX = px; bestZ = pz; }
    }
    return [bestX, bestZ];
  }
  const snappedOneWay = [];
  for (let i = 0; i < shuttlePathPts.length - 1; i++) {
    const a = shuttlePathPts[i], b = shuttlePathPts[i + 1];
    const segL = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const steps = Math.max(1, Math.ceil(segL / 4.5));
    for (let k = 0; k < steps; k++) {
      const t = k / steps;
      snappedOneWay.push(snapToPavedRoadCenter(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t));
    }
  }
  snappedOneWay.push(snapToPavedRoadCenter(...shuttlePathPts[shuttlePathPts.length - 1]));
  // 返程沿吸附后的精确道路中心线回到菜鸟驿站，再自动生成「中国靠右行驶双车道(+1.55m 右偏分道) + 端点平滑掉头弧」，
  // 让对向摆渡车在各自右侧车道有序错车，彻底杜绝迎面撞车！
  const fullShuttlePts = snappedOneWay.concat(snappedOneWay.slice(1, -1).reverse());
  const laneShuttlePts = [];
  const N_FP = fullShuttlePts.length;
  const LANE_OFF = 1.55;
  for (let i = 0; i < N_FP; i++) {
    const prev = fullShuttlePts[(i - 1 + N_FP) % N_FP];
    const cur  = fullShuttlePts[i];
    const next = fullShuttlePts[(i + 1) % N_FP];
    const d1x = cur[0] - prev[0], d1z = cur[1] - prev[1], l1 = Math.hypot(d1x, d1z) || 1;
    const d2x = next[0] - cur[0], d2z = next[1] - cur[1], l2 = Math.hypot(d2x, d2z) || 1;
    const u1x = d1x / l1, u1z = d1z / l1;
    const u2x = d2x / l2, u2z = d2z / l2;
    // 驾驶员视角右侧单位法线：right = (-fwdZ, +fwdX)
    const r1x = -u1z, r1z = u1x;
    const r2x = -u2z, r2z = u2x;
    const dot = u1x * u2x + u1z * u2z;
    if (dot < -0.35) {
      // 终点站 180° 掉头：先靠右侧进站，再顺滑绕弧切入对向右侧车道
      laneShuttlePts.push([cur[0] + r1x * LANE_OFF, cur[1] + r1z * LANE_OFF]);
      laneShuttlePts.push([cur[0] + u1x * 1.1, cur[1] + u1z * 1.1]);
      laneShuttlePts.push([cur[0] + r2x * LANE_OFF, cur[1] + r2z * LANE_OFF]);
    } else {
      let rx = r1x + r2x, rz = r1z + r2z;
      const rl = Math.hypot(rx, rz) || 1;
      rx /= rl; rz /= rl;
      laneShuttlePts.push([cur[0] + rx * LANE_OFF, cur[1] + rz * LANE_OFF]);
    }
  }
  // 轻度柔滑车道折线，保证过弯流畅不抖动
  const smoothLanePts = laneShuttlePts.map((p, i) => {
    const a = laneShuttlePts[(i - 1 + laneShuttlePts.length) % laneShuttlePts.length];
    const b = laneShuttlePts[(i + 1) % laneShuttlePts.length];
    return [a[0] * 0.16 + p[0] * 0.68 + b[0] * 0.16, a[1] * 0.16 + p[1] * 0.68 + b[1] * 0.16];
  });
  const busRoute = [];
  let routeTotal = 0;
  for (let i = 0; i < smoothLanePts.length; i++) {
    const a = smoothLanePts[i], b = smoothLanePts[(i + 1) % smoothLanePts.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 0.35) continue;
    busRoute.push({ ax: a[0], az: a[1], bx: b[0], bz: b[1], len, s0: routeTotal });
    routeTotal += len;
  }

  function sampleBusRoute(dist) {
    const d = ((dist % routeTotal) + routeTotal) % routeTotal;
    for (const seg of busRoute) {
      if (d <= seg.s0 + seg.len) {
        const t = (d - seg.s0) / (seg.len || 1);
        const x = seg.ax + (seg.bx - seg.ax) * t;
        const z = seg.az + (seg.bz - seg.az) * t;
        const yaw = Math.atan2(seg.bx - seg.ax, -(seg.bz - seg.az));
        return { x, z, yaw };
      }
    }
    return { x: smoothLanePts[0][0], z: smoothLanePts[0][1], yaw: 0 };
  }

  const buses = [
    { id: 0, name: '享坐车 · 1号摆渡车', s: routeTotal * 0.08, speed: 7.5, curSpeed: 7.5, x: 0, z: 0, y: 0, yaw: 0, pitch: 0, lastStop: '' },
    { id: 1, name: '享坐车 · 2号摆渡车', s: routeTotal * 0.33, speed: 7.5, curSpeed: 7.5, x: 0, z: 0, y: 0, yaw: 0, pitch: 0, lastStop: '' },
    { id: 2, name: '享坐车 · 3号摆渡车', s: routeTotal * 0.58, speed: 7.5, curSpeed: 7.5, x: 0, z: 0, y: 0, yaw: 0, pitch: 0, lastStop: '' },
    { id: 3, name: '享坐车 · 4号摆渡车', s: routeTotal * 0.83, speed: 7.5, curSpeed: 7.5, x: 0, z: 0, y: 0, yaw: 0, pitch: 0, lastStop: '' }
  ];

  // 有序智能行车调度：靠右分道行驶 + 同向安全车距跟车刹停 + 路口交叉礼让 + 对向会车文明减速，绝不撞车！
  function updateBuses(dt, onArriveStop) {
    for (const bus of buses) {
      let targetSpeed = bus.speed;
      if (dt > 0) {
        const fwdX = Math.sin(bus.yaw), fwdZ = -Math.cos(bus.yaw);
        const rightX = -fwdZ, rightZ = fwdX;
        for (const other of buses) {
          if (other === bus) continue;
          const dx = other.x - bus.x, dz = other.z - bus.z;
          const dist = Math.hypot(dx, dz);
          if (dist > 26.0) continue;
          const ahead = dx * fwdX + dz * fwdZ;
          const lat = Math.abs(dx * rightX + dz * rightZ);
          const oFwdX = Math.sin(other.yaw), oFwdZ = -Math.cos(other.yaw);
          const dirDot = fwdX * oFwdX + fwdZ * oFwdZ;
          if (dirDot > 0.35) {
            // 同向跟车：保持 >=11m 安全车距，前车慢则平滑减速/刹停绝不追尾
            if (ahead > 0 && ahead < 24.0 && lat < 3.2) {
              const lim = ahead < 11.0 ? 0.0 : bus.speed * ((ahead - 11.0) / 13.0);
              if (lim < targetSpeed) targetSpeed = lim;
            }
          } else {
            // 对向会车或路口交叉：若轨迹逼近(lat<2.3m)则编号大的车主动礼让停候；正常分道错车则文明减速至 5.0m/s
            if (ahead > -1.0 && ahead < 16.0) {
              if (lat < 2.35 && bus.id > other.id) {
                const lim = ahead < 10.5 ? 0.0 : 2.6;
                if (lim < targetSpeed) targetSpeed = lim;
              } else if (dist < 16.0) {
                if (5.0 < targetSpeed) targetSpeed = 5.0;
              }
            }
          }
        }
        const rate = targetSpeed < bus.curSpeed ? 9.5 : 5.0;
        const maxDelta = rate * dt;
        if (Math.abs(targetSpeed - bus.curSpeed) <= maxDelta) bus.curSpeed = targetSpeed;
        else bus.curSpeed += Math.sign(targetSpeed - bus.curSpeed) * maxDelta;
      }

      bus.s = (bus.s + bus.curSpeed * dt) % routeTotal;
      const p = sampleBusRoute(bus.s);
      bus.x = p.x; bus.z = p.z;
      if (dt > 0) {
        let dy = p.yaw - bus.yaw;
        while (dy > Math.PI) dy -= Math.PI * 2;
        while (dy < -Math.PI) dy += Math.PI * 2;
        bus.yaw += dy * Math.min(1, dt * 8.5);
      } else {
        bus.yaw = p.yaw;
      }
      bus.y = roadHeightAt(bus.x, bus.z) + 0.02;
      const fwdX = Math.sin(bus.yaw), fwdZ = -Math.cos(bus.yaw);
      const hF = roadHeightAt(bus.x + fwdX * 2.2, bus.z + fwdZ * 2.2);
      const hB = roadHeightAt(bus.x - fwdX * 2.2, bus.z - fwdZ * 2.2);
      bus.pitch = Math.atan2(hF - hB, 4.4);
      // 到站播报检测
      for (const st of shuttleStops) {
        if (Math.hypot(bus.x - st.x, bus.z - st.z) < 8.5) {
          if (bus.lastStop !== st.name) {
            bus.lastStop = st.name;
            if (onArriveStop) onArriveStop(bus, st);
          }
          break;
        }
      }
    }
  }
  updateBuses(0);

  /* ---------------- 实拍薄荷青共享电单车（含一岭/二岭/三岭/四岭专属扫码停车点！） ---------------- */
  const bikePalette = [
    { label: '数科院薄荷青电驴', body: [0.34, 0.88, 0.88], accent: [0.54, 0.57, 0.60] },
    { label: '校园小蓝电驴', body: [0.14, 0.66, 0.96], accent: [0.62, 0.65, 0.68] },
    { label: '校园小黄电驴', body: [0.98, 0.78, 0.14], accent: [0.22, 0.24, 0.26] }
  ];
  const bikes = landmarks.map((lm, i) => {
    const [bx, bz] = findClearSpot(lm.x + 8, lm.z + 6, 0.7, 0.7, 0);
    const pal = bikePalette[i % bikePalette.length];
    addTerrainDiscDecal(aoVerts, bx, bz, 0.16, 1.9, [0.14, 0.72, 0.78, 0.28], [0.14, 0.72, 0.78, 0.0], 12);
    return {
      id: i, label: pal.label, body: pal.body, accent: pal.accent,
      x: bx, z: bz, yaw: (i * 1.1) % (Math.PI * 2), pitch: 0, roll: 0,
      homeX: bx, homeZ: bz,
      needScan: true, scanCost: 1, unlocked: false, ridge: lm.title || '校园主干道',
      plateNo: 'XSH-' + String(100 + i)
    };
  });

  const [wbX, wbZ] = axPt(190, -12.5);
  bikes.unshift({
    id: 99, label: '数科院迎宾薄荷青', body: [0.34, 0.88, 0.88], accent: [0.56, 0.59, 0.62],
    x: wbX, z: wbZ, yaw: spawnYaw, pitch: 0, roll: 0,
    homeX: wbX, homeZ: wbZ,
    needScan: true, scanCost: 1, unlocked: false, ridge: '中轴迎宾大道',
    plateNo: 'XSH-001'
  });

  // 一岭、二岭、三岭、四岭专属「共享电单车扫码停车点」（地面白线框 + 二维码立牌 + 每岭多辆整齐停放的扫码共享车！）
  const ridgeBikeStations = [
    { ridge: '一岭', name: '一岭宿舍区扫码停车点', x: -236, z: 128, yaw: 0.45, count: 3 },
    { ridge: '一岭', name: '一岭1-6栋路口扫码点', x: -196, z: 184, yaw: -0.35, count: 2 },
    { ridge: '二岭', name: '二岭二食堂扫码停车点', x: -4, z: 88, yaw: 1.52, count: 3 },
    { ridge: '二岭', name: '二岭天猫超市扫码点', x: 2, z: 114, yaw: 1.48, count: 2 },
    { ridge: '三岭', name: '三岭天猫超市扫码停车点', x: 254, z: -158, yaw: -1.10, count: 3 },
    { ridge: '三岭', name: '三岭3号食堂扫码点', x: 208, z: -264, yaw: -0.82, count: 2 },
    { ridge: '四岭', name: '四岭4号食堂环岛扫码点', x: 536, z: -86, yaw: -2.15, count: 3 },
    { ridge: '四岭', name: '四岭宿舍主干道扫码点', x: 574, z: 58, yaw: -1.55, count: 3 }
  ];
  let ridgeBikeId = 200;
  for (const st of ridgeBikeStations) {
    const [sx, sz] = findClearSpot(st.x, st.z, 1.2, 1.2, 0);
    const sy = walkHeightAt(sx, sz);
    const ca = Math.cos(st.yaw), sa = Math.sin(st.yaw);
    const bayLen = st.count * 1.35 + 1.1;
    // 地面浅蓝停车区底色 + 白色停车线框
    addTerrainDiscDecal(aoVerts, sx, sz, 0.25, bayLen * 0.62, [0.10, 0.72, 0.92, 0.30], [0.10, 0.72, 0.92, 0.04], 16);
    addBox(verts, sx, sy + 0.015, sz, bayLen, 0.03, 2.35, st.yaw, [0.88, 0.94, 0.98], [0, 0]);
    addBox(verts, sx, sy + 0.025, sz, bayLen - 0.24, 0.025, 2.11, st.yaw, [0.36, 0.42, 0.48], [0, 0]);
    // 停车点侧边「扫码骑行」二维码立牌
    const signX = sx + ca * (bayLen * 0.5 + 0.35);
    const signZ = sz + sa * (bayLen * 0.5 + 0.35);
    const signY = walkHeightAt(signX, signZ);
    addBox(verts, signX, signY, signZ, 0.12, 1.85, 0.12, st.yaw, [0.12, 0.28, 0.48], [0, 0]);
    addBox(verts, signX, signY + 1.32, signZ, 0.72, 0.78, 0.09, st.yaw, [0.08, 0.52, 0.86], [0, 0]);
    addBox(verts, signX, signY + 1.36, signZ, 0.52, 0.52, 0.11, st.yaw, [0.97, 0.98, 0.99], [5, 0.35]);
    // 立体简化二维码方块装饰
    addBox(verts, signX - ca * 0.13, signY + 1.48, signZ - sa * 0.13, 0.14, 0.14, 0.12, st.yaw, [0.10, 0.12, 0.16], [0, 0]);
    addBox(verts, signX + ca * 0.13, signY + 1.48, signZ + sa * 0.13, 0.14, 0.14, 0.12, st.yaw, [0.10, 0.12, 0.16], [0, 0]);
    addBox(verts, signX - ca * 0.13, signY + 1.24, signZ - sa * 0.13, 0.14, 0.14, 0.12, st.yaw, [0.10, 0.12, 0.16], [0, 0]);
    addBox(verts, signX + ca * 0.08, signY + 1.26, signZ + sa * 0.08, 0.18, 0.10, 0.12, st.yaw, [0.10, 0.78, 0.46], [5, 0.8]);

    // 整齐停放多辆共享电单车
    for (let k = 0; k < st.count; k++) {
      const latOff = (k - (st.count - 1) * 0.5) * 1.28;
      const rawX = sx + ca * latOff;
      const rawZ = sz + sa * latOff;
      const [bx, bz] = findClearSpot(rawX, rawZ, 0.55, 0.55, 0);
      const pal = bikePalette[(ridgeBikeId + k) % bikePalette.length];
      bikes.push({
        id: ridgeBikeId,
        label: st.ridge + '·' + pal.label,
        body: pal.body,
        accent: pal.accent,
        x: bx, z: bz, yaw: st.yaw, pitch: 0, roll: 0,
        homeX: bx, homeZ: bz,
        needScan: true,
        scanCost: 1,
        unlocked: false,
        ridge: st.name,
        plateNo: st.ridge + '-' + String(ridgeBikeId)
      });
      ridgeBikeId++;
    }
  }

  /* ---------------- 3 只互动校园小橘猫 ---------------- */
  const [cat1X, cat1Z] = axPt(188, -8.5);
  const catSpots = [
    { name: '中轴迎宾橘座', x: cat1X, z: cat1Z, r: 2.0 },
    { name: '二食堂干饭咪', x: landmarks[6].x + 3.5, z: landmarks[6].z + 2.5, r: 2.6 },
    { name: '光明顶看日落猫', x: gmdFrontX + 3.0, z: gmdFrontZ - 1.2, r: 1.6 }
  ];
  const cats = catSpots.map((c, idx) => ({
    id: idx, name: c.name, cx: c.x, cz: c.z, x: c.x, z: c.z, yaw: idx * 1.7, r: c.r, phase: idx * 2.1, pets: 0
  }));

  function updateCats(time) {
    for (const cat of cats) {
      const a = time * 0.35 + cat.phase;
      const nx = cat.cx + Math.cos(a) * cat.r;
      const nz = cat.cz + Math.sin(a) * cat.r;
      cat.yaw = Math.atan2(nx - cat.x, -(nz - cat.z));
      cat.x = nx; cat.z = nz;
    }
  }
  updateCats(0);

  /* ---------------- 路灯 + 全校步行路网照明 + 校园林荫行道树 + 大王椰子 + 阔叶树 ---------------- */
  const treeCounts = { n: 0 };
  function addLamp(x, z, armYaw, opts) {
    if (inAnyBuilding(x, z, 1.8) || inAnyParkingLot(x, z, 0.8)) return false;
    opts = opts || {};
    const yaw = (typeof armYaw === 'number') ? armYaw : 0;
    const ca = Math.cos(yaw), sa = Math.sin(yaw);
    const y = (typeof opts.baseY === 'number') ? opts.baseY : H(x, z);
    const short = !!opts.short;
    const poleH = short ? 4.5 : 6.4;
    const reach = short ? 1.25 : 2.15;
    lampPositions.push([x, z]);

    const poleCol = [0.56, 0.60, 0.65];
    const baseCol = [0.22, 0.25, 0.29];
    const headCol = [0.34, 0.38, 0.43];
    const bulbCol = short ? [1.0, 0.90, 0.66] : [0.98, 0.96, 0.88];

    // 灯杆法兰底座 + 银灰直杆（顶端平滑咬合弯臂无断缝）
    addBox(verts, x, y - 0.5, z, 0.34, 0.72, 0.34, yaw, baseCol, [0, 0]);
    addBox(verts, x, y + 0.18, z, 0.16, poleH - 0.52, 0.16, yaw, poleCol, [0, 0]);
    // 实拍同款优雅弧形弯臂（严丝合缝咬合直杆顶并朝向路面外伸！）
    const h0 = y + poleH - 0.82;
    addBox(verts, x + ca * (reach * 0.12), h0 + 0.28, z + sa * (reach * 0.12), reach * 0.34, 0.52, 0.14, yaw, poleCol, [0, 0]);
    addBox(verts, x + ca * (reach * 0.50), h0 + 0.70, z + sa * (reach * 0.50), reach * 0.68, 0.13, 0.13, yaw, poleCol, [0, 0]);
    addBox(verts, x + ca * (reach * 0.86), h0 + 0.77, z + sa * (reach * 0.86), reach * 0.44, 0.11, 0.12, yaw, poleCol, [0, 0]);
    // 现代 LED 灯头外壳 + 超高亮自发光灯面（vParam.y=3.8 标记为通宵路灯，0点后依然明亮！）
    const hx = x + ca * reach, hz = z + sa * reach;
    addBox(verts, hx, h0 + 0.78, hz, 0.62, 0.11, 0.28, yaw, headCol, [0, 0]);
    addBox(verts, hx, h0 + 0.68, hz, 0.54, 0.11, 0.24, yaw, bulbCol, [5, 3.8]);
    // 灯头下方十字形 3D 夜间暖光晕光束（晚上抬头看路灯更有耀眼光芒感！）
    const bulbY = h0 + 0.66;
    const coneH = short ? 1.85 : 2.65;
    const coneR = short ? 0.95 : 1.35;
    const hTopC = short ? [1.0, 0.92, 0.68, 0.42] : [1.0, 0.97, 0.88, 0.46];
    const hBotC = [1.0, 0.90, 0.66, 0.0];
    for (let k = 0; k < 2; k++) {
      const a = yaw + k * Math.PI * 0.5;
      const dxH = Math.cos(a) * coneR, dzH = Math.sin(a) * coneR;
      lightVerts.push(hx, bulbY, hz, hTopC[0], hTopC[1], hTopC[2], hTopC[3]);
      lightVerts.push(hx - dxH, bulbY - coneH, hz - dzH, hBotC[0], hBotC[1], hBotC[2], 0);
      lightVerts.push(hx + dxH, bulbY - coneH, hz + dzH, hBotC[0], hBotC[1], hBotC[2], 0);
    }

    // 主干道灯杆双面校园宣传道旗（实拍图 4 同款暖橙/蓝双色竖旗！）
    if (opts.flags) {
      const fCol1 = [0.88, 0.38, 0.16], fCol2 = [0.16, 0.48, 0.84];
      const fx = x + ca * 0.36, fz = z + sa * 0.36;
      const bx = x - ca * 0.36, bz = z - sa * 0.36;
      addBox(verts, fx, y + 3.10, fz, 0.52, 1.25, 0.05, yaw, fCol1, [0, 0]);
      addBox(verts, bx, y + 3.10, bz, 0.52, 1.25, 0.05, yaw, fCol2, [0, 0]);
    }
    // 夜间路面明亮大光斑：照亮整条马路与步道，0点后依然通宵长明！
    const glowCol = short ? [1.0, 0.90, 0.60, 0.92] : [1.0, 0.96, 0.86, 0.98];
    const glowEdge = short ? [1.0, 0.76, 0.38, 0.0] : [0.96, 0.90, 0.74, 0.0];
    const surfY = (px, pz) => {
      const ry = roadHeightAt(px, pz);
      const wy = walkHeightAt(px, pz);
      let top = Math.max(ry, H(px, pz) + 0.16);
      if (wy > -1e8 && wy > top) top = wy;
      return top + 0.09;
    };
    const addOrientedLightOval = (cx0, cz0, ux0, uz0, lenH, widH, segs) => {
      const rx0 = -uz0, rz0 = ux0;
      const N = segs || 14;
      const cy0 = surfY(cx0, cz0);
      for (let i = 0; i < N; i++) {
        const a0 = (i / N) * Math.PI * 2, a1 = ((i + 1) / N) * Math.PI * 2;
        const c0 = Math.cos(a0) * lenH, s0 = Math.sin(a0) * widH;
        const c1 = Math.cos(a1) * lenH, s1 = Math.sin(a1) * widH;
        const x0 = cx0 + ux0 * c0 + rx0 * s0, z0 = cz0 + uz0 * c0 + rz0 * s0;
        const x1 = cx0 + ux0 * c1 + rx0 * s1, z1 = cz0 + uz0 * c1 + rz0 * s1;
        lightVerts.push(cx0, cy0, cz0, glowCol[0], glowCol[1], glowCol[2], glowCol[3]);
        lightVerts.push(x0, surfY(x0, z0), z0, glowEdge[0], glowEdge[1], glowEdge[2], glowEdge[3]);
        lightVerts.push(x1, surfY(x1, z1), z1, glowEdge[0], glowEdge[1], glowEdge[2], glowEdge[3]);
      }
    };
    if (opts.roadCenter && opts.roadDir) {
      // 道路路灯：大范围明亮光斑沿车道连成一片，晚上骑车/走路视线清晰！
      const rhw = (opts.roadHalfW || 3.8) + 1.1;
      const rlen = short ? 10.8 : 16.5;
      addOrientedLightOval(opts.roadCenter[0], opts.roadCenter[1], opts.roadDir[0], opts.roadDir[1], rlen, rhw, 14);
    } else {
      // 广场/步道灯：扩大照明覆盖半径
      const lxC = hx + ca * (short ? 0.9 : 1.8), lzC = hz + sa * (short ? 0.9 : 1.8);
      const rad = short ? 7.4 : 9.8;
      addOrientedLightOval(lxC, lzC, ca, sa, rad, rad * 0.88, 12);
    }
    addTerrainDiscDecal(aoVerts, x, z, 0.15, 0.85, [0.02, 0.03, 0.05, 0.30], [0.02, 0.03, 0.05, 0.0], 8);
    return true;
  }

  // 校园道路圆牌交通标志杆（限速20 / 禁止停车 / 禁止鸣笛，对照实拍图 4 右侧！）
  function addTrafficSignPost(x, z, yaw) {
    if (inAnyBuilding(x, z, 1.5)) return;
    const y = H(x, z);
    addBox(verts, x, y - 0.3, z, 0.10, 3.65, 0.10, yaw, [0.68, 0.71, 0.74], [0, 0]);
    const signs = [
      [3.22, [0.94, 0.94, 0.94], [0.84, 0.16, 0.16]], // 限速20 白底红圈
      [2.54, [0.16, 0.34, 0.76], [0.84, 0.16, 0.16]], // 禁止停车 蓝底红叉
      [1.86, [0.94, 0.94, 0.94], [0.84, 0.16, 0.16]]  // 禁止鸣笛 白底红圈
    ];
    for (const [hOff, innerCol, rimCol] of signs) {
      addBox(verts, x, y + hOff, z, 0.56, 0.56, 0.06, yaw, rimCol, [0, 0]);
      addBox(verts, x, y + hOff, z, 0.42, 0.42, 0.08, yaw, innerCol, [0, 0]);
    }
  }

  // 全校可步行道路自动配齐弯臂路灯 + 茂密校园行道树 + 地标周边避路景观小品（100% 避让所有道路与停车场，绝不挡路！）
  (function populateAllWalkwayLampsAndAvenueTrees() {
    function tooCloseToRoad(x, z, extraPad) {
      for (let k = 0; k < builtRoadSegs.length; k++) {
        const s = builtRoadSegs[k];
        const lim = s.halfW + extraPad;
        if (x < s.minx - extraPad || x > s.maxx + extraPad || z < s.minz - extraPad || z > s.maxz + extraPad) continue;
        const dx = x - s.x0, dz = z - s.z0;
        const along = Math.max(0, Math.min(s.len, dx * s.ux + dz * s.uz));
        const px = s.x0 + s.ux * along, pz = s.z0 + s.uz * along;
        if (Math.hypot(x - px, z - pz) < lim) return true;
      }
      return false;
    }
    // 体育场外圈 12 盏路灯 & 地标周边花坛/长椅/地灯（严格避让全校路面，绝不挡路！）
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const lx = Math.cos(a) * 48.0, lz = Math.sin(a) * 88.0;
      const wx = 11.5 + lx * 0.878 - lz * 0.478, wz = -73.3 + lx * 0.478 + lz * 0.878;
      if (!tooCloseToRoad(wx, wz, 0.8)) addLamp(wx, wz, Math.atan2(-73.3 - wz, 11.5 - wx));
    }
    for (const lm of landmarks) {
      if (lm.id === 'stadium' || lm.id === 'library') continue;
      if (!tooCloseToRoad(lm.x - 7.5, lm.z + 5.5, 3.6) && !inAnyParkingLot(lm.x - 7.5, lm.z + 5.5, 2.0)) {
        addPlanter(lm.x - 7.5, lm.z + 5.5, 5.5, 2.2, 0.2);
      }
      if (!tooCloseToRoad(lm.x + 6.5, lm.z - 5.0, 2.2) && !inAnyParkingLot(lm.x + 6.5, lm.z - 5.0, 1.5)) {
        addBench(lm.x + 6.5, lm.z - 5.0, -0.3);
      }
      if (!tooCloseToRoad(lm.x - 4.5, lm.z + 3.0, 1.4)) addBollard(lm.x - 4.5, lm.z + 3.0);
      if (!tooCloseToRoad(lm.x + 4.5, lm.z - 3.0, 1.4)) addBollard(lm.x + 4.5, lm.z - 3.0);
    }
    function tooCloseToLamp(x, z, minD) {
      const d2 = minD * minD;
      for (let i = 0; i < lampPositions.length; i++) {
        const dx = x - lampPositions[i][0], dz = z - lampPositions[i][1];
        if (dx * dx + dz * dz < d2) return true;
      }
      return false;
    }
    const avenueTrees = [];
    function tooCloseToAvenueTree(x, z, minD) {
      const d2 = minD * minD;
      for (let i = 0; i < avenueTrees.length; i++) {
        const dx = x - avenueTrees[i][0], dz = z - avenueTrees[i][1];
        if (dx * dx + dz * dz < d2) return true;
      }
      return false;
    }
    // 确定性伪随机（供行道树自然姿态变化）
    let seed = 20261202;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

    // 严禁在图书馆门前大台阶、中轴发光大台阶、一号新校门平整广场及圆环岛内刷出路灯杆或行道树！
    function inAxisStairZone(x, z) {
      if (inAnyRoundabout(x, z, 1.8)) return true;
      const dx = x - AX_OX, dz = z - AX_OZ;
      const d = dx * AX_NWX + dz * AX_NWZ;
      const lat = Math.abs(dx * AX_RX + dz * AX_RZ);
      return (d >= 18 && d <= 52 && lat < 23) || (d >= 58 && d <= 114 && lat < 19) || (d >= 258 && d <= 304 && lat < 16);
    }
    let lampAcc = 0, treeAcc = 0, sideToggle = 1, treeToggle = 1;
    for (let k = 0; k < builtRoadSegs.length; k++) {
      const s = builtRoadSegs[k];
      if (s.len < 0.8) continue;
      // 跳过友谊路校外超远段（校内路网优先）
      const mx = (s.x0 + s.x1) * 0.5, mz = (s.z0 + s.z1) * 0.5;
      const isAsphalt = s.type === 'asphalt';
      const isConcrete = s.type === 'concrete';
      const isFoot = s.type === 'footpath' || s.type === 'redtrail';
      const lampStep = isAsphalt ? 22.0 : (isConcrete ? 24.0 : 20.0);
      lampAcc += s.len;
      if (lampAcc >= lampStep) {
        lampAcc = 0;
        const rx = -s.uz, rz = s.ux;
        const side = sideToggle;
        sideToggle = -sideToggle;
        for (const trySide of [side, -side]) {
          const off = s.halfW + (isFoot ? 0.65 : 0.92);
          const lx = mx + rx * trySide * off;
          const lz = mz + rz * trySide * off;
          if (tooCloseToRoad(lx, lz, 0.25)) continue;
          if (inAxisStairZone(lx, lz)) continue;
          if (tooCloseToLamp(lx, lz, isFoot ? 15.0 : 17.5)) continue;
          if (inAnyBuilding(lx, lz, 1.9)) continue;
          // 弯臂朝向马路中心 (-trySide * rx, -trySide * rz)，光斑精准打在道路车道顶面！
          const armYaw = Math.atan2(-rz * trySide, -rx * trySide);
          const placed = addLamp(lx, lz, armYaw, {
            short: isFoot,
            flags: isAsphalt && (lampPositions.length % 3 === 0),
            baseY: Math.min((s.y0 + s.y1) * 0.5, H(lx, lz)),
            roadCenter: [mx, mz],
            roadDir: [s.ux, s.uz],
            roadHalfW: s.halfW
          });
          if (placed) break;
        }
      }

      // 大学生活感：沥青主道与水泥校园大道两侧种植茂密行道树（避开建筑、路床与运动场内圈）
      if (isAsphalt || isConcrete) {
        treeAcc += s.len;
        const treeStep = isAsphalt ? 13.5 : 16.5;
        if (treeAcc >= treeStep) {
          treeAcc = 0;
          const rx = -s.uz, rz = s.ux;
          const tSide = treeToggle;
          treeToggle = -treeToggle;
          for (const side of (isAsphalt ? [1, -1] : [tSide])) {
            const off = s.halfW + 2.75 + rnd() * 0.85;
            const tx = mx + rx * side * off;
            const tz = mz + rz * side * off;
            // 避开体育场跑道内圈与图书馆/中轴大台阶区域
            if (tx > -45 && tx < 68 && tz > -160 && tz < 15) continue;
            if (inAxisStairZone(tx, tz)) continue;
            if (tooCloseToRoad(tx, tz, 1.35)) continue;
            if (inAnyBuilding(tx, tz, 3.0) || inAnyParkingLot(tx, tz, 1.8)) continue;
            if (tooCloseToAvenueTree(tx, tz, 9.2)) continue;
            avenueTrees.push([tx, tz]);
            if (rnd() < 0.26) addBauhiniaTreeGeom(tx, tz, 0.92 + rnd() * 0.34, rnd);
            else addTreeGeom(tx, tz, 0.94 + rnd() * 0.34, rnd);
          }
        }
      }
    }

    // 关键校园路口加装实拍同款「限速20 / 禁停 / 禁鸣」三联圆牌交通标志杆
    const signSpots = [
      [-430, -134, 0.6], [-294, -104, 0.4], [-134, -19, 0.8],
      [-74, -124, 1.4], [196, -268, 0.5], [532, -88, -0.5]
    ];
    for (const [sx, sz, syaw] of signSpots) {
      if (!tooCloseToRoad(sx, sz, 0.15)) addTrafficSignPost(sx, sz, syaw);
    }
  })();

  function addPalmGeom(x, z, s) {
    if (exactRoadAt(x, z, 1.35) || inNoFoliageZone(x, z, 1.5)) return;
    const y = H(x, z);
    const trunkH = 6.2 * s, r0 = 0.24 * s, r1 = 0.14 * s;
    const whiteBase = [0.88, 0.88, 0.86], bark = [0.46, 0.42, 0.36];
    const TN = 5;
    for (let i = 0; i < TN; i++) {
      const a0 = (i / TN) * Math.PI * 2, a1 = ((i + 1) / TN) * Math.PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      const nx = Math.cos((a0 + a1) * 0.5), nz = Math.sin((a0 + a1) * 0.5);
      quad(verts, [x + c0 * r0, y - 0.5, z + s0 * r0], [x + c1 * r0, y - 0.5, z + s1 * r0],
        [x + c1 * (r0 * 0.88), y + 1.3 * s, z + s1 * (r0 * 0.88)], [x + c0 * (r0 * 0.88), y + 1.3 * s, z + s0 * (r0 * 0.88)],
        [nx, 0, nz], whiteBase, [0, 0]);
      quad(verts, [x + c0 * (r0 * 0.88), y + 1.3 * s, z + s0 * (r0 * 0.88)], [x + c1 * (r0 * 0.88), y + 1.3 * s, z + s1 * (r0 * 0.88)],
        [x + c1 * r1, y + trunkH, z + s1 * r1], [x + c0 * r1, y + trunkH, z + s0 * r1],
        [nx, 0, nz], bark, [0, 0]);
    }
    const topY = y + trunkH;
    const frondCol1 = [0.15, 0.44, 0.15], frondCol2 = [0.22, 0.54, 0.19];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + (x * 0.1);
      const dx = Math.cos(a), dz = Math.sin(a), px = -dz, pz = dx;
      const len = 3.0 * s, w = 0.56 * s;
      const p0 = [x, topY, z];
      const pMidL = [x + dx * len * 0.52 + px * w, topY + 0.58 * s, z + dz * len * 0.52 + pz * w];
      const pMidR = [x + dx * len * 0.52 - px * w, topY + 0.58 * s, z + dz * len * 0.52 - pz * w];
      const pTip = [x + dx * len, topY - 0.72 * s, z + dz * len];
      const fc = i % 2 ? frondCol1 : frondCol2;
      tri(verts, p0, pMidL, pMidR, [0, 1, 0], fc, fc, fc, [0, 0], [0, 0], [0, 0], [0, 0]);
      tri(verts, pMidL, pTip, pMidR, [dx * 0.4, 0.85, dz * 0.4], fc, frondCol1, fc, [0, 0], [0, 0], [0, 0], [0, 0]);
    }
    addTerrainDiscDecal(aoVerts, x, z, 0.15, 2.3 * s, [0.02, 0.05, 0.03, 0.32], [0.02, 0.05, 0.03, 0.0], 8);
  }

  // 图书馆南侧也点缀几棵大王椰子，西辅门前点缀两排
  if (gateB) {
    for (let k = -2; k <= 2; k++) {
      if (k === 0) continue;
      const px = gateB.cx + k * 13, pz = gateB.cz + 18;
      if (!inAnyBuilding(px, pz, 2.5)) addPalmGeom(px, pz, 1.0);
    }
  }

  // 蓬松多簇弯干阔叶大树（比旧版饱满 3 倍；严禁种在任何马路上，并自动避开风雨球馆、停车场、圆环岛与新建广场建筑！）
  function addTreeGeom(x, z, s, rnd) {
    if (exactRoadAt(x, z, 1.35) || inNoFoliageZone(x, z, 2.2)) return;
    const y = H(x, z);
    const trunkH = (2.2 + rnd() * 1.1) * s;
    const leanX = (rnd() - 0.5) * 0.55 * s, leanZ = (rnd() - 0.5) * 0.55 * s;
    const r0 = 0.24 * s, r1 = 0.13 * s;
    const whiteB = [0.85, 0.85, 0.82];
    const trunkCol = [0.34 + rnd() * 0.05, 0.24 + rnd() * 0.04, 0.17 + rnd() * 0.03];
    const TN = 5;
    for (let i = 0; i < TN; i++) {
      const a0 = (i / TN) * Math.PI * 2, a1 = ((i + 1) / TN) * Math.PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      const nx = Math.cos((a0 + a1) * 0.5), nz = Math.sin((a0 + a1) * 0.5);
      // 校园特色下段刷白 + 微弯树干
      quad(verts, [x + c0 * r0, y - 0.8, z + s0 * r0], [x + c1 * r0, y - 0.8, z + s1 * r0],
        [x + leanX * 0.35 + c1 * (r0 * 0.85), y + 0.9 * s, z + leanZ * 0.35 + s1 * (r0 * 0.85)],
        [x + leanX * 0.35 + c0 * (r0 * 0.85), y + 0.9 * s, z + leanZ * 0.35 + s0 * (r0 * 0.85)],
        [nx, 0.05, nz], whiteB, [0, 0]);
      quad(verts,
        [x + leanX * 0.35 + c0 * (r0 * 0.85), y + 0.9 * s, z + leanZ * 0.35 + s0 * (r0 * 0.85)],
        [x + leanX * 0.35 + c1 * (r0 * 0.85), y + 0.9 * s, z + leanZ * 0.35 + s1 * (r0 * 0.85)],
        [x + leanX + c1 * r1, y + trunkH + 0.5 * s, z + leanZ + s1 * r1],
        [x + leanX + c0 * r1, y + trunkH + 0.5 * s, z + leanZ + s0 * r1],
        [nx, 0.05, nz], trunkCol, [0, 0]);
    }
    const hueShift = (rnd() - 0.5) * 0.07;
    const gDark = [0.11 + hueShift * 0.5, 0.28 + hueShift, 0.11];
    const gMid = [0.17 + hueShift * 0.6, 0.39 + hueShift, 0.14];
    const gTop = [0.26 + hueShift * 0.7, 0.49 + hueShift, 0.19];

    const treeSeed = rnd();
    function addCrownCluster(cx, cy, cz, rad, hLow, hHigh) {
      const N = 6;
      const top = [cx, cy + hHigh, cz], bot = [cx, cy - hLow, cz];
      const pr = [11, treeSeed];
      for (let i = 0; i < N; i++) {
        const a0 = (i / N) * Math.PI * 2, a1 = ((i + 1) / N) * Math.PI * 2;
        const p0 = [cx + Math.cos(a0) * rad, cy, cz + Math.sin(a0) * rad];
        const p1 = [cx + Math.cos(a1) * rad, cy, cz + Math.sin(a1) * rad];
        const nx = Math.cos((a0 + a1) * 0.5), nz = Math.sin((a0 + a1) * 0.5);
        const cSide = (i % 2) ? gMid : gTop;
        tri(verts, p0, p1, top, [nx * 0.72, 0.68, nz * 0.72], cSide, cSide, gTop, [0, 0], [0, 0], [0, 0], pr);
        tri(verts, p1, p0, bot, [nx * 0.65, -0.75, nz * 0.65], gDark, gDark, gDark, [0, 0], [0, 0], [0, 0], pr);
      }
    }
    const cr = (2.3 + rnd() * 0.75) * s;
    const tx = x + leanX, tz = z + leanZ;
    addCrownCluster(tx, y + trunkH + cr * 0.52, tz, cr, cr * 0.44, cr * 0.82);
    const a1 = rnd() * Math.PI * 2;
    const a2 = a1 + 2.1 + rnd() * 0.6;
    addCrownCluster(tx + Math.cos(a1) * cr * 0.55, y + trunkH + cr * 0.78, tz + Math.sin(a1) * cr * 0.55, cr * 0.74, cr * 0.35, cr * 0.66);
    addCrownCluster(tx + Math.cos(a2) * cr * 0.52, y + trunkH + cr * 0.96, tz + Math.sin(a2) * cr * 0.52, cr * 0.66, cr * 0.32, cr * 0.62);
    addTerrainDiscDecal(aoVerts, x, z, 0.14, cr * 1.25, [0.02, 0.05, 0.03, 0.32], [0.02, 0.05, 0.03, 0.0], 8);
    treeCounts.n++;
  }

  // 南宁洋紫荆盛放花树（微弯枝干 + 多簇粉红/洋红/浅粉白盛开花冠 + 地面落英粉红花毯，style = 13）
  function addBauhiniaTreeGeom(x, z, s, rnd, forcePlace) {
    if (!forcePlace && (exactRoadAt(x, z, 1.25) || inNoFoliageZone(x, z, 1.8))) return;
    const y = walkHeightAt(x, z);
    const trunkH = (2.1 + rnd() * 0.9) * s;
    const leanX = (rnd() - 0.5) * 0.65 * s, leanZ = (rnd() - 0.5) * 0.65 * s;
    const r0 = 0.22 * s, r1 = 0.12 * s;
    const whiteB = [0.87, 0.86, 0.84];
    const bark = [0.36 + rnd() * 0.04, 0.25 + rnd() * 0.03, 0.20 + rnd() * 0.03];
    const TN = 5;
    for (let i = 0; i < TN; i++) {
      const a0 = (i / TN) * Math.PI * 2, a1 = ((i + 1) / TN) * Math.PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      const nx = Math.cos((a0 + a1) * 0.5), nz = Math.sin((a0 + a1) * 0.5);
      quad(verts, [x + c0 * r0, y - 0.8, z + s0 * r0], [x + c1 * r0, y - 0.8, z + s1 * r0],
        [x + leanX * 0.35 + c1 * (r0 * 0.84), y + 0.85 * s, z + leanZ * 0.35 + s1 * (r0 * 0.84)],
        [x + leanX * 0.35 + c0 * (r0 * 0.84), y + 0.85 * s, z + leanZ * 0.35 + s0 * (r0 * 0.84)],
        [nx, 0.05, nz], whiteB, [0, 0]);
      quad(verts,
        [x + leanX * 0.35 + c0 * (r0 * 0.84), y + 0.85 * s, z + leanZ * 0.35 + s0 * (r0 * 0.84)],
        [x + leanX * 0.35 + c1 * (r0 * 0.84), y + 0.85 * s, z + leanZ * 0.35 + s1 * (r0 * 0.84)],
        [x + leanX + c1 * r1, y + trunkH + 0.45 * s, z + leanZ + s1 * r1],
        [x + leanX + c0 * r1, y + trunkH + 0.45 * s, z + leanZ + s0 * r1],
        [nx, 0.05, nz], bark, [0, 0]);
    }
    // 3 根斜伸花枝
    const tx = x + leanX, tz = z + leanZ;
    const baseA = rnd() * Math.PI * 2;
    for (let b = 0; b < 3; b++) {
      const ba = baseA + b * 2.09 + (rnd() - 0.5) * 0.35;
      const bx = tx + Math.cos(ba) * 0.95 * s, bz = tz + Math.sin(ba) * 0.95 * s;
      addBox(verts, (tx + bx) * 0.5, y + trunkH + 0.15 * s, (tz + bz) * 0.5, 0.11 * s, 1.15 * s, 0.11 * s, ba, bark, [0, 0]);
    }
    // 粉红 / 洋红 / 樱粉白三层盛放紫荆花冠（style = 13）
    const pSeed = rnd();
    const palettes = [
      [[0.78, 0.24, 0.48], [0.94, 0.48, 0.68], [0.99, 0.80, 0.88]], // 经典洋紫荆粉红
      [[0.72, 0.18, 0.42], [0.90, 0.38, 0.62], [0.98, 0.72, 0.84]], // 浓郁玫粉紫荆
      [[0.82, 0.34, 0.54], [0.97, 0.62, 0.76], [1.00, 0.88, 0.93]]  // 浅粉宫粉羊蹄甲
    ];
    const pal = palettes[Math.floor(rnd() * palettes.length)];
    const [cDark, cMid, cTop] = pal;
    const pr = [13, pSeed];
    function addBlossomCluster(cx, cy, cz, rad, hLow, hHigh) {
      const N = 6;
      const top = [cx, cy + hHigh, cz], bot = [cx, cy - hLow, cz];
      for (let i = 0; i < N; i++) {
        const a0 = (i / N) * Math.PI * 2, a1 = ((i + 1) / N) * Math.PI * 2;
        const p0 = [cx + Math.cos(a0) * rad, cy, cz + Math.sin(a0) * rad];
        const p1 = [cx + Math.cos(a1) * rad, cy, cz + Math.sin(a1) * rad];
        const nx = Math.cos((a0 + a1) * 0.5), nz = Math.sin((a0 + a1) * 0.5);
        const cSide = (i % 2) ? cMid : cTop;
        tri(verts, p0, p1, top, [nx * 0.72, 0.68, nz * 0.72], cSide, cSide, cTop, [0, 0], [0, 0], [0, 0], pr);
        tri(verts, p1, p0, bot, [nx * 0.65, -0.75, nz * 0.65], cDark, cDark, cDark, [0, 0], [0, 0], [0, 0], pr);
      }
    }
    const cr = (2.15 + rnd() * 0.70) * s;
    const crownY = y + trunkH + cr * 0.48;
    addBlossomCluster(tx, crownY, tz, cr, cr * 0.40, cr * 0.78);
    for (let k = 0; k < 5; k++) {
      const ka = baseA + k * 1.25 + rnd() * 0.35;
      const dist = cr * (0.48 + rnd() * 0.28);
      const rSub = cr * (0.56 + rnd() * 0.22);
      const yOff = (k % 2 === 0 ? 0.24 : -0.05) * cr + rnd() * 0.22 * cr;
      addBlossomCluster(tx + Math.cos(ka) * dist, crownY + yOff, tz + Math.sin(ka) * dist, rSub, rSub * 0.38, rSub * 0.68);
    }
    // 树底微粉落英花毯（铺在草地/广场上，极富南宁校园春日氛围！）
    addTerrainDiscDecal(aoVerts, x, z, 0.16, cr * 1.18, [0.94, 0.54, 0.72, 0.28], [0.96, 0.68, 0.80, 0.0], 10);
    bauhiniaSpots.push([tx, crownY, tz, cr]);
    treeCounts.n++;
  }

  // 3D 草坪绿草簇（3 片交叉扇形草叶，GPU 按四季实时缩放密度与高度并微风轻摆）
  function addGrassTuft(x, z, s, rnd) {
    if (inNoFoliageZone(x, z, 0.8)) return;
    const y = H(x, z) - 0.04;
    const h = (0.36 + rnd() * 0.34) * s;
    const w = (0.34 + rnd() * 0.28) * s;
    const baseA = rnd() * Math.PI;
    const tuftRank = rnd();
    const shift = (rnd() - 0.5) * 0.07;
    const cRoot = [0.13 + shift * 0.4, 0.30 + shift, 0.11];
    const cTip  = [0.33 + shift * 0.7, 0.53 + shift, 0.18];
    const pr = [10, tuftRank];
    for (let k = 0; k < 3; k++) {
      const a = baseA + k * 1.0472 + (rnd() - 0.5) * 0.22;
      const dx = Math.cos(a) * w, dz = Math.sin(a) * w;
      const tipX = x + (rnd() - 0.5) * w * 0.45;
      const tipZ = z + (rnd() - 0.5) * w * 0.45;
      const bladeH = h * (0.85 + rnd() * 0.28);
      const tipY = y + bladeH;
      const pL = [x - dx, y, z - dz];
      const pR = [x + dx, y, z + dz];
      const pT = [tipX, tipY, tipZ];
      const nrm = [0, 1, 0];
      const wRoot = [bladeH, 0.0], wTip = [bladeH, 1.0];
      // 双面草片确保任意视角都能柔和受光
      tri(grassVerts, pL, pR, pT, nrm, cRoot, cRoot, cTip, wRoot, wRoot, wTip, pr);
      tri(grassVerts, pR, pL, pT, nrm, cRoot, cRoot, cTip, wRoot, wRoot, wTip, pr);
    }
  }

  // 校园草坪低矮观赏灌木（偶带南宁三角梅/红花点缀）
  function addLawnShrub(x, z, s, rnd) {
    if (inNoFoliageZone(x, z, 1.4)) return;
    const y = H(x, z);
    const rad = (0.85 + rnd() * 0.65) * s;
    const isFlower = rnd() < 0.13;
    const colA = isFlower ? [0.58, 0.16, 0.32] : [0.14, 0.36, 0.12];
    const colB = isFlower ? [0.84, 0.26, 0.48] : [0.26, 0.50, 0.17];
    addShrubCluster(x, y, z, rad, colA, colB);
    addTerrainDiscDecal(aoVerts, x, z, 0.14, rad * 1.15, [0.02, 0.05, 0.03, 0.24], [0.02, 0.05, 0.03, 0.0], 8);
  }

  // 在中轴礼仪大道两翼、图书馆绿坡、光明顶周边、吉美心形大道、田径场林荫道与宿舍主干道精选栽种盛放洋紫荆花树！
  let seedC = 8848;
  const rndC = () => { seedC = (seedC * 1664525 + 1013904223) >>> 0; return seedC / 4294967296; };
  const curatedBauhinia = [
    // 中轴迎宾礼仪大道两翼（一号校门 -> 迎宾楼梯 -> 图书馆）
    axPt(246, -24), axPt(246, 24), axPt(226, -24), axPt(226, 24),
    axPt(196, -23), axPt(196, 23), axPt(162, -25), axPt(162, 25),
    axPt(84, -24), axPt(84, 24), axPt(58, -26), axPt(58, 26),
    // 吉星图书馆前绿坡与后门咖啡甜品广场侧翼
    axPt(32, -28), axPt(32, 28), [114, -138], [218, -196], [166, -136],
    // 光明顶山巅两侧与登山红道花径
    [gmdX - 16, gmdZ - 13], [gmdX + 16, gmdZ - 11], [gmdX - 14, gmdZ + 12], [gmdX + 15, gmdZ + 11],
    [24, 268], [34, 282], [-8, 266],
    // 田径场西侧主路与吉贤/吉智外围草坡
    [-38, -82], [-44, -108], [-32, -52], [44, -264], [136, -314],
    // 吉美综合楼心形花径与西区主路
    [-392, -102], [-370, -118], [-408, -72], [-348, -68],
    // 一岭、二岭、三岭、四岭宿舍区通往教学楼沿线紫荆花径
    [-272, 92], [-238, 108], [-198, 84],
    [16, 42], [28, 72], [-18, 66], [42, 128],
    [252, -210], [282, -258], [312, -296],
    [452, -96], [496, -124], [526, -72], [568, -42]
  ];
  for (const [tx, tz] of curatedBauhinia) {
    if (!inAnyBuilding(tx, tz, 2.8)) addBauhiniaTreeGeom(tx, tz, 0.96 + rndC() * 0.28, rndC, true);
  }
  // 中轴大台阶两侧与中层石板广场(midPlazaY)挡墙前的斜坡遮挡树带（乔木 + 洋紫荆 + 茂密灌木，完美遮蔽裸露灰墙与光坡！）
  for (const side of [-1, 1]) {
    const screenSpots = [
      [70, 15.5, 1.05, false], [74, 21.5, 1.12, true],
      [82, 16.0, 1.08, true],  [86, 22.0, 1.15, false],
      [93, 15.8, 1.12, false], [97, 21.2, 1.08, true],
      [103, 14.8, 1.16, true], [105, 19.6, 1.18, false], [106, 24.0, 1.05, false],
      [110, 15.5, 1.22, false],[110, 20.8, 1.18, true],  [111, 24.5, 1.08, false]
    ];
    for (const [d, lat, sc, isBauh] of screenSpots) {
      const [tx, tz] = axPt(d, side * lat);
      if (inAnyBuilding(tx, tz, 1.8)) continue;
      if (isBauh) addBauhiniaTreeGeom(tx, tz, sc, rndC, true);
      else addTreeGeom(tx, tz, sc, rndC);
    }
    // 挡墙根部低矮灌木花丛补缝
    for (let lat = 13.5; lat <= 24.5; lat += 2.8) {
      const [sx, sz] = axPt(110.5, side * lat);
      if (!inAnyBuilding(sx, sz, 1.2)) addLawnShrub(sx, sz, 1.25 + rndC() * 0.35, rndC);
    }
  }
  // 中层石板广场两翼靠边小巧花坛景树（落在 midPlazaY 上方、树冠紧凑不挡正门）
  for (const [tx, tz] of [axPt(118.5, 22.5), axPt(118.5, -22.0)]) {
    addBox(verts, tx, midPlazaY - 0.05, tz, 2.2, 0.42, 2.2, AX_YAW, [0.76, 0.74, 0.69], [0, 0]);
    addBox(verts, tx, midPlazaY + 0.34, tz, 1.7, 0.08, 1.7, AX_YAW, [0.22, 0.46, 0.18], [0, 0]);
    addBox(verts, tx, midPlazaY + 0.38, tz, 0.22, 1.45, 0.22, 0, [0.38, 0.26, 0.18], [0, 0]);
    addShrubCluster(tx, midPlazaY + 1.75, tz, 1.15, [0.15, 0.40, 0.14], [0.26, 0.54, 0.19]);
  }

  /* ---------------- 动态 3D 模型（薄荷青电驴 + 3 辆摆渡车 + 3 只摇尾小橘猫 + 旋转打卡信标） ---------------- */
  function appendBikeMesh(arr, x, y, z, yaw, pitch, bodyCol, accentCol) {
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    function boxLocal(lx, ly, lz, sx, syH, sz, col, param) {
      const pz = lz + 0.55, py = ly - 0.28;
      const ry = py * cp + pz * sp + 0.28;
      const rz = -py * sp + pz * cp - 0.55;
      const wx = x + lx * cy + rz * sy;
      const wz = z + lx * sy - rz * cy;
      addBox(arr, wx, y + ry - syH * 0.5, wz, sx, syH, sz, yaw, col, param);
    }
    const dark = [0.13, 0.14, 0.16], metal = [0.76, 0.80, 0.84];
    boxLocal(0, 0.26, -0.56, 0.16, 0.50, 0.50, dark, [0, 0]);
    boxLocal(0, 0.26, 0.58, 0.16, 0.50, 0.50, dark, [0, 0]);
    boxLocal(0, 0.28, 0.02, 0.42, 0.10, 0.88, dark, [0, 0]);
    boxLocal(0, 0.24, 0.02, 0.46, 0.07, 0.94, bodyCol, [0, 0]);
    boxLocal(0, 0.55, -0.42, 0.38, 0.42, 0.52, bodyCol, [0, 0]);
    boxLocal(0, 0.54, -0.68, 0.18, 0.12, 0.26, bodyCol, [0, 0]);
    boxLocal(0, 0.80, -0.38, 0.34, 0.12, 0.48, dark, [0, 0]);
    boxLocal(0, 0.82, -0.65, 0.32, 0.07, 0.08, metal, [0, 0]);
    boxLocal(0, 0.66, 0.46, 0.32, 0.64, 0.16, bodyCol, [0, 0]);
    boxLocal(0, 0.66, 0.39, 0.14, 0.60, 0.08, dark, [0, 0]);
    boxLocal(0, 0.86, 0.68, 0.38, 0.24, 0.30, accentCol, [0, 0]);
    boxLocal(0, 1.00, 0.68, 0.34, 0.08, 0.26, [accentCol[0] * 1.12, accentCol[1] * 1.12, accentCol[2] * 1.12], [0, 0]);
    boxLocal(0, 1.04, 0.44, 0.18, 0.14, 0.20, bodyCol, [0, 0]);
    boxLocal(0, 1.08, 0.42, 0.68, 0.07, 0.08, dark, [0, 0]);
    // 车把中央白色二维码扫码牌（带微型黑块装饰）
    boxLocal(0, 1.135, 0.43, 0.14, 0.03, 0.12, [0.97, 0.98, 0.99], [5, 0.35]);
    boxLocal(0, 1.152, 0.43, 0.07, 0.012, 0.07, [0.10, 0.12, 0.16], [0, 0]);
    boxLocal(0, 0.86, 0.56, 0.18, 0.09, 0.06, [1.0, 0.98, 0.88], [5, 1.3]);
    boxLocal(0, 0.64, -0.71, 0.16, 0.08, 0.05, [1.0, 0.18, 0.16], [5, 1.1]);
  }

  // 校园 14 座珍珠白敞篷电动观光摆渡车（1:1 复刻实拍图：流线弧形前挡风 + 浅冰蓝裙边 + 白座箱黑皮座椅4排 + 不锈钢侧护栏 + 银灰轮毂！）
  function appendBusMesh(arr, bus, isBoarded) {
    const cy = Math.cos(bus.yaw), sy = Math.sin(bus.yaw);
    const cp = Math.cos(bus.pitch), sp = Math.sin(bus.pitch);
    function boxLocal(lx, ly, lz, sx, syH, sz, col, param) {
      const ry = ly * cp + lz * sp;
      const rz = -ly * sp + lz * cp;
      const wx = bus.x + lx * cy + rz * sy;
      const wz = bus.z + lx * sy - rz * cy;
      addBox(arr, wx, bus.y + ry - syH * 0.5, wz, sx, syH, sz, bus.yaw, col, param);
    }
    const pearl = [0.95, 0.96, 0.94];     // 珍珠白车身与长顶棚
    const iceBlue = [0.78, 0.89, 0.94];   // 下裙边淡冰蓝饰条（实拍同款！）
    const dark = [0.13, 0.14, 0.16];      // 橡胶轮胎与门框深黑竖柱
    const chrome = [0.78, 0.81, 0.84];    // 银灰合金轮毂与不锈钢安全护栏
    const seatBox = [0.90, 0.92, 0.93];   // 白色座椅底座箱
    const leather = [0.19, 0.21, 0.24];   // 深炭黑皮质坐垫与靠背
    const glass = [0.14, 0.20, 0.26];     // 深色流线弧形前挡风与后窗

    // 1. 四只宽胶轮胎 + 银灰合金轮毂 + 白色轮眉轮罩
    for (const [wx, wz] of [[-0.86, 1.72], [0.86, 1.72], [-0.86, -1.68], [0.86, -1.68]]) {
      boxLocal(wx, 0.35, wz, 0.26, 0.68, 0.68, dark, [0, 0]);
      boxLocal(wx + (wx > 0 ? 0.02 : -0.02), 0.35, wz, 0.26, 0.36, 0.36, chrome, [0, 0]);
      boxLocal(wx * 0.92, 0.72, wz, 0.36, 0.16, 0.88, pearl, [0, 0]);
    }
    // 2. 低踏板珍珠白底盘 + 下沿淡冰蓝涂装裙边
    boxLocal(0, 0.42, 0.02, 1.84, 0.18, 5.25, pearl, [0, 0]);
    boxLocal(0, 0.34, 0.02, 1.86, 0.09, 5.32, iceBlue, [0, 0]);

    // 3. 流线珍珠白车头 + 淡冰蓝前唇 + 黑色进气横条 + 双 LED 前大灯 + 两侧白色后视镜
    boxLocal(0, 0.68, 2.50, 1.84, 0.56, 0.66, pearl, [0, 0]);
    boxLocal(0, 0.46, 2.66, 1.86, 0.24, 0.40, iceBlue, [0, 0]);
    boxLocal(0, 0.72, 2.83, 1.24, 0.10, 0.05, dark, [0, 0]);
    boxLocal(-0.66, 0.74, 2.84, 0.28, 0.14, 0.07, [1.0, 0.97, 0.86], [5, 1.55]);
    boxLocal(0.66, 0.74, 2.84, 0.28, 0.14, 0.07, [1.0, 0.97, 0.86], [5, 1.55]);
    for (const side of [-1, 1]) {
      boxLocal(side * 1.02, 1.48, 2.28, 0.10, 0.24, 0.14, pearl, [0, 0]);
      boxLocal(side * 0.95, 1.48, 2.28, 0.14, 0.05, 0.05, dark, [0, 0]);
    }

    // 4. 倾斜弧形前挡风玻璃 + 左右弧形珍珠白 A 柱（3 段流线后掠接入车顶！）
    if (!isBoarded) {
      boxLocal(0, 1.18, 2.48, 1.62, 0.44, 0.10, glass, [0, 0]);
      boxLocal(0, 1.56, 2.30, 1.60, 0.44, 0.10, glass, [0, 0]);
      boxLocal(0, 1.90, 2.08, 1.58, 0.34, 0.10, glass, [0, 0]);
    }
    for (const side of [-1, 1]) {
      boxLocal(side * 0.86, 1.22, 2.44, 0.12, 0.54, 0.18, pearl, [0, 0]);
      boxLocal(side * 0.86, 1.64, 2.24, 0.12, 0.48, 0.18, pearl, [0, 0]);
      boxLocal(side * 0.86, 1.98, 2.00, 0.12, 0.28, 0.26, pearl, [0, 0]);
      // 前后宽敞登车口标志性黑框白边双立柱（对照实拍图！）
      boxLocal(side * 0.87, 1.32, 1.48, 0.08, 1.68, 0.12, pearl, [0, 0]);
      boxLocal(side * 0.87, 1.32, 1.34, 0.07, 1.64, 0.12, dark, [0, 0]);
      boxLocal(side * 0.87, 1.32, -1.42, 0.08, 1.68, 0.12, pearl, [0, 0]);
      boxLocal(side * 0.87, 1.32, -1.56, 0.07, 1.64, 0.12, dark, [0, 0]);
      // 敞篷乘客区双道不锈钢水平安全护栏 + 中段细立柱
      boxLocal(side * 0.88, 1.10, -0.04, 0.05, 0.05, 2.74, chrome, [0, 0]);
      boxLocal(side * 0.88, 0.82, -0.04, 0.05, 0.05, 2.74, chrome, [0, 0]);
      for (const pz of [0.48, -0.52]) {
        boxLocal(side * 0.88, 0.80, pz, 0.05, 0.66, 0.05, chrome, [0, 0]);
      }
      // 后排侧护栏（后轮上方）
      boxLocal(side * 0.88, 1.10, -2.08, 0.05, 0.05, 0.92, chrome, [0, 0]);
      boxLocal(side * 0.88, 0.84, -2.08, 0.05, 0.05, 0.92, chrome, [0, 0]);
    }

    // 5. 驾驶台方向盘 + 4 排实拍同款「白色方形座箱 + 深炭黑皮质坐垫与靠背 + 不锈钢扶手」
    boxLocal(-0.42, 1.02, 2.08, 0.34, 0.08, 0.34, dark, [0, 0]); // 方向盘
    for (const sz of [1.72, 0.78, -0.14, -1.06]) {
      boxLocal(0, 0.68, sz, 1.54, 0.38, 0.56, seatBox, [0, 0]);       // 白色座椅箱体
      boxLocal(0, 0.92, sz, 1.58, 0.12, 0.56, leather, [0, 0]);       // 黑色厚坐垫
      boxLocal(0, 1.18, sz - 0.24, 1.58, 0.44, 0.11, leather, [0, 0]); // 黑色靠背
      for (const side of [-1, 1]) {
        boxLocal(side * 0.76, 1.08, sz - 0.02, 0.05, 0.05, 0.48, chrome, [0, 0]); // 侧扶手
      }
    }
    // 车尾末排倒向观景座椅 + 珍珠白后围板 + 后窗 + 红色 LED 尾灯
    boxLocal(0, 0.88, -2.26, 1.58, 0.46, 0.44, leather, [0, 0]);
    boxLocal(0, 0.82, -2.56, 1.84, 0.74, 0.14, pearl, [0, 0]);
    boxLocal(0, 1.56, -2.56, 1.52, 0.66, 0.09, glass, [0, 0]);
    for (const side of [-1, 1]) {
      boxLocal(side * 0.86, 1.56, -2.54, 0.16, 0.92, 0.16, pearl, [0, 0]);
    }
    boxLocal(-0.68, 0.78, -2.64, 0.28, 0.14, 0.07, [1.0, 0.16, 0.14], [5, 1.25]);
    boxLocal(0.68, 0.78, -2.64, 0.28, 0.14, 0.07, [1.0, 0.16, 0.14], [5, 1.25]);

    // 6. 贯通全车的珍珠白流线平顶棚（前缘圆润衔接弧形挡风玻璃！）
    boxLocal(0, 2.12, -0.28, 1.90, 0.16, 4.72, pearl, [0, 0]);
    boxLocal(0, 2.08, 2.08, 1.86, 0.14, 0.44, pearl, [0, 0]);
  }

  function appendCatMesh(arr, cat, time) {
    const gy = walkHeightAt(cat.x, cat.z) + 0.04;
    const cy = Math.cos(cat.yaw), sy = Math.sin(cat.yaw);
    const bob = Math.abs(Math.sin(time * 5.2 + cat.phase)) * 0.03;
    const wag = Math.sin(time * 6.5 + cat.phase) * 0.12;
    function bL(lx, ly, lz, sx, syH, sz, col) {
      const wx = cat.x + lx * cy + lz * sy;
      const wz = cat.z + lx * sy - lz * cy;
      addBox(arr, wx, gy + ly + bob - syH * 0.5, wz, sx, syH, sz, cat.yaw, col, [0, 0]);
    }
    const white = [0.97, 0.95, 0.91], ginger = [0.92, 0.58, 0.24], dark = [0.18, 0.14, 0.12];
    // 四条小腿
    for (const [lx, lz] of [[-0.10, 0.16], [0.10, 0.16], [-0.10, -0.16], [0.10, -0.16]]) bL(lx, 0.11, lz, 0.07, 0.22, 0.07, white);
    // 圆润身体 + 橘斑
    bL(0, 0.28, 0, 0.28, 0.24, 0.50, white);
    bL(0.02, 0.34, -0.05, 0.26, 0.15, 0.30, ginger);
    // 可爱大头 + 尖耳朵 + 眼睛
    bL(0, 0.42, 0.28, 0.26, 0.24, 0.25, white);
    bL(0, 0.48, 0.28, 0.24, 0.12, 0.20, ginger);
    bL(-0.09, 0.57, 0.28, 0.07, 0.10, 0.06, ginger);
    bL(0.09, 0.57, 0.28, 0.07, 0.10, 0.06, ginger);
    bL(-0.06, 0.43, 0.41, 0.04, 0.04, 0.02, dark);
    bL(0.06, 0.43, 0.41, 0.04, 0.04, 0.02, dark);
    // 翘起摇摆的小尾巴
    bL(wag, 0.46, -0.30, 0.06, 0.32, 0.06, ginger);
  }

  // 相思湖小吃街热闹夜市食客与摊主（12 位轻量 3D 动态角色在小吃街边逛边吃！）
  const snackNpcs = [];
  (function initSnackNpcs() {
    const fux = 0.8575, fuz = -0.5145, frx = 0.5145, frz = 0.8575;
    const fPt = (s, lat) => [fux * s + frx * lat, -460 + fuz * s + frz * lat];
    const shirts = [
      [0.95, 0.96, 0.98], [0.16, 0.18, 0.22], [0.42, 0.64, 0.88],
      [0.88, 0.42, 0.48], [0.88, 0.78, 0.62], [0.24, 0.56, 0.44]
    ];
    for (let i = 0; i < 12; i++) {
      const s = 54 + i * 13.5;
      const lat = (i % 2 === 0) ? 14.2 : 16.0;
      const [nx, nz] = fPt(s, lat);
      snackNpcs.push({
        baseX: nx, baseZ: nz, dirX: fux, dirZ: fuz,
        phase: i * 1.37, walkAmp: (i % 3 === 0) ? 0.0 : 4.2,
        shirt: shirts[i % shirts.length],
        pants: (i % 2 === 0) ? [0.18, 0.21, 0.28] : [0.26, 0.24, 0.22]
      });
    }
  })();

  function appendNpcMesh(arr, npc, time) {
    const move = npc.walkAmp > 0 ? Math.sin(time * 0.45 + npc.phase) * npc.walkAmp : 0;
    const x = npc.baseX + npc.dirX * move;
    const z = npc.baseZ + npc.dirZ * move;
    const gy = walkHeightAt(x, z);
    const dir = (npc.walkAmp > 0 && Math.cos(time * 0.45 + npc.phase) < 0) ? -1 : 1;
    const yaw = Math.atan2(npc.dirX * dir, -npc.dirZ * dir);
    const bob = npc.walkAmp > 0 ? Math.abs(Math.sin(time * 4.5 + npc.phase)) * 0.035 : 0;
    addBox(arr, x, gy, z, 0.30, 0.72, 0.18, yaw, npc.pants, [0, 0]);
    addBox(arr, x, gy + 0.72 + bob, z, 0.38, 0.56, 0.22, yaw, npc.shirt, [0, 0]);
    addBox(arr, x, gy + 1.30 + bob, z, 0.24, 0.26, 0.24, yaw, [0.95, 0.80, 0.70], [0, 0]);
    addBox(arr, x, gy + 1.48 + bob, z, 0.26, 0.10, 0.26, yaw, [0.12, 0.11, 0.13], [0, 0]);
  }

  /* ---------------- 阿萨姆场景：雨天黄泥山 4 大“阿萨姆奶茶”泥浆大坡激流 ---------------- */
  const assamStreamVerts = [];
  const assamSplashPts = [];
  (function buildAssamStreams() {
    const routes = [
      // 1a/1b) 中轴图书馆左右双道大台阶（沿左右台阶奔涌而下的双瀑布“阿萨姆奶茶”大长坡！）
      {
        width: 7.4, speed: 1.55,
        pts: [axPt(22, -8.8), axPt(38, -8.8), axPt(56, -8.8), axPt(72, -8.8), axPt(88, -8.8), axPt(104, -8.8), axPt(122, -6.5), axPt(142, -3.5)]
      },
      {
        width: 7.4, speed: 1.55,
        pts: [axPt(22, 8.8), axPt(38, 8.8), axPt(56, 8.8), axPt(72, 8.8), axPt(88, 8.8), axPt(104, 8.8), axPt(122, 6.5), axPt(142, 3.5)]
      },
      // 2) 二岭宿舍大坡 -> 吉思/吉芯主干道
      {
        width: 4.8, speed: 1.15,
        pts: [[-2, 68], [2, 46], [-22, 34], [-52, 32], [-98, 2], [-128, -14]]
      },
      // 3) 四岭 -> 山谷盘山大长坡 -> 三岭大路
      {
        width: 4.6, speed: 1.25,
        pts: [[540, -94], [505, -75], [472, -52], [435, -34], [385, -34], [332, -46], [292, -68], [274, -112], [262, -156]]
      },
      // 4) 光明顶黄泥山坡陡坡冲刷激流
      {
        width: 6.2, speed: 1.55,
        pts: [[gmdX, gmdZ - 14], [gmdX - 8, gmdZ - 42], [gmdX - 16, gmdZ - 72], [gmdX - 24, gmdZ - 102], [gmdX - 32, gmdZ - 130]]
      },
      // 5) 中轴正前主大道与校门大道大面积淹没洪流（16米宽漫过整条主干道！）
      {
        width: 16.0, speed: 1.05,
        pts: [axPt(126, 0), axPt(148, 0), axPt(170, 0), axPt(194, 0), axPt(218, 0)]
      },
      // 6) 一岭宿舍主道 -> 蓝绿球场路口 -> 吉芯主干道泥浆淹路带
      {
        width: 6.4, speed: 1.20,
        pts: [[-250, 126], [-212, 74], [-172, 28], [-128, -14], [-86, -42]]
      },
      // 7a) 专属地标【相院阿萨姆大瀑布】主瀑（42米垂直落差绝壁飞瀑！从山顶 x=206(+45.1m) 狂泻至山脚马路 x=78(+3.4m)！）
      {
        width: 19.0, speed: 2.65,
        pts: [[206, 10], [188, 10], [170, 10], [152, 10], [134, 11], [116, 12], [98, 12], [80, 12], [66, 12]]
      },
      // 7b/7c) 阿萨姆大瀑布左右两侧分流副瀑（共同汇入山脚大潭！）
      {
        width: 8.5, speed: 2.35,
        pts: [[202, -6], [176, -6], [150, -5], [126, -2], [104, 4], [84, 8]]
      },
      {
        width: 8.5, speed: 2.35,
        pts: [[202, 26], [176, 26], [150, 24], [126, 20], [104, 16], [84, 15]]
      }
    ];
    const colMud = [0.76, 0.48, 0.19];
    for (const rt of routes) {
      let distAcc = 0;
      const hw = rt.width * 0.5;
      for (let i = 0; i < rt.pts.length - 1; i++) {
        const a = rt.pts[i], b = rt.pts[i + 1];
        const dx = b[0] - a[0], dz = b[1] - a[1];
        const segLen = Math.hypot(dx, dz);
        if (segLen < 0.5) continue;
        const steps = Math.max(2, Math.ceil(segLen / 4.0));
        const rx = -dz / segLen, rz = dx / segLen;
        for (let s = 0; s < steps; s++) {
          const t0 = s / steps, t1 = (s + 1) / steps;
          const x0 = a[0] + dx * t0, z0 = a[1] + dz * t0;
          const x1 = a[0] + dx * t1, z1 = a[1] + dz * t1;
          const d0 = distAcc + segLen * t0;
          const d1 = distAcc + segLen * t1;
          const y0L = walkHeightAt(x0 - rx * hw, z0 - rz * hw) + 0.085;
          const y0R = walkHeightAt(x0 + rx * hw, z0 + rz * hw) + 0.085;
          const y1L = walkHeightAt(x1 - rx * hw, z1 - rz * hw) + 0.085;
          const y1R = walkHeightAt(x1 + rx * hw, z1 + rz * hw) + 0.085;
          const p0L = [x0 - rx * hw, y0L, z0 - rz * hw];
          const p0R = [x0 + rx * hw, y0R, z0 + rz * hw];
          const p1L = [x1 - rx * hw, y1L, z1 - rz * hw];
          const p1R = [x1 + rx * hw, y1R, z1 + rz * hw];
          tri(assamStreamVerts, p0L, p0R, p1R, [0, 1, 0], colMud, colMud, colMud, [0, d0], [1, d0], [1, d1], [15, rt.speed]);
          tri(assamStreamVerts, p0L, p1R, p1L, [0, 1, 0], colMud, colMud, colMud, [0, d0], [1, d1], [0, d1], [15, rt.speed]);
          if (s % 2 === 0 && assamSplashPts.length < 72) {
            assamSplashPts.push([ (x0 + x1) * 0.5, (y0L + y0R + y1L + y1R) * 0.25 + 0.08, (z0 + z1) * 0.5, hw * 0.8 ]);
          }
        }
        distAcc += segLen;
      }
    }
    // 专门为【阿萨姆大瀑布】山脚 (86, 12) 建造超大杯“阿萨姆奶茶”飞沫大水潭（半径 22m 圆形旋转潭面 + 瀑布底激荡水雾点！）
    const poolX = 86, poolZ = 12, poolR = 22.0, poolN = 20;
    const poolY = walkHeightAt(poolX, poolZ) + 0.14;
    for (let i = 0; i < poolN; i++) {
      const a0 = (i / poolN) * Math.PI * 2, a1 = ((i + 1) / poolN) * Math.PI * 2;
      const p0 = [poolX + Math.cos(a0) * poolR, walkHeightAt(poolX + Math.cos(a0) * poolR, poolZ + Math.sin(a0) * poolR) + 0.10, poolZ + Math.sin(a0) * poolR];
      const p1 = [poolX + Math.cos(a1) * poolR, walkHeightAt(poolX + Math.cos(a1) * poolR, poolZ + Math.sin(a1) * poolR) + 0.10, poolZ + Math.sin(a1) * poolR];
      tri(assamStreamVerts, [poolX, poolY, poolZ], p0, p1, [0, 1, 0], colMud, colMud, colMud, [0.5, 0], [0.05, poolR], [0.95, poolR], [15, 1.35]);
    }
    // 瀑布崖脚高喷泥浪泡沫点（集中爆发感！）
    for (let k = 0; k < 14; k++) {
      const fz = -6 + (k / 13) * 34;
      const fx = 98 + Math.sin(k * 1.7) * 6;
      assamSplashPts.push([fx, walkHeightAt(fx, fz) + 0.35, fz, 4.5]);
    }
  })();
  // 阿萨姆大瀑布绝佳仰望观景位（站在山脚马路正前方 (54, 14) 直望 42 米垂直落差大瀑布！）
  const assamSpot = {
    x: 54,
    z: 14,
    yaw: Math.atan2(160 - 54, -(10 - 14))
  };

  /* ---------------- 操场 4 颗可带球/抽射进网的 3D 足球 ---------------- */
  const soccerBalls = [];
  (function initSoccerBalls() {
    const st = stadiumInfo;
    const spots = [
      { lx: 0,    lz: 0,     name: '中圈开球' },
      { lx: 0,    lz: -34.5, name: '北球门点球点' },
      { lx: 0,    lz: 34.5,  name: '南球门点球点' },
      { lx: 10.5, lz: -12.0, name: '中场训练球' }
    ];
    for (let i = 0; i < spots.length; i++) {
      const sp = spots[i];
      const wx = st.scx + sp.lx * st.dirX[0] + sp.lz * st.dirZ[0];
      const wz = st.scz + sp.lx * st.dirX[1] + sp.lz * st.dirZ[1];
      soccerBalls.push({
        id: i,
        name: sp.name,
        homeX: wx, homeZ: wz,
        x: wx, y: st.turfY + 0.28, z: wz,
        vx: 0, vy: 0, vz: 0,
        r: 0.28,
        roll: i * 1.1,
        moveYaw: st.yaw,
        scored: false,
        resetTimer: 0,
        kickCd: 0
      });
    }
  })();

  function updateSoccerBalls(dt, px, py, pz, pSpd, pFwdX, pFwdZ, onGoal) {
    const st = stadiumInfo;
    const groundY = st.turfY;
    for (let i = 0; i < soccerBalls.length; i++) {
      const b = soccerBalls[i];
      if (b.kickCd > 0) b.kickCd = Math.max(0, b.kickCd - dt);
      if (b.resetTimer > 0) {
        b.resetTimer -= dt;
        if (b.resetTimer <= 0) {
          b.x = b.homeX; b.z = b.homeZ; b.y = groundY + b.r + 0.6;
          b.vx = 0; b.vy = 1.6; b.vz = 0;
          b.scored = false;
        }
      }
      // 重力与草地弹跳
      b.vy -= 18.5 * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.z += b.vz * dt;
      if (b.y <= groundY + b.r) {
        b.y = groundY + b.r;
        if (b.vy < -1.1) b.vy = -b.vy * 0.56;
        else b.vy = 0;
        const fric = Math.exp(-1.55 * dt);
        b.vx *= fric;
        b.vz *= fric;
        if (Math.hypot(b.vx, b.vz) < 0.08) { b.vx = 0; b.vz = 0; }
      } else {
        const air = Math.exp(-0.22 * dt);
        b.vx *= air;
        b.vz *= air;
      }
      const hSpd = Math.hypot(b.vx, b.vz);
      if (hSpd > 0.08) {
        b.roll += (hSpd * dt) / b.r;
        b.moveYaw = Math.atan2(b.vx, b.vz);
      }

      // 玩家接触带球 / 轻轻推射
      if (px !== undefined && !b.scored && b.kickCd <= 0 && Math.abs(py - groundY) < 2.6) {
        const dxp = b.x - px, dzp = b.z - pz;
        const dp = Math.hypot(dxp, dzp);
        const minD = b.r + 0.62;
        if (dp < minD && dp > 0.001) {
          const nx = dxp / dp, nz = dzp / dp;
          b.x = px + nx * (minD + 0.04);
          b.z = pz + nz * (minD + 0.04);
          const kickSpd = Math.max(4.6, (pSpd || 4.0) * 1.48);
          const dirMixX = nx * 0.65 + (pFwdX || 0) * 0.35;
          const dirMixZ = nz * 0.65 + (pFwdZ || 0) * 0.35;
          const dl = Math.hypot(dirMixX, dirMixZ) || 1;
          b.vx = (dirMixX / dl) * kickSpd;
          b.vz = (dirMixZ / dl) * kickSpd;
          if (b.y <= groundY + b.r + 0.05) b.vy = Math.max(b.vy, 1.05);
          b.kickCd = 0.14;
        }
      }

      // 转换到操场局部坐标，判定球门柱、横梁、球门网兜球与进球得分！
      const rdx = b.x - st.scx, rdz = b.z - st.scz;
      let lx = rdx * st.dirX[0] + rdz * st.dirX[1];
      let lz = rdx * st.dirZ[0] + rdz * st.dirZ[1];
      let vlx = b.vx * st.dirX[0] + b.vz * st.dirX[1];
      let vlz = b.vx * st.dirZ[0] + b.vz * st.dirZ[1];
      let dirtyLocal = false;

      for (const endS of [-1, 1]) {
        const goalZ = endS * 47.5;
        // 门柱反弹
        if (b.y < groundY + 2.55) {
          for (const pxPost of [-3.66, 3.66]) {
            const pdx = lx - pxPost, pdz = lz - goalZ;
            const pd = Math.hypot(pdx, pdz);
            if (pd < b.r + 0.12 && pd > 0.001) {
              const pnx = pdx / pd, pnz = pdz / pd;
              lx = pxPost + pnx * (b.r + 0.13);
              lz = goalZ + pnz * (b.r + 0.13);
              const dot = vlx * pnx + vlz * pnz;
              if (dot < 0) {
                vlx -= 1.75 * dot * pnx;
                vlz -= 1.75 * dot * pnz;
              }
              dirtyLocal = true;
            }
          }
        }
        // 横梁反弹
        if (Math.abs(lx) <= 3.76 && Math.abs(lz - goalZ) < b.r + 0.12 && Math.abs(b.y - (groundY + 2.44)) < b.r + 0.12) {
          vlz = -vlz * 0.72;
          b.vy = Math.abs(b.vy) * 0.65 + 1.2;
          dirtyLocal = true;
        }
        // 进网检测与 3D 球门网兜球物理！
        const depthIn = lz * endS;
        if (Math.abs(lx) < 3.55 && depthIn > 47.62 && depthIn < 50.15 && b.y < groundY + 2.42) {
          // 球网柔和减速并兜住球
          const netDamp = Math.exp(-5.8 * dt);
          vlx *= netDamp;
          vlz *= netDamp;
          if (depthIn > 49.48) {
            lz = endS * 49.48;
            if (vlz * endS > 0) vlz = -vlz * 0.25;
            dirtyLocal = true;
          }
          if (Math.abs(lx) > 3.36) {
            lx = Math.sign(lx) * 3.36;
            vlx = -vlx * 0.28;
            dirtyLocal = true;
          }
          if (!b.scored) {
            b.scored = true;
            b.resetTimer = 3.8;
            if (onGoal) onGoal(endS < 0 ? '北球门' : '南球门', b);
          }
        }
      }

      // 跑道外围柔性反弹（防止球滚出操场）
      if (!b.scored) {
        if (Math.abs(lx) > 38.0) { lx = Math.sign(lx) * 38.0; vlx = -vlx * 0.65; dirtyLocal = true; }
        if (Math.abs(lz) > 55.5) { lz = Math.sign(lz) * 55.5; vlz = -vlz * 0.65; dirtyLocal = true; }
      }
      if (dirtyLocal) {
        b.x = st.scx + lx * st.dirX[0] + lz * st.dirZ[0];
        b.z = st.scz + lx * st.dirX[1] + lz * st.dirZ[1];
        b.vx = vlx * st.dirX[0] + vlz * st.dirZ[0];
        b.vz = vlx * st.dirX[1] + vlz * st.dirZ[1];
      }
    }
  }

  function kickNearestBall(px, py, pz, dirX, dirZ, power) {
    let best = null, bd = 2.85;
    for (let i = 0; i < soccerBalls.length; i++) {
      const b = soccerBalls[i];
      if (Math.abs(py - b.y) > 2.6) continue;
      const d = Math.hypot(b.x - px, b.z - pz);
      if (d < bd) { bd = d; best = b; }
    }
    if (!best) return null;
    const dl = Math.hypot(dirX, dirZ) || 1;
    const spd = power || 21.5;
    best.vx = (dirX / dl) * spd;
    best.vz = (dirZ / dl) * spd;
    best.vy = 5.4 + Math.min(2.2, (spd - 16) * 0.22);
    best.kickCd = 0.22;
    best.scored = false;
    best.resetTimer = 0;
    return best;
  }

  function findNearestSoccerBall(px, py, pz, maxDist) {
    let best = null, bd = maxDist || 2.85;
    for (let i = 0; i < soccerBalls.length; i++) {
      const b = soccerBalls[i];
      if (Math.abs(py - b.y) > 2.6) continue;
      const d = Math.hypot(b.x - px, b.z - pz);
      if (d < bd) { bd = d; best = b; }
    }
    return best;
  }

  function appendSoccerBallMesh(out, b) {
    const r = b.r;
    const wCol = [0.97, 0.97, 0.98];
    const bCol = [0.11, 0.12, 0.14];
    const y0 = b.y - r;
    // 3 层交错旋转白盒形成圆润 3D 球体 + 滚动旋转的经典黑斑块
    addBox(out, b.x, y0 + r * 0.14, b.z, r * 1.72, r * 1.72, r * 1.72, b.moveYaw + b.roll * 0.5, wCol, [0, 0]);
    addBox(out, b.x, y0 + r * 0.24, b.z, r * 1.90, r * 1.50, r * 1.50, b.moveYaw + 0.78 + b.roll * 0.7, wCol, [0, 0]);
    addBox(out, b.x, y0 + r * 0.06, b.z, r * 1.46, r * 1.88, r * 1.46, b.moveYaw - 0.52 - b.roll * 0.4, wCol, [0, 0]);
    // 4 块随滚动旋转的黑色五边形斑块（视觉滚球感超强！）
    const ang = b.moveYaw + b.roll;
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const pr = r * 0.86;
    const ps = r * 0.54;
    addBox(out, b.x + ca * pr, b.y - ps * 0.5, b.z + sa * pr, ps, ps, ps, ang, bCol, [0, 0]);
    addBox(out, b.x - ca * pr, b.y - ps * 0.5, b.z - sa * pr, ps, ps, ps, ang, bCol, [0, 0]);
    addBox(out, b.x - sa * pr, b.y - ps * 0.25, b.z + ca * pr, ps, ps, ps, ang, bCol, [0, 0]);
    addBox(out, b.x, b.y + r * 0.56, b.z, ps * 1.05, ps * 0.65, ps * 1.05, ang + 0.4, bCol, [0, 0]);
  }

  const _dynArr = [];
  const _ringArr = [];

  function buildDynamicVerts(time, activeBikeId, activeBusId, extraBuilder, rainLevel, assamActive) {
    _dynArr.length = 0;
    const dyn = _dynArr;
    // 阿萨姆场景（已默认隐藏，仅在 assamActive 开启时生成飞溅奶盖泡沫粒子）
    if (assamActive && rainLevel && rainLevel > 0.08) {
      const foamCol = [0.94, 0.84, 0.66];
      const mudDrop = [0.76, 0.48, 0.19];
      for (let i = 0; i < assamSplashPts.length; i++) {
        const sp = assamSplashPts[i];
        const cyc = (time * (2.6 + (i % 4) * 0.4) + i * 0.31) % 1.0;
        const arcY = Math.sin(cyc * Math.PI) * 0.55;
        const lat = Math.sin(i * 2.7 + time * 1.4) * sp[3];
        const sz = 0.11 + (1.0 - cyc) * 0.09;
        addBox(dyn, sp[0] + lat * 0.4, sp[1] + arcY, sp[2] - lat * 0.4, sz, sz, sz, time * 2 + i, (i % 2 === 0) ? foamCol : mudDrop, [0, 0]);
      }
    }
    for (const bk of bikes) {
      if (bk.id === activeBikeId) continue;
      if (bk._cachedY === undefined || bk._cx !== bk.x || bk._cz !== bk.z) {
        bk._cx = bk.x; bk._cz = bk.z;
        bk._cachedY = walkHeightAt(bk.x, bk.z) + 0.04;
      }
      appendBikeMesh(dyn, bk.x, bk._cachedY, bk.z, bk.yaw, bk.pitch, bk.body, bk.accent);
    }
    for (const bus of buses) appendBusMesh(dyn, bus, bus.id === activeBusId);
    for (const cat of cats) appendCatMesh(dyn, cat, time);
    for (const npc of snackNpcs) appendNpcMesh(dyn, npc, time);
    for (let si = 0; si < soccerBalls.length; si++) appendSoccerBallMesh(dyn, soccerBalls[si]);
    for (const lm of landmarks) {
      const gy = walkHeightAt(lm.x, lm.z) + 0.04;
      const bob = Math.sin(time * 2.6 + lm.x * 0.05) * 0.45;
      const cy = gy + 3.6 + bob;
      const rot = time * 1.6 + lm.z * 0.03;
      const r = lm.checked ? 0.65 : 0.95, hh = lm.checked ? 1.1 : 1.65;
      const isGmd = lm.id === 'guangmingding';
      const col = lm.checked ? [0.22, 0.94, 0.56] : (isGmd ? [1.0, 0.80, 0.22] : [0.18, 0.86, 1.0]);
      const colTop = lm.checked ? [0.75, 1.0, 0.85] : (isGmd ? [1.0, 0.96, 0.72] : [0.78, 0.97, 1.0]);
      const top = [lm.x, cy + hh, lm.z], bot = [lm.x, cy - hh, lm.z];
      for (let i = 0; i < 4; i++) {
        const a0 = rot + (i / 4) * Math.PI * 2, a1 = rot + ((i + 1) / 4) * Math.PI * 2;
        const p0 = [lm.x + Math.cos(a0) * r, cy, lm.z + Math.sin(a0) * r];
        const p1 = [lm.x + Math.cos(a1) * r, cy, lm.z + Math.sin(a1) * r];
        const nx = Math.cos((a0 + a1) * 0.5), nz = Math.sin((a0 + a1) * 0.5);
        tri(dyn, p0, p1, top, [nx, 0.5, nz], col, col, colTop, [0, 0], [0, 0], [0, 0], [5, 1.15]);
        tri(dyn, p1, p0, bot, [nx, -0.5, nz], col, col, col, [0, 0], [0, 0], [0, 0], [5, 0.85]);
      }
      addBox(dyn, lm.x, gy, lm.z, 0.14, 1.9, 0.14, rot, col, [5, 0.65]);
    }
    // 盛放洋紫荆微风飘落 3D 花瓣粒子（围绕玩家附近的紫荆花树轻盈飘落）
    if (bauhiniaSpots.length > 0) {
      const petalColA = [0.98, 0.62, 0.78], petalColB = [1.0, 0.82, 0.90];
      const maxTrees = Math.min(bauhiniaSpots.length, 28);
      for (let ti = 0; ti < maxTrees; ti++) {
        const sp = bauhiniaSpots[ti];
        for (let pi = 0; pi < 2; pi++) {
          const id = ti * 7 + pi * 3;
          const cycle = (time * (0.22 + (id % 5) * 0.03) + id * 0.37) % 1.0;
          const ang = id * 1.7 + time * 0.6;
          const rad = sp[3] * (0.4 + 0.75 * cycle);
          const px = sp[0] + Math.cos(ang) * rad + Math.sin(time * 1.4 + id) * 0.45;
          const pz = sp[2] + Math.sin(ang) * rad + Math.cos(time * 1.2 + id) * 0.45;
          const py = sp[1] + 0.6 - cycle * 4.2;
          const sz = 0.095;
          const pc = (pi === 0) ? petalColA : petalColB;
          const spin = time * 2.2 + id;
          const ca = Math.cos(spin) * sz, sa = Math.sin(spin) * sz;
          tri(dyn,
            [px - ca, py, pz - sa],
            [px + ca, py + sz * 0.5, pz + sa],
            [px - sa * 0.7, py + sz * 0.8, pz + ca * 0.7],
            [0, 1, 0], pc, petalColB, pc, [0, 1], [0, 1], [0, 1], [13, (id % 10) * 0.1]);
        }
      }
    }
    if (extraBuilder) extraBuilder(dyn);
    return dyn;
  }

  function buildBeaconRings(time, extraDecals) {
    _ringArr.length = 0;
    const arr = _ringArr;
    for (const lm of landmarks) {
      const pulse = 0.5 + 0.5 * Math.sin(time * 3.0 + lm.x * 0.1);
      const r = (lm.checked ? 2.8 : 4.2) + pulse * 1.1;
      const isGmd = lm.id === 'guangmingding';
      const c = lm.checked ? [0.18, 0.92, 0.54, 0.34] : (isGmd ? [1.0, 0.80, 0.22, 0.52] : [0.14, 0.84, 1.0, 0.46]);
      const e = lm.checked ? [0.18, 0.92, 0.54, 0.0] : (isGmd ? [1.0, 0.80, 0.22, 0.0] : [0.14, 0.84, 1.0, 0.0]);
      const N = 16;
      const cy = walkHeightAt(lm.x, lm.z) + 0.08;
      for (let i = 0; i < N; i++) {
        const a0 = (i / N) * Math.PI * 2, a1 = ((i + 1) / N) * Math.PI * 2;
        const x0 = lm.x + Math.cos(a0) * r, z0 = lm.z + Math.sin(a0) * r;
        const x1 = lm.x + Math.cos(a1) * r, z1 = lm.z + Math.sin(a1) * r;
        arr.push(lm.x, cy, lm.z, c[0], c[1], c[2], c[3]);
        arr.push(x0, walkHeightAt(x0, z0) + 0.08, z0, e[0], e[1], e[2], e[3]);
        arr.push(x1, walkHeightAt(x1, z1) + 0.08, z1, e[0], e[1], e[2], e[3]);
      }
    }
    if (extraDecals) extraDecals(arr);
    return arr;
  }

  return {
    STRIDE, verts, grassVerts, aoVerts, lightVerts, colliders, solidColliders, campusBoundary, allRoads, landmarks, bikes, buses, shuttleStops, shuttlePathPts, cats, lampPositions, treeCounts, bauhiniaSpots, outdoorSeats, dormDoorPortals,
    findNearestOutdoorSeat(x, y, z, maxR) {
      let best = null, bestD2 = (maxR || 2.4) * (maxR || 2.4);
      for (let i = 0; i < outdoorSeats.length; i++) {
        const s = outdoorSeats[i];
        const dy = Math.abs(s.y - y);
        if (dy > 1.8) continue;
        const dx = s.x - x, dz = s.z - z;
        const d2 = dx * dx + dz * dz + dy * dy * 0.6;
        if (d2 < bestD2) { bestD2 = d2; best = s; }
      }
      return best;
    },
    spawn: { x: spawnX, z: spawnZ, yaw: spawnYaw, pitch: 0.05 },
    gmd: { x: gmdX, z: gmdZ, frontX: gmdFrontX, frontZ: gmdFrontZ, y: walkHeightAt(gmdFrontX, gmdFrontZ) },
    assamSpot, assamStreamVerts, stadiumInfo, soccerBalls,
    inPoly, distToPoly, inAnyBuilding, findClearSpot, addTreeGeom, addBauhiniaTreeGeom, addGrassTuft, addLawnShrub, walkHeightAt, roadHeightAt,
    addBox, tri, quad, addDecalQuad, appendBikeMesh,
    updateBuses, updateCats, updateSoccerBalls, kickNearestBall, findNearestSoccerBall, buildDynamicVerts, buildBeaconRings
  };
};
