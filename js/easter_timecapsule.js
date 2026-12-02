'use strict';
/* 独立隐藏彩蛋：山巅粉红紫荆树影下的「时间胶囊」 -> 按 [Shift] 进入 3D「时光隧道」高清记忆画廊！
   - 室外入口：位于光明顶旁草坡粉红洋紫荆树影中，半埋的银金发光时间胶囊（纯隐藏无提示，站在树影胶囊旁按 Shift 即可穿越！）
   - 室内空间：深邃星空蓝金 3D 时光隧道（镜面星空地板 + 9 道发光时光拱门 + 两侧高清无模糊实拍时光胶囊集画框）
   - 自动读取 data/photos/timecapsule_meta.json 与 data/photos/timecapsule_atlas.jpg，后续补照片可无缝扩展！ */
window.XSH = window.XSH || {};

window.XSH.createTimeCapsuleEasterEgg = function (gl, terrain, world) {
  const STRIDE = world.STRIDE; // 15 floats
  const H = (x, z) => terrain.heightAt(x, z);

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

  /* ================================================================
     1. 室外草坡上的隐藏「蘑菇时间胶囊」（位于引领五圆观景步道南侧草坪 x=285, z=198）
     ================================================================ */
  const capX = 285.0;
  const capZ = 198.0;
  const capY = world.walkHeightAt(capX, capZ);
  const entryInfo = {
    capX, capZ, capY,
    returnX: capX - 2.2,
    returnZ: capZ + 1.8,
    returnYaw: Math.atan2(capX - (capX - 2.2), -(capZ - (capZ + 1.8)))
  };

  // 用可爱的 3D 红伞白点发光蘑菇群代表时间胶囊（一大两小，藏在引领草坡上，靠近按 Shift 穿越时光隧道！）
  (function buildOutdoorMushroom() {
    const v = world.verts;
    const stemCol = [0.96, 0.92, 0.84];
    const gillCol = [0.98, 0.86, 0.62];
    const capRed  = [0.88, 0.18, 0.18];
    const capDark = [0.74, 0.12, 0.14];
    const spotW   = [0.98, 0.97, 0.94];

    function addMushroom(mx, mz, s, yaw) {
      const my = world.walkHeightAt(mx, mz);
      // 胖乎乎米白菌柄（微嵌入草地防悬空）
      world.addBox(v, mx, my - 0.08, mz, 0.24 * s, 0.56 * s, 0.24 * s, yaw, stemCol, [0, 0]);
      world.addBox(v, mx, my + 0.42 * s, mz, 0.30 * s, 0.08 * s, 0.30 * s, yaw, gillCol, [14, 0.55]);
      // 饱满红蘑菇伞盖（三层阶梯弧顶，立体圆润！）
      world.addBox(v, mx, my + 0.48 * s, mz, 0.78 * s, 0.18 * s, 0.78 * s, yaw, capDark, [0, 0]);
      world.addBox(v, mx, my + 0.62 * s, mz, 0.64 * s, 0.16 * s, 0.64 * s, yaw + 0.4, capRed, [0, 0]);
      world.addBox(v, mx, my + 0.74 * s, mz, 0.40 * s, 0.11 * s, 0.40 * s, yaw + 0.8, capRed, [0, 0]);
      // 经典白斑点（四周 + 顶部）
      const spots = [
        [ 0.26, 0.64,  0.14], [-0.24, 0.65,  0.16], [ 0.14, 0.65, -0.25],
        [-0.22, 0.64, -0.18], [ 0.04, 0.80,  0.06], [-0.10, 0.78, -0.08]
      ];
      for (const [ox, oy, oz] of spots) {
        const ca = Math.cos(yaw), sa = Math.sin(yaw);
        world.addBox(v, mx + (ox * ca - oz * sa) * s, my + oy * s, mz + (ox * sa + oz * ca) * s, 0.10 * s, 0.06 * s, 0.10 * s, yaw, spotW, [0, 0]);
      }
    }

    // 主大蘑菇 + 旁边两朵可爱小蘑菇
    addMushroom(capX, capZ, 1.05, 0.35);
    addMushroom(capX + 0.62, capZ + 0.34, 0.58, 1.2);
    addMushroom(capX - 0.54, capZ + 0.42, 0.46, 2.4);
  })();

  function isNearOutdoorCapsule(x, z) {
    return Math.hypot(x - capX, z - capZ) <= 4.2;
  }

  /* ================================================================
     2. 3D「时光隧道 · Time Tunnel」独立室内空间
     ================================================================ */
  const HALF_W = 3.9;
  const WALL_H = 4.6;
  let tunnelLen = 34.0;
  let photoFrames = []; // { idx, x, y, z, side, w, h }

  const roomVerts = [];
  const photoVerts = [];
  const roomBuf = gl.createBuffer();
  const photoBuf = gl.createBuffer();
  let roomCount = 0;
  let photoCount = 0;

  function pushPhotoQuad(p0, p1, p2, p3, n, u0, v0, u1, v1, emissive) {
    const em = emissive || 0.42;
    photoVerts.push(
      p0[0], p0[1], p0[2], n[0], n[1], n[2], u0, v1, em,
      p1[0], p1[1], p1[2], n[0], n[1], n[2], u1, v1, em,
      p2[0], p2[1], p2[2], n[0], n[1], n[2], u1, v0, em,
      p0[0], p0[1], p0[2], n[0], n[1], n[2], u0, v1, em,
      p2[0], p2[1], p2[2], n[0], n[1], n[2], u1, v0, em,
      p3[0], p3[1], p3[2], n[0], n[1], n[2], u0, v0, em
    );
  }

  function rebuildTunnelGeometry(metaList) {
    roomVerts.length = 0;
    photoVerts.length = 0;
    photoFrames = [];

    const count = Math.max(1, metaList.length);
    const pairs = Math.ceil(count / 2);
    const spacing = 4.2;
    const startZ = -4.2;
    tunnelLen = Math.max(28.0, Math.abs(startZ) + pairs * spacing + 4.5);

    const floorCol = [0.07, 0.10, 0.17];
    const carpetCol = [0.16, 0.24, 0.42];
    const wallCol = [0.06, 0.09, 0.16];
    const ceilCol = [0.04, 0.06, 0.12];
    const goldCol = [0.98, 0.80, 0.34];
    const cyanCol = [0.32, 0.86, 1.0];
    const frameWood = [0.16, 0.12, 0.10];

    // 1. 星空镜面地板 + 中央时光大道地毯 + 两侧暖金灯条
    pushQuad(roomVerts, [-HALF_W, 0, 1.5], [HALF_W, 0, 1.5], [HALF_W, 0, -tunnelLen], [-HALF_W, 0, -tunnelLen], [0, 1, 0], floorCol, 8, 0);
    addAABB(roomVerts, -1.25, 0.005, -tunnelLen + 1.5, 1.25, 0.025, 0.8, carpetCol, 0, 0);
    addAABB(roomVerts, -1.32, 0.01, -tunnelLen + 1.5, -1.25, 0.035, 0.8, goldCol, 14, 0.85);
    addAABB(roomVerts,  1.25, 0.01, -tunnelLen + 1.5,  1.32, 0.035, 0.8, goldCol, 14, 0.85);

    // 2. 两侧深邃星空隧道墙 + 拱形顶棚 + 前后端封口墙
    pushQuad(roomVerts, [-HALF_W, 0, 1.5], [-HALF_W, 0, -tunnelLen], [-HALF_W, WALL_H, -tunnelLen], [-HALF_W, WALL_H, 1.5], [1, 0, 0], wallCol, 0, 0);
    pushQuad(roomVerts, [ HALF_W, 0, -tunnelLen], [ HALF_W, 0, 1.5], [ HALF_W, WALL_H, 1.5], [ HALF_W, WALL_H, -tunnelLen], [-1, 0, 0], wallCol, 0, 0);
    pushQuad(roomVerts, [-HALF_W, WALL_H, -tunnelLen], [HALF_W, WALL_H, -tunnelLen], [HALF_W, WALL_H, 1.5], [-HALF_W, WALL_H, 1.5], [0, -1, 0], ceilCol, 0, 0);
    // 入口后墙 & 终点尽头墙
    pushQuad(roomVerts, [-HALF_W, 0, 1.5], [HALF_W, 0, 1.5], [HALF_W, WALL_H, 1.5], [-HALF_W, WALL_H, 1.5], [0, 0, -1], wallCol, 0, 0);
    pushQuad(roomVerts, [HALF_W, 0, -tunnelLen], [-HALF_W, 0, -tunnelLen], [-HALF_W, WALL_H, -tunnelLen], [HALF_W, WALL_H, -tunnelLen], [0, 0, 1], wallCol, 0, 0);

    // 3. 发光时光拱门光环（每隔 4.2m 一道，蓝金交替，营造穿越时空纵深感！）
    for (let z = -1.6; z >= -tunnelLen + 1.5; z -= spacing) {
      const idxR = Math.round(Math.abs(z) / spacing);
      const ringC = (idxR % 2 === 0) ? cyanCol : goldCol;
      addAABB(roomVerts, -HALF_W, 0, z - 0.14, -HALF_W + 0.18, WALL_H, z + 0.14, ringC, 14, 0.9);
      addAABB(roomVerts,  HALF_W - 0.18, 0, z - 0.14, HALF_W, WALL_H, z + 0.14, ringC, 14, 0.9);
      addAABB(roomVerts, -HALF_W, WALL_H - 0.18, z - 0.14, HALF_W, WALL_H, z + 0.14, ringC, 14, 0.95);
    }

    // 4. 漂浮星尘光点（天花板与高墙点缀）
    let sd = 2026;
    const rn = () => { sd = (sd * 1664525 + 1013904223) >>> 0; return sd / 4294967296; };
    for (let i = 0; i < 64; i++) {
      const sx = (rn() - 0.5) * (HALF_W * 1.75);
      const sy = 3.1 + rn() * 1.3;
      const sz = -1.0 - rn() * (tunnelLen - 2.0);
      const st = 0.045 + rn() * 0.045;
      addAABB(roomVerts, sx - st, sy - st, sz - st, sx + st, sy + st, sz + st, (i % 3 === 0 ? goldCol : [0.82, 0.94, 1.0]), 14, 0.95);
    }

    // 5. 入口与尽头「返回校园」发光时光传送门
    addAABB(roomVerts, -1.15, 0.02, 1.30, 1.15, 2.75, 1.46, [0.14, 0.42, 0.68], 14, 0.65);
    addAABB(roomVerts, -1.28, 0.02, 1.24, -1.15, 2.88, 1.48, goldCol, 14, 0.95);
    addAABB(roomVerts,  1.15, 0.02, 1.24,  1.28, 2.88, 1.48, goldCol, 14, 0.95);
    addAABB(roomVerts, -1.28, 2.75, 1.24,  1.28, 2.88, 1.48, goldCol, 14, 0.95);

    // 尽头大型时间胶囊纪念台 + 返回门
    const endZ = -tunnelLen + 1.8;
    addAABB(roomVerts, -1.4, 0, endZ - 0.7, 1.4, 0.55, endZ + 0.7, [0.12, 0.18, 0.30], 0, 0);
    addAABB(roomVerts, -1.44, 0.52, endZ - 0.74, 1.44, 0.58, endZ + 0.74, goldCol, 14, 0.9);
    addAABB(roomVerts, -0.68, 0.92, endZ - 0.28, 0.68, 1.48, endZ + 0.28, [0.86, 0.90, 0.96], 0, 0);
    addAABB(roomVerts, -0.16, 0.88, endZ - 0.32, 0.16, 1.52, endZ + 0.32, cyanCol, 14, 1.0);

    // 6. 两侧高清无模糊实拍「时光胶囊集」画框（按每张照片真实宽高比精装裱，绝不拉伸、绝不模糊！）
    for (let i = 0; i < metaList.length; i++) {
      const m = metaList[i];
      const side = (i % 2 === 0) ? -1 : 1; // 偶数放左墙，奇数放右墙
      const row = Math.floor(i / 2);
      const fz = startZ - row * spacing;
      const ar = m.aspect || 0.75;
      let fw, fh;
      if (ar >= 1.0) {
        fw = 2.45;
        fh = Math.min(2.15, fw / ar);
      } else {
        fh = 2.25;
        fw = Math.min(2.20, fh * ar);
      }
      const fy = 2.02;
      const wallX = side < 0 ? (-HALF_W + 0.06) : (HALF_W - 0.06);
      const faceX = side < 0 ? (wallX + 0.11) : (wallX - 0.11);
      const nx = side < 0 ? 1 : -1;

      // 深胡桃木画框背板 + 金色细边框 + 顶部博物馆射灯条
      const bX0 = side < 0 ? wallX : (wallX - 0.09);
      const bX1 = side < 0 ? (wallX + 0.09) : wallX;
      addAABB(roomVerts, bX0, fy - fh * 0.5 - 0.14, fz - fw * 0.5 - 0.14, bX1, fy + fh * 0.5 + 0.14, fz + fw * 0.5 + 0.14, frameWood, 0, 0);
      addAABB(roomVerts, bX0 - (side < 0 ? 0 : 0.02), fy + fh * 0.5 + 0.12, fz - fw * 0.5 - 0.16, bX1 + (side < 0 ? 0.02 : 0), fy + fh * 0.5 + 0.18, fz + fw * 0.5 + 0.16, goldCol, 14, 0.85);
      addAABB(roomVerts, bX0 - (side < 0 ? 0 : 0.02), fy - fh * 0.5 - 0.18, fz - fw * 0.5 - 0.16, bX1 + (side < 0 ? 0.02 : 0), fy - fh * 0.5 - 0.12, fz + fw * 0.5 + 0.16, goldCol, 14, 0.85);
      // 射灯灯条
      const lX0 = side < 0 ? (-HALF_W + 0.25) : (HALF_W - 0.55);
      addAABB(roomVerts, lX0, fy + fh * 0.5 + 0.36, fz - 0.45, lX0 + 0.30, fy + fh * 0.5 + 0.44, fz + 0.45, [1.0, 0.94, 0.80], 14, 0.95);

      // 高清照片贴图面片（正确朝向走廊内侧，左右镜像校准确保正面不反！）
      const y0 = fy - fh * 0.5, y1 = fy + fh * 0.5;
      if (side < 0) {
        // 左墙（面向 +X）：从前向后 (fz + fw/2 -> fz - fw/2) 为左到右
        pushPhotoQuad(
          [faceX, y0, fz + fw * 0.5],
          [faceX, y0, fz - fw * 0.5],
          [faceX, y1, fz - fw * 0.5],
          [faceX, y1, fz + fw * 0.5],
          [nx, 0, 0], m.u0, m.v0, m.u1, m.v1, 0.55
        );
      } else {
        // 右墙（面向 -X）：从后向前 (fz - fw/2 -> fz + fw/2) 为左到右
        pushPhotoQuad(
          [faceX, y0, fz - fw * 0.5],
          [faceX, y0, fz + fw * 0.5],
          [faceX, y1, fz + fw * 0.5],
          [faceX, y1, fz - fw * 0.5],
          [nx, 0, 0], m.u0, m.v0, m.u1, m.v1, 0.55
        );
      }
      photoFrames.push({ idx: i + 1, x: faceX, y: fy, z: fz, side, w: fw, h: fh });
    }

    gl.bindBuffer(gl.ARRAY_BUFFER, roomBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(roomVerts), gl.STATIC_DRAW);
    roomCount = roomVerts.length / STRIDE;
    roomVerts.length = 0;

    gl.bindBuffer(gl.ARRAY_BUFFER, photoBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(photoVerts), gl.STATIC_DRAW);
    photoCount = photoVerts.length / 9;
    photoVerts.length = 0;
  }

  // 延迟加载高清 4K 照片图集（仅进入时光隧道时加载，平时节省 64MB 显存，大幅降低低配设备闪退！）
  const atlasTex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, atlasTex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([20, 26, 40, 255]));
  let atlasStarted = false;
  function ensureLoaded() {
    if (atlasStarted) return;
    atlasStarted = true;
    const atlasImg = new Image();
    atlasImg.onload = () => {
      gl.bindTexture(gl.TEXTURE_2D, atlasTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlasImg);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    };
    atlasImg.src = 'data/photos/timecapsule_atlas.jpg?v=20261203c';
  }

  // 默认先按 14 张生成骨架，加载 JSON 后按精确宽高比刷新
  const fallbackMeta = [];
  for (let i = 0; i < 14; i++) {
    const col = i % 4, row = Math.floor(i / 4);
    fallbackMeta.push({ idx: i, aspect: 0.75, u0: col * 0.25, v0: row * 0.25, u1: (col + 1) * 0.25, v1: (row + 1) * 0.25 });
  }
  rebuildTunnelGeometry(fallbackMeta);

  fetch('data/photos/timecapsule_meta.json?v=20261203c')
    .then(r => r.ok ? r.json() : null)
    .then(data => { if (Array.isArray(data) && data.length > 0) rebuildTunnelGeometry(data); })
    .catch(() => {});

  function resolveInterior(nx, nz, r) {
    const rad = r || 0.36;
    const x = Math.max(-HALF_W + rad + 0.16, Math.min(HALF_W - rad - 0.16, nx));
    const z = Math.max(-tunnelLen + rad + 2.4, Math.min(1.1 - rad, nz));
    return [x, z];
  }

  function findInteriorInteract(x, z) {
    if (z > -0.6 || z < -tunnelLen + 3.4) {
      return { type: 'exit', prompt: '✨ 按 [E] 离开时光隧道，返回山坡蘑菇旁' };
    }
    for (const f of photoFrames) {
      if (Math.hypot(x - f.x, z - f.z) < 2.8) {
        return {
          type: 'photo',
          idx: f.idx,
          prompt: '🎞️ 时光胶囊集 · 第 ' + f.idx + ' / ' + photoFrames.length + ' 张回忆（走近细看 · 走到两头按 [E] 返回）'
        };
      }
    }
    return null;
  }

  function getZoneName() {
    return '✨ 时光隧道 · 时间胶囊记忆展馆';
  }

  return {
    spawn: { x: 0.0, y: 1.66, z: -0.8, yaw: 0.0, pitch: 0.0 },
    entryInfo,
    ensureLoaded,
    isNearOutdoorCapsule,
    resolveInterior,
    findInteriorInteract,
    getZoneName,
    getRoomMesh: () => ({ buf: roomBuf, count: roomCount }),
    getPhotoMesh: () => ({ buf: photoBuf, count: photoCount, tex: atlasTex })
  };
};
