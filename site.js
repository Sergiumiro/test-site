
const config = window.wedding;
for (const element of document.querySelectorAll('[data-copy]')) {
  const value = config[element.dataset.copy];
  if (typeof value === 'string') element.textContent = value;
}

function setLink(id, value, allowed) {
  if (!value) return;
  try {
    const url = new URL(value, location.href);
    if (!allowed.includes(url.protocol)) return;
    const link = document.getElementById(id);
    link.href = url.href;
    link.hidden = false;
  } catch {}
}
setLink('route-link', config.routeUrl, ['https:']);
setLink('contact-link', config.contactUrl, ['https:', 'tel:', 'mailto:']);

if (config.photos.length) {
  document.getElementById('gallery').hidden = false;
  const photos = config.photos.map(({src, alt}) => {
    const figure = document.createElement('figure');
    const photo = new Image();
    photo.className = 'real-photo';
    photo.alt = alt;
    photo.loading = 'lazy';
    photo.src = src;
    figure.append(photo);
    return figure;
  });
  document.getElementById('photos').replaceChildren(...photos);
  document.querySelector('.gallery-note').hidden = true;
}

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const compact = matchMedia('(max-width: 730px)');



const soundToggle = document.getElementById('sound-toggle');
const soundLabel = document.getElementById('sound-label');
const AudioContextClass = window.AudioContext || window.webkitAudioContext;
let audioContext;
let volume;
let scoreTimer;
let nextPhrase;
let musicPlaying = false;
let audioRequest = 0;

const score = [
  [[50, 57, 65, 69], [77, 76, 74, 69]],
  [[46, 53, 62, 65], [72, 74, 77, 74]],
  [[53, 60, 65, 69], [81, 79, 77, 72]],
  [[48, 55, 62, 64], [76, 74, 72, 67]],
  [[50, 57, 65, 69], [74, 77, 81, 84]],
  [[46, 53, 62, 65], [82, 81, 77, 74]],
  [[43, 50, 58, 62], [79, 77, 74, 70]],
  [[45, 52, 61, 64], [76, 73, 74, null]],
];
const beat = .68;
const phraseLength = score.length * beat * 4;

function pianoNote(midi, start, strength, duration) {
  const frequency = 440 * 2 ** ((midi - 69) / 12);
  for (const [multiple, weight, tail] of [[1, .68, 1], [2, .19, .7], [3, .072, .48], [4, .03, .28]]) {
    const partial = audioContext.createOscillator();
    const envelope = audioContext.createGain();
    partial.frequency.value = frequency * multiple * (1 + multiple * .00035);
    envelope.gain.setValueAtTime(.00001, start);
    envelope.gain.exponentialRampToValueAtTime(strength * weight, start + .017);
    envelope.gain.exponentialRampToValueAtTime(strength * weight * .32, start + .24);
    envelope.gain.exponentialRampToValueAtTime(.00001, start + duration * tail + .32);
    partial.connect(envelope).connect(volume);
    partial.start(start);
    partial.stop(start + duration * tail + .34);
  }
}

function scheduleMusic() {
  if (nextPhrase > audioContext.currentTime + 1.25) return;
  for (const [bar, [harmony, melody]] of score.entries()) {
    const start = nextPhrase + bar * beat * 4;
    [0, 1, 2, 3, 2, 1].forEach((note, index) => {
      pianoNote(harmony[note], start + index * beat * 2 / 3, index === 0 ? .052 : .033, 1.85);
    });
    melody.forEach((note, index) => {
      if (note !== null) pianoNote(note, start + [0, 1, 2.25, 3.1][index] * beat, .105 - index * .012, 1.7);
    });
  }
  nextPhrase += phraseLength;
}

function showMusicState() {
  soundToggle.setAttribute('aria-pressed', String(musicPlaying));
  soundLabel.textContent = musicPlaying ? 'Выключить музыку' : 'Включить музыку';
  soundToggle.title = soundLabel.textContent;
}

async function setMusic(enabled) {
  const request = ++audioRequest;
  if (enabled && !AudioContextClass) return;
  try {
    if (enabled) {
      if (!audioContext) {
        audioContext = new AudioContextClass();
        volume = audioContext.createGain();
        volume.gain.value = 0;
        const dry = audioContext.createGain();
        const delay = audioContext.createDelay(.32);
        const echo = audioContext.createGain();
        dry.gain.value = .83;
        delay.delayTime.value = .21;
        echo.gain.value = .17;
        volume.connect(dry).connect(audioContext.destination);
        volume.connect(delay).connect(echo).connect(audioContext.destination);
      }
      await audioContext.resume();
      if (request !== audioRequest || audioContext.state !== 'running') return;
      volume.gain.setTargetAtTime(.52, audioContext.currentTime, .24);
      if (!scoreTimer) {
        if (!nextPhrase) nextPhrase = audioContext.currentTime + .045;
        scheduleMusic();
        scoreTimer = setInterval(scheduleMusic, 350);
      }
    } else if (audioContext) {
      volume.gain.setTargetAtTime(0, audioContext.currentTime, .12);
      await audioContext.suspend();
      if (request !== audioRequest) return;
      clearInterval(scoreTimer);
      scoreTimer = undefined;
    }
    musicPlaying = enabled;
  } catch {
    if (request === audioRequest) musicPlaying = false;
  }
  showMusicState();
}

if (AudioContextClass) {
  soundToggle.hidden = false;
  soundToggle.addEventListener('click', () => { void setMusic(!musicPlaying); });
}

const pearlCover = document.getElementById('pearl-cover');
const invitationOpener = document.getElementById('open-invitation');
const invitation = document.getElementById('top');

if (!location.hash) {
  pearlCover.hidden = false;
  document.body.classList.add('invitation-closed');
  document.querySelectorAll('main, footer').forEach(element => { element.inert = true; });
  invitationOpener.focus({preventScroll: true});
}
document.querySelector('.envelope-art').addEventListener('click', () => invitationOpener.click());
let openingInvitation = false;
function finishOpening() {
  pearlCover.hidden = true;
  document.body.classList.remove('invitation-closed');
  document.querySelectorAll('main, footer').forEach(element => { element.inert = false; });
  invitation.focus({preventScroll: true});
  invitation.scrollIntoView({behavior: 'instant'});
}
invitationOpener.addEventListener('click', () => {
  if (openingInvitation) return;
  openingInvitation = true;
  void setMusic(true);
  if (reducedMotion.matches) {
    finishOpening();
    return;
  }
  pearlCover.classList.add('is-opening');
  invitation.classList.add('tarot-reveal');
  const fallback = setTimeout(finishOpening, 2100);
  pearlCover.addEventListener('animationend', event => {
    if (event.target !== pearlCover || event.animationName !== 'tarot-cover-out') return;
    clearTimeout(fallback);
    finishOpening();
  });
});
const moving = [...document.querySelectorAll('[data-shift]')].map(image => ({
  image, section: image.closest('section'), distance: Number(image.dataset.shift),
}));
let frame = 0;
function updateMovement() {
  frame = 0;
  const height = innerHeight;
  const factor = reducedMotion.matches ? 0 : compact.matches ? .34 : 1;
  const positions = moving.map(({section, distance}) => {
    const {top, height: size} = section.getBoundingClientRect();
    const progress = 1 - 2 * Math.min(1, Math.max(0, (top + size) / (height + size)));
    return (progress * distance * factor).toFixed(1) + 'px';
  });
  moving.forEach(({image}, index) => image.style.setProperty('--shift', positions[index]));
}
function scheduleMovement() {
  if (!frame) frame = requestAnimationFrame(updateMovement);
}
addEventListener('scroll', scheduleMovement, {passive: true});
addEventListener('resize', scheduleMovement, {passive: true});
reducedMotion.addEventListener('change', scheduleMovement);
scheduleMovement();

if ('IntersectionObserver' in window) {
  const reveal = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      reveal.unobserve(entry.target);
      if (reducedMotion.matches || entry.target.matches(':focus-within')) continue;
      const siblings = entry.target.parentElement.children;
      const order = Array.prototype.indexOf.call(siblings, entry.target);
      entry.target.style.setProperty('--reveal-delay', Math.min(order, 3) * 65 + 'ms');
      entry.target.classList.add('reveal-in');
      entry.target.addEventListener('animationend', () => entry.target.classList.remove('reveal-in'), {once:true});
    }
  }, {rootMargin:'0px 0px -6% 0px', threshold:.1});
  const revealTargets = document.querySelectorAll([
    '.section h2', '.section .eyebrow',
    '.facts > div', '.venue-copy > p:not(.eyebrow)', '.swatches li',
    '.photos figure', '.wishes-copy > p:not(.eyebrow)', '.closing .signature',
  ].join(', '));
  revealTargets.forEach(target => reveal.observe(target));
}

const form = document.getElementById('guest-form');
const fields = document.getElementById('guest-fields');
const send = document.getElementById('send');
const status = document.getElementById('form-status');
let replyMode = 'webhook';
let widget;
let token = '';
let pending = false;
let sent = false;
function updateSend() {
  send.disabled = (replyMode === 'webhook' && !token) || pending || sent;
}
function clearToken() {
  token = '';
  updateSend();
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  if ((replyMode === 'webhook' && !token) || pending || sent) return;
  const data = new FormData(form);
  if (replyMode === 'share') {
    const name = String(data.get('name')).trim();
    if (!name) { status.textContent = 'Укажите ваше имя.'; return; }
    const message = name + (data.get('attendance') === 'yes' ? ' — с радостью приду на свадьбу!' : ' — к сожалению, не смогу прийти на свадьбу.');
    const output = document.getElementById('reply-message');
    output.hidden = false;
    output.value = message;
    status.textContent = 'Перешлите этот текст Сергею или Юлии в вашем чате.';
    if (navigator.share) {
      try { await navigator.share({text: message}); } catch {}
    } else { output.focus(); output.select(); }
    return;
  }
  pending = true;
  updateSend();
  status.textContent = 'Отправляем ваш ответ…';
  try {
    const response = await fetch('/api/rsvp', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({name: data.get('name'), attendance: data.get('attendance'), token}),
    });
    const result = await response.json();
    if (!response.ok || result.accepted !== true) {
      status.textContent = result.message || 'Не удалось отправить ответ. Попробуйте ещё раз.';
      return;
    }
    sent = true;
    form.reset();
    fields.hidden = true;
    status.textContent = 'Спасибо! Мы получили ваш ответ.';
  } catch {
    status.textContent = 'Не удалось отправить ответ. Проверьте подключение и попробуйте ещё раз.';
  } finally {
    pending = false;
    clearToken();
    if (!sent && widget !== undefined) window.turnstile.reset(widget);
  }
});

async function initRsvp() {
  try {
    const response = await fetch('/api/rsvp/config');
    if (!response.ok) throw new Error();
    const {siteKey, mode} = await response.json();
    if (mode === 'local') {
      replyMode = 'local';
      fields.disabled = false;
      status.textContent = '';
      updateSend();
      return;
    }
    if (!siteKey) throw new Error();
    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    script.onerror = () => { status.textContent = 'Не удалось загрузить проверку. Обновите страницу.'; };
    script.onload = () => {
      try {
        window.turnstile.ready(() => {
          widget = window.turnstile.render('#captcha', {
            sitekey: siteKey,
            action: 'wedding_rsvp',
            size: 'flexible',
            language: 'ru',
            callback: value => { token = value; status.textContent = ''; updateSend(); },
            'expired-callback': clearToken,
            'error-callback': () => { clearToken(); status.textContent = 'Проверка не завершилась. Попробуйте ещё раз.'; },
          });
          fields.disabled = false;
        });
      } catch { status.textContent = 'Не удалось загрузить проверку. Обновите страницу.'; }
    };
    status.textContent = 'Загружаем проверку перед отправкой…';
    document.head.append(script);
  } catch {
    replyMode = 'share';
    fields.disabled = false;
    send.textContent = 'Подготовить ответ';
    status.textContent = 'Подготовьте сообщение и отправьте его молодожёнам в вашем чате.';
    updateSend();
  }
}
initRsvp();
