import { CHARACTERS, META_SHOP, RARITY, UPGRADES, FINAL_WAVE } from '../game/data.js';
import { DEFAULT_BINDS, keyName } from '../engine/input.js';
import { writeSave } from '../game/save.js';

const BIND_LABELS = { up: 'Move up', down: 'Move down', left: 'Move left', right: 'Move right', dash: 'Dash', nova: 'Nova', pause: 'Pause' };

const $ = (sel, root = document) => root.querySelector(sel);
const fmtTime = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

export class UI {
  constructor(game) {
    this.game = game;
    this.root = $('#ui');
    this.cursor = $('#cursor');
    this.screen = null;
    this.focus = 0;
    this.root.innerHTML = `
      <div id="hud" class="hidden">
        <div class="xpbar"><i></i><b class="lvl">LV 1</b></div>
        <div class="top-center">
          <div class="wave">WAVE <b>1</b></div>
          <div class="timer">0:30</div>
          <div class="bossbar hidden"><div class="bname"></div><div class="btrack"><i class="lag"></i><i class="fill"></i></div></div>
        </div>
        <div class="top-right">
          <div class="stat"><span>KILLS</span><b class="kills">0</b></div>
          <div class="stat"><span>SHARDS</span><b class="shards">0</b></div>
          <div class="stat"><span>TIME</span><b class="time">0:00</b></div>
        </div>
        <div class="combo hidden"><b>0</b><span>COMBO</span><i></i></div>
        <div class="bottom-left">
          <div class="hp"><div class="hpfill"><i class="lag"></i><i class="fill"></i></div><span class="hptext">100 / 100</span></div>
          <div class="abilities">
            <div class="ab dash"><svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="17"/><circle class="cd" cx="20" cy="20" r="17"/></svg><em>⟿</em><small>SPACE</small><b class="charges"></b></div>
            <div class="ab nova"><svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="17"/><circle class="cd" cx="20" cy="20" r="17"/></svg><em>❂</em><small>RMB</small></div>
          </div>
        </div>
        <div class="owned"></div>
        <div class="banner hidden"><h1></h1><p></p></div>
        <div class="toasts"></div>
      </div>
      <div id="screen"></div>
      <div id="flash"></div>
    `;
    this.hud = $('#hud');
    this.screenEl = $('#screen');
    this.els = {
      xp: $('.xpbar i'), lvl: $('.xpbar .lvl'), wave: $('.wave b'), timer: $('.timer'),
      kills: $('.kills'), shards: $('.shards'), time: $('.time'),
      hpLag: $('.hpfill .lag'), hpFill: $('.hpfill .fill'), hpText: $('.hptext'),
      dashCd: $('.ab.dash .cd'), novaCd: $('.ab.nova .cd'), charges: $('.ab.dash .charges'),
      dashAb: $('.ab.dash'), novaAb: $('.ab.nova'), dashKey: $('.ab.dash small'),
      combo: $('.combo'), comboN: $('.combo b'), comboBar: $('.combo i'),
      boss: $('.bossbar'), bossName: $('.bname'), bossFill: $('.btrack .fill'), bossLag: $('.btrack .lag'),
      banner: $('.banner'), owned: $('.owned'), toasts: $('.toasts'), flash: $('#flash'),
    };
    this.hpLag = 1; this.bossLagV = 1;
    this.ownedKey = '';

    addEventListener('mousemove', (e) => { this.cursor.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`; });
    this.root.addEventListener('mouseover', (e) => {
      const b = e.target.closest('[data-act]');
      if (b && !b.classList.contains('disabled') && b !== this.lastHover) { this.lastHover = b; this.game.audio.play('hover', { vol: 0.4 }); }
    });
    this.root.addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]');
      if (!b || b.classList.contains('disabled')) return;
      this.game.audio.resume();
      this.game.audio.play('select', { vol: 0.6 });
      this.act(b.dataset.act, b.dataset.arg);
    });
  }

  setCursor(mode) { this.cursor.className = mode; }

  // ------------------------------------------------------------- screens
  show(name) {
    const g = this.game;
    this.screen = name;
    this.focus = 0;
    const s = g.save;
    let html = '';
    switch (name) {
      case 'title': html = `
        <div class="panel title-screen">
          <div class="logo" data-text="NEON RIFT">NEON RIFT</div>
          <div class="tag">an arena roguelite</div>
          <div class="menu">
            <button data-act="play" class="btn primary">PLAY</button>
            <button data-act="shop" class="btn">UPGRADES <span class="pill">◆ ${s.shards}</span></button>
            <button data-act="settings" class="btn">SETTINGS</button>
            <button data-act="quit" class="btn ghost">QUIT</button>
          </div>
          <div class="records">
            <span>BEST WAVE <b>${s.best.wave}</b></span><span>MOST KILLS <b>${s.best.kills}</b></span><span>RIFTS SEALED <b>${s.best.wins}</b></span>
          </div>
          <div class="controls">
            <span><kbd>${['up', 'left', 'down', 'right'].map((k) => keyName(s.keys[k])).join('')}</kbd> move</span><span><kbd>MOUSE</kbd> aim</span><span><kbd>${keyName(s.keys.dash)}</kbd> dash</span><span><kbd>RMB</kbd>/<kbd>${keyName(s.keys.nova)}</kbd> nova</span><span><kbd>ESC</kbd> pause</span><span>🎮 gamepad ready</span>
          </div>
        </div>`; break;

      case 'select': html = `
        <div class="panel">
          <h2>CHOOSE YOUR DRIFTER</h2>
          <div class="chars">
            ${Object.entries(CHARACTERS).map(([id, c]) => {
              const owned = s.unlocked[id];
              const hex = '#' + c.color.toString(16).padStart(6, '0');
              return `<div class="char ${owned ? '' : 'locked'}" style="--c:${hex}">
                <div class="char-art"><div class="gem"></div></div>
                <h3>${c.name}</h3><div class="sub">${c.title}</div>
                <p>${c.desc}</p>
                <div class="cstats"><span>HP <b>${c.stats.maxHp}</b></span><span>SPD <b>${c.stats.speed}</b></span><span>${c.weapon === 'scatter' ? 'SCATTER' : 'BLASTER'}</span></div>
                ${owned
                  ? `<button class="btn primary" data-act="start" data-arg="${id}">DROP IN</button>`
                  : `<button class="btn ${s.shards >= c.cost ? '' : 'disabled'}" data-act="unlock" data-arg="${id}">UNLOCK ◆ ${c.cost}</button>`}
              </div>`;
            }).join('')}
          </div>
          <div class="row"><button class="btn ghost" data-act="title">BACK</button><span class="pill big">◆ ${s.shards}</span></div>
        </div>`; break;

      case 'shop': html = `
        <div class="panel">
          <h2>RIFT UPGRADES</h2>
          <div class="sub center">Permanent. Paid in shards earned from runs.</div>
          <div class="shop">
            ${Object.entries(META_SHOP).map(([id, it]) => {
              const lv = s.shop[id] || 0;
              const maxed = lv >= it.max;
              const cost = it.base + it.step * lv;
              return `<div class="shop-item">
                <div class="icon">${it.icon}</div>
                <div class="info"><h4>${it.name}</h4><p>${it.desc}</p>
                  <div class="pips">${Array.from({ length: it.max }, (_, i) => `<i class="${i < lv ? 'on' : ''}"></i>`).join('')}</div></div>
                <button class="btn small ${maxed || s.shards < cost ? 'disabled' : ''}" data-act="buy" data-arg="${id}">${maxed ? 'MAX' : '◆ ' + cost}</button>
              </div>`;
            }).join('')}
          </div>
          <div class="row"><button class="btn ghost" data-act="title">BACK</button><span class="pill big">◆ ${s.shards}</span></div>
        </div>`; break;

      case 'settings': {
        const st = s.settings;
        const slider = (k, label) => `<label class="set"><span>${label}</span><input type="range" min="0" max="1" step="0.05" value="${st[k]}" data-set="${k}"><b>${Math.round(st[k] * 100)}</b></label>`;
        const toggle = (k, label) => `<button class="set toggle" data-act="toggle" data-arg="${k}"><span>${label}</span><b class="${st[k] ? 'on' : ''}">${st[k] ? 'ON' : 'OFF'}</b></button>`;
        html = `
        <div class="panel narrow">
          <h2>SETTINGS</h2>
          ${slider('master', 'Master volume')}${slider('music', 'Music')}${slider('sfx', 'Effects')}${slider('shake', 'Screen shake')}
          ${toggle('autofire', 'Auto-fire')}${toggle('damageNumbers', 'Damage numbers')}${toggle('fullscreen', 'Fullscreen')}
          <button class="set toggle" data-act="controls"><span>Controls</span><b class="on">›</b></button>
          <div class="row"><button class="btn ghost" data-act="${this.settingsBack || 'title'}">BACK</button></div>
        </div>`; break;
      }

      case 'controls': html = `
        <div class="panel narrow">
          <h2>CONTROLS</h2>
          <div class="sub center">Click an action, then press the new key. ESC cancels.</div>
          ${Object.keys(BIND_LABELS).map((k) => `<button class="set toggle bind" data-act="bind" data-arg="${k}"><span>${BIND_LABELS[k]}</span><b class="on">${keyName(s.keys[k])}</b></button>`).join('')}
          <div class="row"><button class="btn ghost" data-act="settings-back">BACK</button><button class="btn" data-act="reset-keys">RESET</button></div>
        </div>`; break;

      case 'levelup': html = this.levelUpHTML(); break;

      case 'pause': html = `
        <div class="panel narrow">
          <h2>PAUSED</h2>
          <div class="menu">
            <button class="btn primary" data-act="resume">RESUME</button>
            <button class="btn" data-act="settings-pause">SETTINGS</button>
            <button class="btn ghost" data-act="abandon">ABANDON RUN</button>
          </div>
          ${this.buildHTML()}
        </div>`; break;

      case 'gameover':
      case 'victory': {
        const r = g.result;
        const win = name === 'victory';
        html = `
        <div class="panel end ${win ? 'win' : ''}">
          <div class="logo small" data-text="${win ? 'RIFT SEALED' : 'RIFT CLOSED'}">${win ? 'RIFT SEALED' : 'RIFT CLOSED'}</div>
          <div class="sub center">${win ? 'The Heart is silent. For now.' : `You fell on wave ${r.wave}.`}${r.newBest ? ' <b class="gold">NEW BEST</b>' : ''}</div>
          <div class="results">
            <div><span>WAVE</span><b>${r.wave}</b></div>
            <div><span>TIME</span><b>${fmtTime(r.time)}</b></div>
            <div><span>KILLS</span><b>${r.kills}</b></div>
            <div><span>LEVEL</span><b>${r.level}</b></div>
            <div><span>BEST COMBO</span><b>${r.bestCombo}</b></div>
            <div><span>DAMAGE</span><b>${Math.round(r.damage).toLocaleString()}</b></div>
          </div>
          <div class="earned">+ ◆ <b>${r.earned}</b> shards</div>
          ${this.buildHTML()}
          <div class="menu row">
            ${win ? '<button class="btn primary" data-act="endless">ENDLESS MODE</button>' : '<button class="btn primary" data-act="retry">RUN IT BACK</button>'}
            <button class="btn" data-act="shop">UPGRADES</button>
            <button class="btn ghost" data-act="title">MENU</button>
          </div>
        </div>`; break;
      }
      default: html = '';
    }
    this.screenEl.innerHTML = html;
    this.screenEl.className = name ? 'on ' + name : '';
    this.screenEl.querySelectorAll('input[type=range]').forEach((el) => {
      el.addEventListener('input', () => {
        const k = el.dataset.set;
        s.settings[k] = parseFloat(el.value);
        el.nextElementSibling.textContent = Math.round(s.settings[k] * 100);
        g.applySettings();
      });
    });
    this.updateFocus();
  }

  hide() { this.screen = null; this.screenEl.innerHTML = ''; this.screenEl.className = ''; }

  buildHTML() {
    const lv = this.game.player.levels;
    const ids = Object.keys(lv).filter((k) => lv[k] > 0 && UPGRADES[k]);
    if (!ids.length) return '';
    return `<div class="build">${ids.map((k) => `<span class="r-${UPGRADES[k].rarity}" title="${UPGRADES[k].name}"><i>${UPGRADES[k].icon}</i>${UPGRADES[k].max > 1 ? lv[k] : ''}</span>`).join('')}</div>`;
  }

  levelUpHTML() {
    const g = this.game;
    const choices = g.levelChoices;
    return `
      <div class="levelup">
        <h2 class="lu-title">LEVEL UP <span>${g.level}</span></h2>
        <div class="cards">
          ${choices.map((id, i) => {
            const u = UPGRADES[id];
            const lv = g.player.levels[id] || 0;
            const rar = RARITY[u.rarity];
            return `<div class="card r-${u.rarity}" data-act="pick" data-arg="${id}" style="--rc:${rar.color}; animation-delay:${i * 70}ms">
              <div class="rar">${rar.label}</div>
              <div class="cicon">${u.icon}</div>
              <h3>${u.name}</h3>
              <div class="lvl">${lv === 0 ? (u.cat === 'weapon' ? 'NEW WEAPON' : u.cat === 'legend' ? 'LEGENDARY' : 'NEW') : `LV ${lv} → ${lv + 1}`}</div>
              <p>${u.text(lv)}</p>
              <kbd>${i + 1}</kbd>
            </div>`;
          }).join('')}
        </div>
        <button class="btn small ${g.rerolls > 0 ? '' : 'disabled'}" data-act="reroll">↻ REROLL (${g.rerolls}) <kbd>R</kbd></button>
      </div>`;
  }

  act(a, arg) {
    const g = this.game;
    switch (a) {
      case 'play': g.audio.init(); this.show('select'); break;
      case 'shop': this.show('shop'); break;
      case 'settings': this.settingsBack = 'title'; this.show('settings'); break;
      case 'settings-pause': this.settingsBack = 'pause'; this.show('settings'); break;
      case 'pause': this.show('pause'); break;
      case 'controls': this.show('controls'); break;
      case 'settings-back': this.cancelBind(); this.show('settings'); break;
      case 'bind': this.startBind(arg); break;
      case 'reset-keys': this.cancelBind(); Object.assign(g.save.keys, DEFAULT_BINDS); writeSave(g.save); this.show('controls'); break;
      case 'title': g.toMenu(); break;
      case 'quit': if (window.desktop) window.desktop.quit(); else window.close(); break;
      case 'start': g.startRun(arg); break;
      case 'retry': g.startRun(g.player.charId); break;
      case 'unlock': g.unlock(arg); break;
      case 'buy': g.buy(arg); break;
      case 'toggle': g.save.settings[arg] = !g.save.settings[arg]; g.applySettings(); this.show('settings'); break;
      case 'pick': g.pickUpgrade(arg); break;
      case 'reroll': g.reroll(); break;
      case 'resume': g.resume(); break;
      case 'abandon': g.onPlayerDeath(true); break;
      case 'endless': g.continueEndless(); break;
      default: break;
    }
  }

  // waits for the next key press and assigns it to `action`; a key already used elsewhere swaps over
  startBind(action) {
    const g = this.game, keys = g.save.keys;
    this.cancelBind();
    const el = this.screenEl.querySelector(`[data-act="bind"][data-arg="${action}"] b`);
    if (el) { el.textContent = 'PRESS A KEY…'; el.parentElement.classList.add('waiting'); }
    g.input.capture = (code) => {
      if (code !== 'Escape') {
        const other = Object.keys(keys).find((k) => k !== action && keys[k] === code);
        if (other) keys[other] = keys[action];
        keys[action] = code;
        writeSave(g.save);
      }
      g.input.pressed.clear();
      if (this.screen === 'controls') this.show('controls');
    };
  }

  cancelBind() { this.game.input.capture = null; }

  // keyboard / gamepad menu navigation
  navigate(input) {
    if (!this.screen) return;
    if (input.capture) return;
    const items = [...this.screenEl.querySelectorAll('[data-act]:not(.disabled), input[type=range]')];
    if (!items.length) return;
    const prev = input.any('ArrowUp', 'ArrowLeft', 'PadUp', 'PadLeft') && !(this.screen === 'levelup' && false);
    const next = input.any('ArrowDown', 'ArrowRight', 'PadDown', 'PadRight', 'Tab');
    if (prev) { this.focus = (this.focus - 1 + items.length) % items.length; this.updateFocus(); this.game.audio.play('hover', { vol: 0.4 }); }
    if (next) { this.focus = (this.focus + 1) % items.length; this.updateFocus(); this.game.audio.play('hover', { vol: 0.4 }); }
    if (input.any('Enter', 'PadA')) {
      const el = items[this.focus];
      if (el && el.dataset.act) { this.game.audio.play('select', { vol: 0.6 }); this.act(el.dataset.act, el.dataset.arg); }
    }
    if (this.screen === 'levelup') {
      ['Digit1', 'Digit2', 'Digit3', 'Digit4'].forEach((k, i) => {
        if (input.hit(k) && this.game.levelChoices[i]) this.act('pick', this.game.levelChoices[i]);
      });
      if (input.any('KeyR', 'PadY')) this.act('reroll');
    }
    if (input.any('Escape', 'PadB')) {
      if (this.screen === 'controls') this.act('settings-back');
      else if (this.screen === 'settings') this.act(this.settingsBack || 'title');
      else if (['select', 'shop'].includes(this.screen)) this.act('title');
    }
  }

  updateFocus() {
    const items = [...this.screenEl.querySelectorAll('[data-act]:not(.disabled), input[type=range]')];
    items.forEach((el, i) => el.classList.toggle('focus', i === this.focus && this.game.input.usingPad));
  }

  // ------------------------------------------------------------- HUD
  showHud(on) { this.hud.classList.toggle('hidden', !on); }

  banner(title, sub, boss = false) {
    const b = this.els.banner;
    b.querySelector('h1').textContent = title;
    b.querySelector('p').textContent = sub || '';
    b.classList.remove('hidden', 'go', 'boss');
    void b.offsetWidth;
    b.classList.add('go');
    if (boss) b.classList.add('boss');
    clearTimeout(this.bannerT);
    this.bannerT = setTimeout(() => b.classList.add('hidden'), 2600);
  }

  toast(text, color = '#fff') {
    const t = document.createElement('div');
    t.className = 'toast';
    t.style.color = color;
    t.textContent = text;
    this.els.toasts.appendChild(t);
    setTimeout(() => t.remove(), 2200);
  }

  flash(color = 'rgba(255,255,255,0.5)') {
    const f = this.els.flash;
    f.style.background = color;
    f.classList.remove('go'); void f.offsetWidth; f.classList.add('go');
  }

  bossBar(boss) {
    this.boss = boss;
    this.els.boss.classList.toggle('hidden', !boss);
    if (boss) { this.els.bossName.textContent = boss.name; this.bossLagV = 1; }
  }

  update(dt) {
    const g = this.game, p = g.player, s = p.stats, e = this.els, d = g.director;
    const hpF = Math.max(0, p.hp / s.maxHp);
    this.hpLag += (hpF - this.hpLag) * Math.min(1, dt * (hpF < this.hpLag ? 2.5 : 10));
    e.hpFill.style.transform = `scaleX(${hpF})`;
    e.hpLag.style.transform = `scaleX(${this.hpLag})`;
    e.hpText.textContent = `${Math.ceil(p.hp)} / ${s.maxHp}`;
    this.hud.classList.toggle('lowhp', hpF < 0.3);
    e.xp.style.transform = `scaleX(${Math.min(1, g.xp / g.xpNeed)})`;
    e.lvl.textContent = `LV ${g.level}`;
    e.wave.textContent = d.wave + (d.wave > FINAL_WAVE ? '' : ` / ${FINAL_WAVE}`);
    const tl = d.timeLeft;
    e.timer.textContent = tl == null ? 'BOSS' : fmtTime(Math.ceil(tl));
    e.timer.classList.toggle('boss', tl == null);
    e.kills.textContent = g.stats.kills;
    e.shards.textContent = g.stats.shards;
    e.time.textContent = fmtTime(g.stats.time);
    const C = 106.8;
    const dashK = p.dashCharges >= s.dashCharges ? 1 : p.dashRecharge / s.dashCd;
    e.dashCd.style.strokeDashoffset = C * (1 - dashK);
    e.dashAb.classList.toggle('ready', p.dashCharges > 0);
    e.charges.textContent = s.dashCharges > 1 ? p.dashCharges : '';
    const dashKey = keyName(g.save.keys.dash);
    if (e.dashKey.textContent !== dashKey) e.dashKey.textContent = dashKey;
    const novaK = 1 - p.novaT / s.novaCd;
    e.novaCd.style.strokeDashoffset = C * (1 - novaK);
    e.novaAb.classList.toggle('ready', p.novaT <= 0);

    const c = g.combo;
    e.combo.classList.toggle('hidden', c.count < 5);
    if (c.count >= 5) {
      e.comboN.textContent = c.count;
      e.comboBar.style.transform = `scaleX(${c.timer / c.max})`;
      e.combo.style.setProperty('--heat', Math.min(1, c.count / 150));
    }

    if (this.boss) {
      const f = this.boss.hpFrac;
      this.bossLagV += (f - this.bossLagV) * Math.min(1, dt * 3);
      e.bossFill.style.transform = `scaleX(${f})`;
      e.bossLag.style.transform = `scaleX(${this.bossLagV})`;
    }

    const key = JSON.stringify(p.levels);
    if (key !== this.ownedKey) { this.ownedKey = key; e.owned.innerHTML = this.buildHTML(); }
  }
}
