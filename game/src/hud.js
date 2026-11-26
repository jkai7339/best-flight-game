// Sky Courier — the HUD: altitude, speed and heading, and the mission.
// One job: draw the instruments and the mission panels from the flight state,
// and own the menu / pause / end overlays the pilot clicks through.

import { headingDeg, radToDeg, clamp } from './rng.js';
import { formatClock, missionObjectiveText } from './missions.js';
import { heightAt } from './terrain.js';

function el(id) {
  return document.getElementById(id);
}

export function createHUD() {
  const hud = {
    attitudeCtx: el('attitude-canvas').getContext('2d'),
    compassCtx: el('compass-canvas').getContext('2d'),
    speedCtx: el('speed-canvas').getContext('2d'),
    altCtx: el('alt-canvas').getContext('2d'),
    _logCount: 0,

    showOnly(ids) {
      for (const id of ['hud', 'menu-screen', 'end-screen', 'pause-screen']) {
        el(id).classList.toggle('hidden', !ids.includes(id));
      }
    },

    log(text) {
      const feed = el('message-feed');
      const div = document.createElement('div');
      div.className = 'feed-line';
      div.textContent = text;
      feed.prepend(div);
      while (feed.children.length > 5) feed.removeChild(feed.lastChild);
      this._logCount++;
    },

    // --- Instruments --------------------------------------------------------
    drawAttitude(state) {
      const g = this.attitudeCtx;
      const w = 200;
      const h = 200;
      const cx = w / 2;
      const cy = h / 2;
      const r = 88;
      g.clearRect(0, 0, w, h);
      g.save();
      g.beginPath();
      g.arc(cx, cy, r, 0, Math.PI * 2);
      g.clip();
      g.translate(cx, cy);
      g.rotate(-state.roll);
      g.translate(0, state.pitch * 170);
      g.fillStyle = '#3f7ec2';
      g.fillRect(-r, -r * 2, r * 2, r * 2);
      g.fillStyle = '#7a5a34';
      g.fillRect(-r, 0, r * 2, r * 2);
      // Pitch ladder lines.
      g.strokeStyle = 'rgba(255,255,255,0.7)';
      g.lineWidth = 2;
      for (const deg of [-20, -10, 10, 20]) {
        const y = (-deg * Math.PI) / 180 * 170;
        g.beginPath();
        g.moveTo(-34, y);
        g.lineTo(34, y);
        g.stroke();
      }
      g.restore();
      g.beginPath();
      g.arc(cx, cy, r, 0, Math.PI * 2);
      g.lineWidth = 4;
      g.strokeStyle = '#dfe8f0';
      g.stroke();
      // Fixed aircraft symbol.
      g.strokeStyle = '#ffd34d';
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(cx - 34, cy);
      g.lineTo(cx + 34, cy);
      g.moveTo(cx, cy);
      g.lineTo(cx, cy + 10);
      g.stroke();
      // Bank pointer.
      g.save();
      g.translate(cx, cy);
      g.rotate(state.roll);
      g.fillStyle = '#ffd34d';
      g.beginPath();
      g.moveTo(0, -r + 4);
      g.lineTo(-7, -r + 16);
      g.lineTo(7, -r + 16);
      g.closePath();
      g.fill();
      g.restore();
      // Vertical speed under the ball.
      const vs = state.vspeed;
      g.fillStyle = vs < -6 ? '#ff6a55' : '#dfe8f0';
      g.font = 'bold 17px monospace';
      g.textAlign = 'center';
      g.fillText(`V/S ${vs >= 0 ? '+' : ''}${vs.toFixed(0)} m/s`, cx, h - 6);
    },

    drawCompass(state) {
      const g = this.compassCtx;
      const w = 460;
      const h = 44;
      g.clearRect(0, 0, w, h);
      const heading = headingDeg(state.heading);
      const pxPerDeg = 4;
      g.font = 'bold 16px monospace';
      g.textAlign = 'center';
      const cardinals = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' };
      for (let d = -60; d <= 60; d += 5) {
        const deg = Math.round(((heading + d) % 360 + 360) % 360);
        const x = w / 2 + d * pxPerDeg;
        const major = deg % 30 === 0;
        g.strokeStyle = major ? '#e8f0f8' : 'rgba(232,240,248,0.45)';
        g.lineWidth = major ? 2 : 1;
        g.beginPath();
        g.moveTo(x, 8);
        g.lineTo(x, major ? 22 : 16);
        g.stroke();
        if (major) {
          g.fillStyle = '#e8f0f8';
          const label = cardinals[deg] ?? String(deg).padStart(3, '0');
          g.fillText(label, x, 40);
        }
      }
      // Centre lubber line.
      g.fillStyle = '#ffd34d';
      g.beginPath();
      g.moveTo(w / 2 - 7, 0);
      g.lineTo(w / 2 + 7, 0);
      g.lineTo(w / 2, 9);
      g.closePath();
      g.fill();
    },

    drawTape(g, value, unit, majorStep, minorStep, format, warn) {
      const w = 96;
      const h = 280;
      g.clearRect(0, 0, w, h);
      const cy = h / 2;
      const pxPerUnit = 2.4;
      g.font = 'bold 15px monospace';
      g.textAlign = 'left';
      const start = Math.floor((value - h / 2 / pxPerUnit) / minorStep) * minorStep;
      const end = value + h / 2 / pxPerUnit;
      for (let v = start; v <= end; v += minorStep) {
        const y = cy - (v - value) * pxPerUnit;
        const major = Math.abs(v % majorStep) < 0.001;
        g.strokeStyle = major ? '#e8f0f8' : 'rgba(232,240,248,0.4)';
        g.lineWidth = major ? 2 : 1;
        g.beginPath();
        g.moveTo(w - 26, y);
        g.lineTo(w - 12, y);
        g.stroke();
        if (major) {
          g.fillStyle = '#e8f0f8';
          g.fillText(format(v), 4, y + 5);
        }
      }
      // Centre readout box.
      g.fillStyle = warn ? '#b03a2a' : '#16222e';
      g.fillRect(0, cy - 18, w, 36);
      g.strokeStyle = '#ffd34d';
      g.lineWidth = 2;
      g.strokeRect(0, cy - 18, w, 36);
      g.fillStyle = '#ffd34d';
      g.font = 'bold 19px monospace';
      g.textAlign = 'center';
      g.fillText(format(value), w / 2, cy + 7);
      g.fillStyle = '#9fb2c4';
      g.font = '13px monospace';
      g.fillText(unit, w / 2, h - 10);
    },

    drawSpeedTape(state) {
      const knots = state.speed * 1.944;
      this.drawTape(this.speedCtx, knots, 'KNOTS', 20, 5, (v) => String(Math.round(v)), state.stalled);
    },

    drawAltTape(state) {
      const agl = state.pos.y - heightAt(state.pos.x, state.pos.z);
      this.drawTape(this.altCtx, state.pos.y, `AGL ${Math.round(agl)} m`, 100, 20, (v) => String(Math.round(v)), agl < 60 && state.vspeed < -4);
    },

    // --- Frame update -------------------------------------------------------
    update(state, mission, cameraMode, nowSec) {
      this.drawAttitude(state);
      this.drawCompass(state);
      this.drawSpeedTape(state);
      this.drawAltTape(state);

      el('hud-mission').textContent = mission.def.name;
      el('hud-objective').textContent = missionObjectiveText(mission);
      el('hud-timer').textContent = formatClock(mission.timeLeft);
      el('hud-timer').classList.toggle('urgent', mission.timeLeft < 60);
      el('hud-score').textContent = String(mission.score);
      el('hud-camera').textContent = cameraMode === 'cockpit' ? 'COCKPIT' : 'CHASE';

      const fuelPct = Math.round(state.fuel);
      el('fuel-fill').style.width = `${fuelPct}%`;
      el('fuel-fill').classList.toggle('low', fuelPct < 20);
      el('fuel-text').textContent = `${fuelPct}%`;
      const dmgPct = Math.round(state.damage);
      el('damage-fill').style.width = `${dmgPct}%`;
      el('damage-text').textContent = `${dmgPct}%`;

      const thrPct = Math.round(state.throttle * 100);
      el('throttle-fill').style.height = `${thrPct}%`;
      el('throttle-text').textContent = `${thrPct}%`;
      el('lamp-gear').classList.toggle('on', state.gearDown);
      el('lamp-flaps').classList.toggle('on', state.flapAmount > 0.4);
      el('lamp-stall').classList.toggle('on', state.stalled);
      el('lamp-fuel').classList.toggle('on', state.fuel < 20);

      // Warnings.
      const warnings = [];
      if (state.stalled) warnings.push('STALL');
      const agl = state.pos.y - heightAt(state.pos.x, state.pos.z);
      if (agl < 80 && state.vspeed < -8 && !state.onGround) warnings.push('PULL UP');
      if (state.fuel < 20 && state.fuel > 0) warnings.push('LOW FUEL');
      if (state.fuel <= 0) warnings.push('FUEL EMPTY');
      if (state.damage > 70) warnings.push('AIRFRAME DAMAGE');
      if (mission.id !== 'landing' && mission.gatesPassed >= 4 && !state.gearDown && agl < 150) {
        warnings.push('GEAR UP — LANDING');
      }
      const warnEl = el('hud-warnings');
      warnEl.textContent = warnings.join('  ·  ');
      warnEl.classList.toggle('hidden', warnings.length === 0);
      warnEl.classList.toggle('blink', nowSec % 1 < 0.5);

      // The crosshair doubles as a stall cue.
      el('crosshair').classList.toggle('stall', state.stalled);
    },

    // --- Overlays -----------------------------------------------------------
    showMenu(bestScores, onStart) {
      this.showOnly(['menu-screen']);
      const cards = document.querySelectorAll('.mission-card');
      cards.forEach((card) => {
        const id = card.dataset.mission;
        const best = bestScores[id];
        card.querySelector('.mission-best').textContent = best ? `Best: ${best}` : 'Not flown yet';
        card.onclick = () => onStart(id);
      });
    },

    showEnd(mission) {
      this.showOnly(['end-screen']);
      el('end-title').textContent = mission.endTitle;
      el('end-reason').textContent = mission.endReason;
      el('end-score').textContent = String(mission.score);
      const rows = mission.log.slice(-6).reverse();
      el('end-log').innerHTML = rows.map((r) => `<div>${r}</div>`).join('');
    },

    showPause(onResume, onMenu) {
      this.showOnly(['pause-screen']);
      el('pause-resume').onclick = onResume;
      el('pause-menu').onclick = onMenu;
    },
  };
  return hud;
}
