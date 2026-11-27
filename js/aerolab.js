/* ==========================================================================
   Ferrari F80 · Transparent CFD Airflow Overlay & F163CF Hybrid Telemetry
   Paired with Real Official Studio Photo (#wbCarPhoto) — Zero Code-Drawn Cars
   ========================================================================== */
(function () {
  'use strict';

  var workbench = document.getElementById('aeroWorkbench');
  var canvas = document.getElementById('aeroLabCanvas');
  var carPhoto = document.getElementById('wbCarPhoto');
  if (!workbench || !canvas) return;

  var ctx = canvas.getContext('2d');
  if (!ctx) return;

  var speedValEl = document.getElementById('wbSpeedVal');
  var downforceValEl = document.getElementById('wbDownforceVal');
  var regimeValEl = document.getElementById('wbRegimeVal');
  var powerValEl = document.getElementById('wbPowerVal');
  var v6ValEl = document.getElementById('wbV6Val');
  var v6BarEl = document.getElementById('wbV6Bar');
  var evLabelEl = document.getElementById('wbEvLabel');
  var evValEl = document.getElementById('wbEvVal');
  var evBarEl = document.getElementById('wbEvBar');
  var gearValEl = document.getElementById('wbGearVal');
  var rpmValEl = document.getElementById('wbRpmVal');
  var suspValEl = document.getElementById('wbSuspVal');

  var speedSlider = document.getElementById('wbSpeedSlider');
  var brakeBtn = document.getElementById('wbBrakeBtn');
  var emanBtns = Array.prototype.slice.call(workbench.querySelectorAll('[data-eman]'));
  var presetBtns = Array.prototype.slice.call(workbench.querySelectorAll('.dock-preset[data-speed]'));

  var MAX_SPEED = 350;
  var DISCOVERY_MS = 780;
  var FONT_MONO = "ui-monospace, 'Cascadia Mono', 'SFMono-Regular', Consolas, monospace";

  var motionQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  var prefersReduced = !!(motionQuery && motionQuery.matches);

  function isEnglish() {
    return (document.documentElement.lang || '').toLowerCase().indexOf('en') === 0;
  }

  function txt(zh, en) {
    return isEnglish() ? en : zh;
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function smoothstep(edge0, edge1, x) {
    var t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
    return t * t * (3 - 2 * t);
  }

  /* ------------------------------------------------------------------------
     Simulation State & DOM Sync Cache
     ------------------------------------------------------------------------ */
  var state = {
    speed: 0,
    mode: 'qualify',
    isBraking: false,
    inView: false,
    hasEnteredOnce: false,
    userInteracted: false,
    discoveryActive: false,
    discoveryElapsed: 0,
    flowPhase: 0,
    rideDrop: 0,
    pitchDeg: 0,
    brakeHeat: 0,
    rafId: null,
    lastTs: 0,
    cw: 1040,
    ch: 360,
    dpr: 1
  };

  emanBtns.forEach(function (btn) {
    if (btn.classList.contains('is-active')) {
      var m = btn.getAttribute('data-eman');
      if (m === 'hybrid' || m === 'performance' || m === 'qualify') state.mode = m;
    }
  });
  if (speedSlider) {
    var initV = Number(speedSlider.value);
    if (!isNaN(initV) && initV >= 0 && initV <= MAX_SPEED) state.speed = initV;
  }

  var lastDom = {};

  var venturiParticles = [];
  for (var vp = 0; vp < 32; vp++) {
    venturiParticles.push({
      u: (vp + Math.sin(vp * 1.9) * 0.22) / 32,
      lane: (vp % 4) / 3,
      len: 10 + (vp % 3) * 6
    });
  }

  /* ------------------------------------------------------------------------
     Physics Model (Strictly Consistent: 0 km/h => 0 kg, 250 km/h => 1,000 kg)
     ------------------------------------------------------------------------ */
  var GEAR_LIMITS = {
    qualify:     [0, 66, 108, 152, 198, 244, 288, 323, 355],
    performance: [0, 64, 105, 148, 194, 240, 284, 320, 355],
    hybrid:      [0, 58, 96,  138, 182, 228, 274, 314, 355]
  };
  var GEAR_TOPS = {
    qualify:     [0, 66, 108, 152, 198, 244, 288, 323, 344],
    performance: [0, 64, 105, 148, 194, 240, 284, 320, 348],
    hybrid:      [0, 60, 98,  140, 184, 230, 276, 316, 356]
  };

  function computePhysics(speedVal, mode, braking) {
    var v = clamp(speedVal, 0, MAX_SPEED);
    var activeBrake = braking && v > 0.05;

    if (v <= 0.05) {
      return {
        speed: 0,
        downforce: 0,
        regimeKey: 'STANDSTILL',
        regimeText: txt('待命', 'STANDSTILL'),
        gear: 'P',
        rpm: 0,
        v6Hp: 0,
        evHp: 0,
        totalHp: 0,
        regenKw: 0,
        rideDrop: 0,
        pitchDeg: 0,
        suspMm: 0,
        isBraking: false
      };
    }

    var baseDf;
    if (v <= 250) {
      baseDf = 1000 * Math.pow(v / 250, 2);
    } else if (v <= 285) {
      var tRise = (v - 250) / 35;
      baseDf = 1000 + 50 * (2 * tRise - tRise * tRise);
    } else {
      var tLd = smoothstep(285, 350, v);
      baseDf = 1050 - 28 * tLd;
    }

    var regimeKey, regimeText, downforce;
    if (activeBrake) {
      regimeKey = 'AIR BRAKE';
      regimeText = txt('制动空动', 'AIR BRAKE');
      downforce = Math.min(1050, Math.round(baseDf * 0.86));
    } else if (v > 285) {
      regimeKey = 'LD';
      regimeText = txt('LD · 低风阻', 'LD · LOW DRAG');
      downforce = Math.min(1050, Math.round(baseDf));
    } else {
      regimeKey = 'HD';
      regimeText = txt('HD · 高下压力', 'HD · HIGH DOWNFORCE');
      downforce = Math.round(v) === 250 ? 1000 : Math.min(1050, Math.round(baseDf));
    }

    var limits = GEAR_LIMITS[mode] || GEAR_LIMITS.qualify;
    var tops = GEAR_TOPS[mode] || GEAR_TOPS.qualify;
    var gear = 8;
    for (var g = 1; g <= 8; g++) {
      if (v <= limits[g]) { gear = g; break; }
    }
    var maxLim = mode === 'qualify' ? 9200 : (mode === 'performance' ? 9000 : 8600);
    var rpm = Math.round(clamp((v / tops[gear]) * 9000, activeBrake ? 1600 : 2100, maxLim));

    var v6Hp = 0, evHp = 0, regenKw = 0;
    if (activeBrake) {
      var regenScale = smoothstep(8, 120, v);
      var modeRegenPeak = mode === 'hybrid' ? 230 : (mode === 'performance' ? 165 : 130);
      regenKw = Math.round(modeRegenPeak * regenScale);
    } else {
      var u = v / MAX_SPEED;
      var rpmNorm = clamp(rpm / 8850, 0, 1.04);
      if (mode === 'qualify') {
        var ldQ = 0.24 + 0.76 * Math.pow(u, 0.56);
        v6Hp = Math.round(clamp(900 * Math.pow(rpmNorm, 0.78) * ldQ, 90, 900));
        evHp = Math.round(clamp(300 * (1 - Math.exp(-5.4 * (u + 0.05))), 45, 300));
        if (v >= 332) {
          var bQ = smoothstep(332, 348, v);
          v6Hp = Math.round(lerp(v6Hp, 900, bQ));
          evHp = Math.round(lerp(evHp, 300, bQ));
        }
      } else if (mode === 'performance') {
        var ldP = 0.21 + 0.79 * Math.pow(u, 0.6);
        v6Hp = Math.round(clamp(880 * Math.pow(rpmNorm, 0.82) * ldP, 80, 880));
        evHp = Math.round(clamp(220 * (1 - Math.exp(-4.6 * (u + 0.04))), 35, 220));
        if (v >= 335) {
          var bP = smoothstep(335, 350, v);
          v6Hp = Math.round(lerp(v6Hp, 880, bP));
          evHp = Math.round(lerp(evHp, 220, bP));
        }
      } else {
        var ldH = 0.16 + 0.84 * Math.pow(u, 0.72);
        var iceOn = smoothstep(16, 48, v);
        v6Hp = Math.round(clamp(770 * Math.pow(rpmNorm, 0.88) * ldH * iceOn, 0, 770));
        evHp = Math.round(clamp(160 * (1 - Math.exp(-4.2 * (u + 0.05))), 25, 160));
        if (v >= 335) {
          var bH = smoothstep(335, 350, v);
          v6Hp = Math.round(lerp(v6Hp, 770, bH));
          evHp = Math.round(lerp(evHp, 160, bH));
        }
      }
    }

    var targetRideDrop, targetPitchDeg, suspMm;
    if (activeBrake) {
      var dive = smoothstep(10, 140, v);
      targetRideDrop = 1.5 * dive;
      targetPitchDeg = -0.85 * dive;
      suspMm = -(6.0 + 16.5 * dive);
    } else {
      var aeroFrac = downforce / 1050;
      targetRideDrop = aeroFrac * 5.0;
      targetPitchDeg = -0.18 * aeroFrac;
      suspMm = -(aeroFrac * 18.0);
    }

    return {
      speed: v,
      downforce: downforce,
      regimeKey: regimeKey,
      regimeText: regimeText,
      gear: gear,
      rpm: rpm,
      v6Hp: v6Hp,
      evHp: evHp,
      totalHp: v6Hp + evHp,
      regenKw: regenKw,
      rideDrop: targetRideDrop,
      pitchDeg: targetPitchDeg,
      suspMm: suspMm,
      isBraking: activeBrake
    };
  }

  /* ------------------------------------------------------------------------
     DOM Synchronization
     ------------------------------------------------------------------------ */
  function pad3(n) {
    var s = String(Math.round(n));
    while (s.length < 3) s = '0' + s;
    return s;
  }

  function syncDom(phys) {
    var roundedSpeed = Math.round(phys.speed);
    var speedStr = pad3(roundedSpeed);
    if (speedValEl && lastDom.speed !== speedStr) {
      lastDom.speed = speedStr;
      speedValEl.innerHTML = speedStr + ' <em class="unit">km/h</em>';
    }

    var dfStr = Math.round(phys.downforce).toLocaleString('en-US');
    if (downforceValEl && lastDom.downforce !== dfStr) {
      lastDom.downforce = dfStr;
      downforceValEl.innerHTML = dfStr + ' <em class="unit">kg</em>';
    }

    if (regimeValEl) {
      if (lastDom.regimeKey !== phys.regimeKey) {
        lastDom.regimeKey = phys.regimeKey;
        regimeValEl.setAttribute('data-regime', phys.regimeKey);
      }
      if (lastDom.regimeText !== phys.regimeText) {
        lastDom.regimeText = phys.regimeText;
        regimeValEl.textContent = phys.regimeText;
      }
    }

    var pwrStr = Math.round(phys.totalHp).toLocaleString('en-US');
    if (powerValEl && lastDom.power !== pwrStr) {
      lastDom.power = pwrStr;
      powerValEl.innerHTML = pwrStr + ' <em class="unit">hp</em>';
    }

    if (v6ValEl && lastDom.v6 !== phys.v6Hp) {
      lastDom.v6 = phys.v6Hp;
      v6ValEl.innerHTML = Math.round(phys.v6Hp) + ' <em class="unit">hp</em>';
      if (v6BarEl) v6BarEl.style.width = ((phys.v6Hp / 900) * 100).toFixed(1) + '%';
    }

    var isRegen = phys.isBraking && phys.regenKw > 0;
    var evKey = isRegen ? ('R' + phys.regenKw) : ('P' + phys.evHp);
    if (evValEl && lastDom.evKey !== evKey) {
      lastDom.evKey = evKey;
      if (isRegen) {
        if (evLabelEl) evLabelEl.textContent = txt('前轴 · MGU-K 动能回收', 'MGU-K & e-AXLE REGEN');
        evValEl.innerHTML = '+' + phys.regenKw + ' <em class="unit">kW</em>';
        if (evBarEl) {
          evBarEl.classList.add('is-regen');
          evBarEl.style.width = ((phys.regenKw / 230) * 100).toFixed(1) + '%';
        }
      } else {
        if (evLabelEl) evLabelEl.textContent = 'e-AXLE & MGU-K (0–300 HP)';
        evValEl.innerHTML = Math.round(phys.evHp) + ' <em class="unit">hp</em>';
        if (evBarEl) {
          evBarEl.classList.remove('is-regen');
          evBarEl.style.width = ((phys.evHp / 300) * 100).toFixed(1) + '%';
        }
      }
    }

    if (gearValEl && lastDom.gear !== phys.gear) {
      lastDom.gear = phys.gear;
      gearValEl.textContent = String(phys.gear);
    }

    var rpmStr = Math.round(phys.rpm).toLocaleString('en-US');
    if (rpmValEl && lastDom.rpm !== rpmStr) {
      lastDom.rpm = rpmStr;
      rpmValEl.textContent = rpmStr;
      rpmValEl.classList.toggle('is-alert', phys.rpm >= 8800);
    }

    var suspStr = phys.suspMm === 0 ? '0.0' : phys.suspMm.toFixed(1);
    if (suspValEl && lastDom.susp !== suspStr) {
      lastDom.susp = suspStr;
      suspValEl.innerHTML = suspStr + ' <em class="unit">mm</em>';
      suspValEl.classList.toggle('is-alert', phys.isBraking);
    }

    if (speedSlider) {
      if (Number(speedSlider.value) !== roundedSpeed) speedSlider.value = String(roundedSpeed);
      var pctStr = ((phys.speed / MAX_SPEED) * 100).toFixed(2) + '%';
      if (lastDom.pct !== pctStr) {
        lastDom.pct = pctStr;
        speedSlider.style.setProperty('--pct', pctStr);
      }
    }

    var presetKey = (roundedSpeed === 0 || roundedSpeed === 250 || roundedSpeed === 350) ? String(roundedSpeed) : '';
    if (lastDom.preset !== presetKey) {
      lastDom.preset = presetKey;
      presetBtns.forEach(function (btn) {
        btn.classList.toggle('is-active', btn.getAttribute('data-speed') === presetKey);
      });
    }

    if (carPhoto) {
      carPhoto.style.setProperty('--wb-drop', state.rideDrop.toFixed(2) + 'px');
      carPhoto.style.setProperty('--wb-pitch', state.pitchDeg.toFixed(3) + 'deg');
    }
  }

  /* ------------------------------------------------------------------------
     Transparent Canvas CFD Streamlines & Callout Overlay (Aligned to Photo)
     ------------------------------------------------------------------------ */
  function resizeCanvas() {
    var rect = canvas.getBoundingClientRect();
    var w = Math.max(300, Math.round(rect.width || 1040));
    var h = Math.max(160, Math.round(rect.height || 360));
    var dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    state.cw = w;
    state.ch = h;
    state.dpr = dpr;
    var tw = Math.round(w * dpr);
    var th = Math.round(h * dpr);
    if (canvas.width !== tw || canvas.height !== th) {
      canvas.width = tw;
      canvas.height = th;
    }
  }

  function photoBounds(cw, ch) {
    /* #wbCarPhoto uses object-fit: contain for 1920x1080 (16:9) scaled by 1.32x */
    var scale = 1.32;
    var aspect = 16 / 9;
    var baseH = ch;
    var baseW = baseH * aspect;
    if (baseW > cw) {
      baseW = cw;
      baseH = baseW / aspect;
    }
    var drawW = baseW * scale;
    var drawH = baseH * scale;
    var x0 = (cw - drawW) * 0.5;
    var y0 = (ch - drawH) * 0.5;
    return { x: x0, y: y0, w: drawW, h: drawH };
  }

  function pt(b, nx, ny) {
    return { x: b.x + nx * b.w, y: b.y + ny * b.h };
  }

  function drawStreamline(pts, alpha, color, width, dashOffset, phase, active) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.globalAlpha = alpha;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (active) {
      ctx.setLineDash([28, 16]);
      ctx.lineDashOffset = -((phase * 260 + dashOffset) % 44);
    }
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (var i = 1; i < pts.length - 1; i++) {
      var xc = (pts[i].x + pts[i + 1].x) * 0.5;
      var yc = (pts[i].y + pts[i + 1].y) * 0.5;
      ctx.quadraticCurveTo(pts[i].x, pts[i].y, xc, yc);
    }
    var last = pts[pts.length - 1];
    ctx.lineTo(last.x, last.y);
    ctx.stroke();
    ctx.restore();
  }

  function drawOverlay(phys) {
    resizeCanvas();
    var cw = state.cw;
    var ch = state.ch;
    var dpr = state.dpr;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cw, ch);

    var b = photoBounds(cw, ch);
    var spdFrac = phys.speed / MAX_SPEED;
    var active = phys.speed > 0.05;

    /* 1. First-entry subtle wind-tunnel discovery shimmer (< 0.8s, maintains 0 km/h physics) */
    if (state.discoveryActive && !active) {
      var p = clamp(state.discoveryElapsed / DISCOVERY_MS, 0, 1);
      var sweepX = lerp(b.x + 0.06 * b.w, b.x + 0.94 * b.w, p);
      var sweepGrad = ctx.createLinearGradient(sweepX - 50, 0, sweepX + 50, 0);
      sweepGrad.addColorStop(0, 'rgba(225, 6, 0, 0)');
      sweepGrad.addColorStop(0.5, 'rgba(225, 6, 0, ' + (0.14 * Math.sin(p * Math.PI)).toFixed(3) + ')');
      sweepGrad.addColorStop(1, 'rgba(225, 6, 0, 0)');
      ctx.fillStyle = sweepGrad;
      ctx.fillRect(b.x, b.y + 0.18 * b.h, b.w, 0.58 * b.h);
    }

    /* 2. CFD Streamlines aligned directly over the real Ferrari F80 photo */
    var wakeLift = phys.isBraking ? -0.10 : (phys.regimeKey === 'LD' ? 0.00 : -0.045);
    var flowAlpha = active ? (0.28 + 0.56 * spdFrac) : 0.14;

    /* Upper S-Duct -> Canopy -> Active Rear Wing Streamline (Rosso) */
    var sductPts = [
      pt(b, 0.05, 0.57),
      pt(b, 0.14, 0.52),
      pt(b, 0.255, 0.40),
      pt(b, 0.49, 0.265),
      pt(b, 0.72, 0.275),
      pt(b, 0.83, 0.285 + wakeLift * 0.4),
      pt(b, 0.96, 0.27 + wakeLift)
    ];
    drawStreamline(sductPts, flowAlpha, '#E10600', active ? 1.8 : 1.1, 0, state.flowPhase, active);

    /* High Canopy Free-Stream (Graphite) */
    var topPts = [
      pt(b, 0.06, 0.45),
      pt(b, 0.28, 0.34),
      pt(b, 0.52, 0.22),
      pt(b, 0.78, 0.23 + wakeLift * 0.35),
      pt(b, 0.96, 0.22 + wakeLift * 0.8)
    ];
    drawStreamline(topPts, flowAlpha * 0.68, '#111215', 1.2, 18, state.flowPhase * 1.1, active);

    /* Lateral NACA Duct -> Side Skirt -> Diffuser Flow (Graphite) */
    var sidePts = [
      pt(b, 0.05, 0.62),
      pt(b, 0.17, 0.57),
      pt(b, 0.34, 0.51),
      pt(b, 0.56, 0.49),
      pt(b, 0.76, 0.45),
      pt(b, 0.94, 0.43 + wakeLift * 0.45)
    ];
    drawStreamline(sidePts, flowAlpha * 0.62, '#111215', 1.2, 9, state.flowPhase * 1.05, active);

    /* 3. Underbody 3D Venturi Ground-Effect Suction Particles (Along Floor Perspective) */
    if (active) {
      var partAlpha = 0.28 + 0.62 * spdFrac;
      ctx.lineCap = 'round';
      for (var i = 0; i < venturiParticles.length; i++) {
        var vpItem = venturiParticles[i];
        var prog = (vpItem.u + state.flowPhase * 1.45) % 1;
        var nx = lerp(0.14, 0.90, prog);
        var floorY = lerp(0.665, 0.575, (nx - 0.14) / 0.76) + (vpItem.lane - 0.5) * 0.025;
        var pStart = pt(b, nx, floorY);
        ctx.strokeStyle = (i % 3 === 0) ? 'rgba(225, 6, 0, ' + partAlpha.toFixed(2) + ')' : 'rgba(0, 158, 134, ' + (partAlpha * 0.8).toFixed(2) + ')';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(pStart.x, pStart.y);
        ctx.lineTo(pStart.x + vpItem.len * (0.6 + spdFrac), pStart.y - 1.2);
        ctx.stroke();
      }
    }

    /* 4. Brembo CCM-R Plus Brake Rotor Thermal Glow ONLY during Air Brake */
    if (state.brakeHeat > 0.08) {
      var wheels = [pt(b, 0.415, 0.59), pt(b, 0.785, 0.505)];
      var rPx = Math.max(12, b.w * 0.024);
      wheels.forEach(function (wc) {
        var g = ctx.createRadialGradient(wc.x, wc.y, rPx * 0.18, wc.x, wc.y, rPx);
        g.addColorStop(0, 'rgba(255, 118, 28, ' + (0.62 * state.brakeHeat).toFixed(2) + ')');
        g.addColorStop(0.55, 'rgba(225, 6, 0, ' + (0.42 * state.brakeHeat).toFixed(2) + ')');
        g.addColorStop(1, 'rgba(225, 6, 0, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(wc.x, wc.y, rPx, 0, Math.PI * 2);
        ctx.fill();
      });
    }

    /* 5. Clean Telemetry Callout Pins in Open Negative Space Around the Real Photo */
    var compact = cw < 560;
    ctx.font = (compact ? '500 9px ' : '500 10px ') + FONT_MONO;
    ctx.textBaseline = 'middle';

    function drawCallout(anchorNx, anchorNy, labelNx, labelNy, text, align, highlight) {
      var a = pt(b, anchorNx, anchorNy);
      var l = pt(b, labelNx, labelNy);
      var lx = clamp(l.x, 10, cw - 10);
      var ly = clamp(l.y, 12, ch - 12);
      ctx.strokeStyle = highlight ? 'rgba(225, 6, 0, 0.78)' : 'rgba(17, 18, 21, 0.36)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(lx, ly);
      ctx.stroke();

      ctx.fillStyle = highlight ? '#E10600' : '#111215';
      ctx.beginPath();
      ctx.arc(a.x, a.y, 2.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.textAlign = align;
      ctx.fillStyle = highlight ? '#E10600' : 'rgba(17, 18, 21, 0.78)';
      var textX = align === 'right' ? lx - 5 : (align === 'left' ? lx + 5 : lx);
      ctx.fillText(text, textX, ly);
    }

    drawCallout(
      0.26, 0.415,
      compact ? 0.16 : 0.21, compact ? 0.22 : 0.24,
      compact ? 'S-DUCT' : txt('S-DUCT · 前部导流通道', 'S-DUCT · FRONT FLOW'),
      compact ? 'left' : 'right',
      active
    );

    var wingBadge = compact
      ? (phys.isBraking ? 'AIR BRAKE' : (phys.regimeKey === 'LD' ? 'WING · LD' : (active ? 'WING · HD' : 'ACTIVE WING')))
      : (!active
        ? txt('主动尾翼 · 待命位', 'ACTIVE WING · STANDBY')
        : (phys.isBraking
          ? txt('空气刹车 · HD 全开制动', 'AIR BRAKE · MAX STALL')
          : (phys.regimeKey === 'LD'
            ? txt('主动尾翼 · LD 低风阻', 'ACTIVE WING · LD LOW DRAG')
            : txt('主动尾翼 · HD 高下压力 1,000 KG', 'ACTIVE WING · HD 1,000 KG'))));
    drawCallout(
      0.81, 0.295,
      compact ? 0.84 : 0.77, compact ? 0.14 : 0.11,
      wingBadge,
      compact ? 'right' : 'left',
      phys.isBraking || phys.regimeKey === 'LD'
    );

    var floorLabel = compact
      ? (active ? ('VENTURI · ' + phys.downforce.toLocaleString('en-US') + ' kg') : '4×48V VENTURI FLOOR')
      : (active
        ? (txt('三维文丘里底板 · 下压力 ', '3D VENTURI FLOOR · ') + phys.downforce.toLocaleString('en-US') + ' kg')
        : txt('三维文丘里底板 · 4×48V 主动悬架', '3D VENTURI FLOOR · 4×48V ACTIVE'));
    drawCallout(
      0.56, 0.64,
      0.54, 0.80,
      floorLabel,
      compact ? 'center' : 'left',
      active && phys.downforce >= 950
    );

    ctx.restore();
  }

  /* ------------------------------------------------------------------------
     Viewport-Gated Animation Loop
     ------------------------------------------------------------------------ */
  function stepState(dt, snap) {
    if (state.isBraking && state.speed > 0) {
      var decel = 96 + state.speed * 0.24;
      state.speed = Math.max(0, state.speed - decel * dt);
      if (state.speed < 0.25) state.speed = 0;
    }

    var phys = computePhysics(state.speed, state.mode, state.isBraking);
    var k = snap ? 1 : clamp(1 - Math.exp(-12 * dt), 0, 1);
    state.rideDrop = lerp(state.rideDrop, phys.rideDrop, k);
    state.pitchDeg = lerp(state.pitchDeg, phys.pitchDeg, k);

    if (phys.isBraking) {
      var ht = clamp(0.35 + (phys.speed / 220) * 0.65, 0.32, 1);
      state.brakeHeat = snap ? ht : Math.min(1, state.brakeHeat + dt * 2.5);
    } else {
      state.brakeHeat = snap ? 0 : Math.max(0, state.brakeHeat - dt * 0.65);
    }

    if (!snap) {
      state.flowPhase += (0.2 + (phys.speed / MAX_SPEED) * 1.6) * dt;
      if (state.discoveryActive) {
        state.discoveryElapsed += dt * 1000;
        if (state.discoveryElapsed >= DISCOVERY_MS) state.discoveryActive = false;
      }
    }

    syncDom(phys);
    return phys;
  }

  function renderStaticNow() {
    var phys = stepState(0.016, true);
    drawOverlay(phys);
  }

  function tick(ts) {
    if (!state.inView) { state.rafId = null; return; }
    if (prefersReduced && !state.isBraking) {
      state.rafId = null;
      renderStaticNow();
      return;
    }
    if (!state.lastTs) state.lastTs = ts;
    var dt = clamp((ts - state.lastTs) / 1000, 0.001, 0.05);
    state.lastTs = ts;

    var phys = stepState(dt, false);
    drawOverlay(phys);

    if (prefersReduced && state.isBraking && state.speed <= 0) {
      state.rafId = null;
      return;
    }
    state.rafId = requestAnimationFrame(tick);
  }

  function ensureLoop() {
    if (!state.inView) return;
    if (prefersReduced && !state.isBraking) { renderStaticNow(); return; }
    if (!state.rafId) {
      state.lastTs = 0;
      state.rafId = requestAnimationFrame(tick);
    }
  }

  function stopLoop() {
    if (state.rafId) {
      cancelAnimationFrame(state.rafId);
      state.rafId = null;
    }
    state.lastTs = 0;
  }

  function markInteracted() {
    state.userInteracted = true;
    state.discoveryActive = false;
  }

  emanBtns.forEach(function (btn) {
    btn.addEventListener('click', function () {
      markInteracted();
      var nextMode = btn.getAttribute('data-eman');
      if (nextMode !== 'hybrid' && nextMode !== 'performance' && nextMode !== 'qualify') return;
      state.mode = nextMode;
      emanBtns.forEach(function (b) { b.classList.toggle('is-active', b === btn); });
      var phys = computePhysics(state.speed, state.mode, state.isBraking);
      syncDom(phys);
      if (prefersReduced || !state.rafId) renderStaticNow();
    });
  });

  presetBtns.forEach(function (btn) {
    btn.addEventListener('click', function () {
      markInteracted();
      stopBraking();
      state.speed = clamp(Number(btn.getAttribute('data-speed')) || 0, 0, MAX_SPEED);
      var phys = computePhysics(state.speed, state.mode, state.isBraking);
      syncDom(phys);
      if (prefersReduced || !state.rafId) renderStaticNow();
    });
  });

  if (speedSlider) {
    speedSlider.addEventListener('input', function () {
      markInteracted();
      stopBraking();
      state.speed = clamp(Number(speedSlider.value) || 0, 0, MAX_SPEED);
      var phys = computePhysics(state.speed, state.mode, state.isBraking);
      syncDom(phys);
      if (prefersReduced || !state.rafId) renderStaticNow();
    });
  }

  function startBraking(e) {
    if (e && e.type === 'keydown' && e.key !== ' ' && e.key !== 'Enter') return;
    if (e && e.type === 'keydown') e.preventDefault();
    markInteracted();
    if (state.isBraking) return;
    state.isBraking = true;
    if (brakeBtn) brakeBtn.classList.add('is-pressed');
    var phys = computePhysics(state.speed, state.mode, state.isBraking);
    syncDom(phys);
    ensureLoop();
  }

  function stopBraking() {
    if (!state.isBraking) return;
    state.isBraking = false;
    if (brakeBtn) brakeBtn.classList.remove('is-pressed');
    var phys = computePhysics(state.speed, state.mode, state.isBraking);
    syncDom(phys);
    if (prefersReduced) renderStaticNow();
  }

  if (brakeBtn) {
    brakeBtn.addEventListener('pointerdown', startBraking);
    brakeBtn.addEventListener('mousedown', startBraking);
    brakeBtn.addEventListener('touchstart', startBraking, { passive: true });
    brakeBtn.addEventListener('keydown', startBraking);
    brakeBtn.addEventListener('keyup', stopBraking);
    brakeBtn.addEventListener('blur', stopBraking);
  }
  window.addEventListener('pointerup', stopBraking);
  window.addEventListener('pointercancel', stopBraking);
  window.addEventListener('mouseup', stopBraking);
  window.addEventListener('touchend', stopBraking);
  window.addEventListener('touchcancel', stopBraking);
  window.addEventListener('blur', stopBraking);

  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          state.inView = true;
          if (!state.hasEnteredOnce) {
            state.hasEnteredOnce = true;
            if (!prefersReduced && !state.userInteracted) {
              state.discoveryActive = true;
              state.discoveryElapsed = 0;
            }
          }
          ensureLoop();
        } else {
          state.inView = false;
          stopBraking();
          stopLoop();
        }
      });
    }, { threshold: 0.08 });
    io.observe(workbench);
  } else {
    state.inView = true;
    ensureLoop();
  }

  document.addEventListener('visibilitychange', function () {
    if (document.hidden) { stopBraking(); stopLoop(); }
    else if (state.inView) ensureLoop();
  });

  if (motionQuery && motionQuery.addEventListener) {
    motionQuery.addEventListener('change', function (e) {
      prefersReduced = e.matches;
      if (prefersReduced) { state.discoveryActive = false; stopLoop(); renderStaticNow(); }
      else if (state.inView) ensureLoop();
    });
  }

  window.addEventListener('resize', function () { if (!state.rafId) renderStaticNow(); }, { passive: true });
  if ('ResizeObserver' in window) {
    new ResizeObserver(function () { if (!state.rafId) renderStaticNow(); }).observe(canvas);
  }

  renderStaticNow();
})();
