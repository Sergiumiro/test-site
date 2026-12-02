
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
const routeLink = document.getElementById('route-link');
const mobileMaps = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const route = new URL(routeLink.href);
if (mobileMaps && route.hostname === 'yandex.ru' && route.searchParams.has('rtext')) {
  routeLink.href = 'yandexmaps://maps.yandex.ru/' + route.search;
  routeLink.removeAttribute('target');
}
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

const AudioContextClass = window.AudioContext || window.webkitAudioContext;
let audioContext;
let volume;
let scoreTimer;
let nextPhrase;
let musicPlaying = false;
let audioRequest = 0;

// Eight-bar lounge swing in F, with rootless piano voicings and a walking bass.
const score = [
  {chord:[57,62,64,67], bass:[41,45,48,46], lead:[72,69,67,65]},
  {chord:[55,58,62,65], bass:[43,46,50,49], lead:[67,69,70,null]},
  {chord:[58,62,64,69], bass:[48,43,46,40], lead:[74,72,69,67]},
  {chord:[57,60,62,65], bass:[41,45,48,49], lead:[69,null,67,65]},
  {chord:[57,60,64,67], bass:[50,45,48,44], lead:[72,76,74,null]},
  {chord:[55,59,64,65], bass:[43,47,50,49], lead:[71,69,67,65]},
  {chord:[55,58,62,65], bass:[43,46,50,47], lead:[70,74,72,69]},
  {chord:[58,61,64,69], bass:[48,43,46,40], lead:[67,69,67,null]},
];
const beat = 60 / 88;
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
  for (const [bar, {chord, bass, lead}] of score.entries()) {
    const start = nextPhrase + bar * beat * 4;
    bass.forEach((note,i) => {
      const t = start + i * beat;
      const string = audioContext.createOscillator();
      const gain = audioContext.createGain();
      string.type = 'triangle';
      string.frequency.value = 440 * 2 ** ((note - 69) / 12);
      gain.gain.setValueAtTime(.0001,t);
      gain.gain.exponentialRampToValueAtTime(.13,t+.012);
      gain.gain.exponentialRampToValueAtTime(.0001,t+beat*.88);
      string.connect(gain).connect(volume);
      string.start(t);
      string.stop(t+beat*.90);
    });
    const accents = bar % 2 ? [2/3, 2.5] : [1, 2+2/3];
    for (const accent of accents) {
      chord.forEach((note,i) => pianoNote(note,start+accent*beat+i*.009,.046,.33));
    }
    const phrasing = bar % 2 ? [0, 1+2/3, 2, 3+2/3] : [2/3, 1, 2, 2+2/3];
    lead.forEach((note,i) => {
      if (note !== null) pianoNote(note,start+phrasing[i]*beat,.092,[.46,.38,.55,.31][i]);
    });
  }
  nextPhrase += phraseLength;
}

function showMusicState() {
  soundToggle.setAttribute('aria-pressed', String(musicPlaying));
  soundToggle.title = musicPlaying ? 'Выключить музыку' : 'Включить музыку';

}

function stopMusic() {
  ++audioRequest;
  clearInterval(scoreTimer);
  scoreTimer = undefined;
  nextPhrase = 0;
  musicPlaying = false;
  if (audioContext) {
    volume.gain.cancelScheduledValues(audioContext.currentTime);
    volume.gain.setValueAtTime(0, audioContext.currentTime);
    volume.disconnect();
    const previous = audioContext;
    audioContext = undefined;
    volume = undefined;
    void previous.close().catch(() => {});
  }
  showMusicState();
}

async function setMusic(enabled) {
  if (!enabled) { stopMusic(); return; }
  if (!AudioContextClass || musicPlaying) return;
  const request = ++audioRequest;
  musicPlaying = true;
  showMusicState();
  try {
    const context = new AudioContextClass();
    audioContext = context;
    volume = context.createGain();
    volume.gain.value = 0;
    const dry = context.createGain();
    const delay = context.createDelay(.32);
    const echo = context.createGain();
    dry.gain.value = .83;
    delay.delayTime.value = .21;
    echo.gain.value = .17;
    volume.connect(dry).connect(context.destination);
    volume.connect(delay).connect(echo).connect(context.destination);
    await context.resume();
    if (request !== audioRequest) return;
    volume.gain.setTargetAtTime(.52, context.currentTime, .24);
    nextPhrase = context.currentTime + .045;
    scheduleMusic();
    scoreTimer = setInterval(scheduleMusic, 350);
  } catch {
    if (request === audioRequest) stopMusic();
  }
}
addEventListener('pagehide', stopMusic);
document.addEventListener('visibilitychange', () => { if (document.hidden) stopMusic(); });

if (AudioContextClass) {
  soundToggle.hidden = false;
  soundToggle.addEventListener('click', () => { void setMusic(!musicPlaying); });
}

const opener = document.getElementById('open-invitation');
const topCardSection = document.getElementById('top');
const deck = document.createElement('div');
deck.className = 'invitation-deck';
const pages = [opener,document.querySelector('.reverse-lettering'), ...document.querySelectorAll('#main > .section:not([hidden])')];
const symbols = {'open-invitation':'✦',details:'☉',venue:'⌖',dress:'☽',gallery:'✷',wishes:'❀',rsvp:'♡',contact:'✉',program:'☷',seating:'✧'};
const cards = pages.map(page => {
  const card = document.createElement('div');
  card.className = 'information-card';
  const mark = document.createElement('span');
  mark.className = 'card-mark';
  mark.setAttribute('aria-hidden','true');
  mark.textContent = symbols[page.id] || '☾';
  card.append(mark,page);
  deck.append(card);
  return card;
});
const paging = document.createElement('div');
paging.className = 'card-paging';
paging.innerHTML = '<button type="button" aria-label="Предыдущая карта">‹</button><span aria-live="polite"></span><button type="button" aria-label="Следующая карта">›</button>';
let index = 0;
let changing = false;
let textReveal;
let opened = false;
function stackPose(depth) {
  return depth === 0 ? 'none' : 'translateY(-' + Math.min(depth,5)*.24 + '%) rotate(-' + Math.min(depth,5)*1.7 + 'deg) scale(' + (1-Math.min(depth,5)*.011) + ')';
}
function fitCardContent() {
  const page = pages[index];
  if (!page || page === opener) return;
  const card = cards[index];
  const style = getComputedStyle(card);
  const available = card.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
  page.style.zoom = '1';
  const height = page.offsetHeight;
  if (height > available && available > 0) page.style.zoom = String(available / height);
}
window.addEventListener('resize',fitCardContent);
document.fonts.ready.then(fitCardContent);
new MutationObserver(fitCardContent).observe(deck.querySelector('#guest-form'), {
  subtree:true,childList:true,attributes:true,attributeFilter:['hidden']
});
function arrange(number) {
  index = (number + cards.length) % cards.length;
  cards.forEach((card,i) => {
    const depth = (i-index+cards.length)%cards.length;
    card.hidden = depth !== 0;
    card.style.zIndex = depth === 0 ? '4' : '0';
    card.style.transform = stackPose(depth);
    card.classList.toggle('stack-back',depth !== 0);
    card.inert = depth !== 0;
  });
  fitCardContent();
  cards[index].append(paging);
  paging.hidden = index === 0;
  paging.querySelector('span').textContent = 'Карта ' + (index+1) + ' из ' + cards.length;
  document.querySelectorAll('.footer-nav a').forEach(link => {
    if (link.hash.slice(1) === pages[index].id) link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
  });
  const heading = pages[index].querySelector('h1,h2') || opener;
  if (heading !== opener) heading.tabIndex = -1;
  heading.focus({preventScroll:true});
  window.scrollTo({top:0,behavior:'instant'});
}
async function showCard(number) {
  if (changing) return;
  const target = (number+cards.length)%cards.length;
  if (target === index || reducedMotion.matches) { arrange(target); return; }
  changing = true;
  textReveal?.cancel();
  const incomingContent = pages[target];
  incomingContent.style.opacity = '0';
  const previous = index;
  const reverseStep = number === previous-1;
  deck.classList.toggle('is-dealing-back', reverseStep);
  deck.classList.add('is-dealing');
  const traveller = reverseStep ? cards[target] : cards[previous];
  const before = cards.map(card => card.style.transform);
  const partner = reverseStep ? cards[previous] : cards[target];
  arrange(target);
  cards[previous].hidden = false;
  const after = cards.map(card => card.style.transform);
  const moving = [];
  const animate = (card,from,to,ms) => card.animate([{transform:from},{transform:to}],{
    duration:ms,easing:'cubic-bezier(.36,.03,.22,1)',fill:'both'
  });
  try {
    const partnerIndex = cards.indexOf(partner);
    partner.style.zIndex = '4';
    moving.push(animate(partner,before[partnerIndex],after[partnerIndex],940));
    const pos = cards.indexOf(traveller);
    const startLayer = reverseStep ? '0' : '5';
    const endLayer = reverseStep ? '5' : '0';
    // Change stacking order only below the visible deck, on the same timeline as motion.
    const distance = document.querySelector('main').getBoundingClientRect().bottom
      - deck.getBoundingClientRect().top + deck.offsetWidth * .25 + 32;
    const below = 'translate3d(3%,' + Math.ceil(distance) + 'px,0) rotate(8deg) scale(.96)';
    const glide = traveller.animate([
      {transform:before[pos],zIndex:startLayer,offset:0,easing:'cubic-bezier(.45,0,.4,1)'},
      {transform:below,zIndex:startLayer,offset:.5},
      {transform:below,zIndex:endLayer,offset:.5,easing:'cubic-bezier(.38,0,.22,1)'},
      {transform:after[pos],zIndex:endLayer,offset:1}
    ],{duration:940,fill:'both'});
    moving.push(glide);
    await glide.finished;
  } finally {
    deck.classList.remove('is-dealing','is-dealing-back');
    moving.forEach(animation => animation.cancel());
    cards[previous].hidden = true;
    cards[previous].style.zIndex = '0';
    cards[target].style.zIndex = '4';
    incomingContent.style.removeProperty('opacity');
    if (!reducedMotion.matches) {
      textReveal = incomingContent.animate([{opacity:0},{opacity:1}],{
        duration:550, easing:'ease-out'
      });
    }
    changing = false;
  }
}
topCardSection.replaceChildren(deck);
topCardSection.removeAttribute('aria-labelledby');
topCardSection.setAttribute('aria-label','Карты свадебного приглашения');
opener.className = 'deck-cover';
opener.hidden = false;
document.body.classList.add('invitation-closed');
arrange(0);
function unlockInvitation() {
  if (!opened) {
    opened = true;
    document.body.classList.remove('invitation-closed');
    if (!document.hidden) void setMusic(true);
  }
}
let ignoreClickUntil = 0;
deck.addEventListener('click',event => {
  if (changing || performance.now() < ignoreClickUntil || event.target.closest('a,button:not(.deck-cover),input,label,textarea,form,details,.planet-carousel,.map-frame')) return;
  if (window.getSelection()?.toString()) return;
  unlockInvitation();
  showCard(index+1);
});
const [back,next] = paging.querySelectorAll('button');
back.onclick = () => showCard(index-1);
next.onclick = () => showCard(index+1);
let swipe = null;
function startSwipe(target,x,y) {
  swipe = null;
  if (changing || target.closest('a,button:not(.deck-cover),input,label,textarea,form,details,.planet-carousel,.map-frame')) return;
  const panel = target.closest('.section,.reverse-lettering');
  if (panel && panel.scrollTop > 1) return;
  swipe = {x,y,index};
}
function endSwipe(x,y) {
  const start = swipe;
  swipe = null;
  if (!start || start.index !== index || changing) return;
  const down = y-start.y;
  if (down < 40 || down < Math.abs(x-start.x)*1.3) return;
  ignoreClickUntil = performance.now() + 450;
  unlockInvitation();
  showCard(index+1);
}
deck.addEventListener('touchstart',event => {
  swipe = null;
  if (event.touches.length === 1) {
    const point = event.touches[0];
    startSwipe(event.target,point.clientX,point.clientY);
  }
},{passive:true});
deck.addEventListener('touchmove',event => {
  if (!swipe || event.touches.length !== 1) return;
  const point = event.touches[0];
  const dy = point.clientY-swipe.y;
  const dx = Math.abs(point.clientX-swipe.x);
  if (dy < -6 || dx > Math.max(12,dy)) { swipe = null; return; }
  if (dy > 4 && dy > dx*1.3 && event.cancelable) event.preventDefault();
},{passive:false});
deck.addEventListener('touchend',event => {
  if (!event.touches.length) {
    const point = event.changedTouches[0];
    endSwipe(point.clientX,point.clientY);
  }
},{passive:true});
deck.addEventListener('touchcancel',() => { swipe = null; });
deck.addEventListener('pointerdown',event => {
  if (event.pointerType === 'mouse' && event.button === 0) {
    startSwipe(event.target,event.clientX,event.clientY);
  }
});
deck.addEventListener('pointerup',event => {
  if (event.pointerType === 'mouse') endSwipe(event.clientX,event.clientY);
});
document.querySelectorAll('.footer-nav a,.scroll-details').forEach(link => link.addEventListener('click',event => {
  const target = pages.findIndex(page => '#'+page.id === link.hash);
  if (target >= 0) { event.preventDefault(); unlockInvitation(); showCard(target); }
}));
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

const nameField = document.getElementById('guest-name');
const choice = form.querySelector('.reply-choice');
const attendance = form.elements.attendance;
const positive = document.getElementById('positive-reply');
const decline = document.getElementById('decline-reply');
let started = false;
function selectReply(value) {
  attendance.value = value;
  choice.hidden = !!value;
  positive.hidden = value !== 'yes';
  decline.hidden = value !== 'no';
  nameField.disabled = positive.hidden;
  status.hidden = positive.hidden;
  if (value === 'yes') {
    nameField.focus({preventScroll:true});
    if (!started) { started = true; initRsvp(); }
  } else if (value === 'no') {
    decline.focus({preventScroll:true});
    animateReply(false);
  } else {
    status.textContent = '';
    choice.querySelector('button').focus({preventScroll:true});
  }
}
choice.querySelectorAll('button').forEach(button => button.addEventListener('click', () => selectReply(button.value)));
function validateFullName() {
  const valid = nameField.value.trim().split(/\s+/).filter(part => /\p{L}/u.test(part)).length >= 2;
  nameField.setCustomValidity(!nameField.value || valid ? '' : 'Введите имя и фамилию через пробел.');
}
nameField.addEventListener('input', validateFullName);
function animateReply(attending) {
  if (reducedMotion.matches) return;
  const dust = form.querySelector('.reply-dust');
  dust.replaceChildren();
  dust.classList.toggle('falling', !attending);
  for (let i = 0; i < 30; i++) {
    const star = document.createElement('span');
    star.textContent = i % 3 ? '·' : '✦';
    star.style.setProperty('--dx', (Math.random() - .5) * 260 + 'px');
    star.style.setProperty('--dy', (attending ? -1 : 1) * (36 + Math.random() * 84) + 'px');
    star.style.animationDelay = i * 18 + 'ms';
    star.style.fontSize = (i % 3 ? 20 + Math.random() * 10 : 14 + Math.random() * 8) + 'px';
    star.addEventListener('animationend', () => star.remove(), {once:true});
    dust.append(star);
  }
}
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
  if (attendance.value !== 'yes' || (replyMode === 'webhook' && !token) || pending || sent) return;
  validateFullName();
  if (!form.reportValidity()) return;
  const data = new FormData(form);
  animateReply(data.get('attendance') === 'yes');
  if (replyMode === 'share') {
    const name = String(data.get('name')).trim();
    if (!name) { status.textContent = 'Укажите ваше имя.'; return; }
    const message = name + (data.get('attendance') === 'yes' ? ' — с радостью приду на свадьбу!' : ' — к сожалению, не смогу прийти на свадьбу.');
    pending = true;
    updateSend();
    try {
      if (navigator.share) {
        await navigator.share({text:message});
        status.textContent = 'Спасибо за ответ!';
      } else {
        await navigator.clipboard.writeText(message);
        status.textContent = 'Ответ скопирован. Отправьте его молодожёнам в чате.';
      }
      sent = true;
      fields.hidden = true;
    } catch (error) {
      status.textContent = error.name === 'AbortError' ? '' : 'Отправьте подтверждение молодожёнам в вашем чате.';
    } finally { pending = false; updateSend(); }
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
    send.setAttribute('aria-label','Подготовить ответ');
    send.title = 'Подготовить ответ';
    status.textContent = 'Подготовьте сообщение и отправьте его молодожёнам в вашем чате.';
    updateSend();
  }
}

const track = document.getElementById('planet-track');
const controls = document.querySelector('.planet-controls');
const planets = [...track.children];
let planetIndex = 0;
let orbitTimer;
let paletteVisible = false;
let touchStart;
track.classList.add('orbit');
const count = document.getElementById('planet-count');
count.setAttribute('aria-live','off');
function scheduleOrbit(){
  clearTimeout(orbitTimer);
  if (paletteVisible && !document.hidden && !reducedMotion.matches && !track.parentElement.contains(document.activeElement))
    orbitTimer = setTimeout(() => movePlanet(1), 5800);
}
function movePlanet(direction){
  const previous = planets[planetIndex];
  track.style.setProperty('--last-shade', previous.style.getPropertyValue('--planet'));
  planetIndex = (planetIndex + direction + planets.length) % planets.length;
  track.style.setProperty('--direction',direction);
  planets.forEach((card,i) => {
    card.classList.toggle('departing',card === previous);
    card.classList.toggle('current',i === planetIndex);
    card.classList.toggle('arriving',i === planetIndex);
    card.setAttribute('aria-hidden',String(i !== planetIndex));
  });
  count.textContent = (planetIndex + 1) + ' из ' + planets.length;
  scheduleOrbit();
}
planets.forEach((card,i) => {
  card.classList.toggle('current',i === 0);
  card.setAttribute('aria-hidden',String(i !== 0));
});
track.onkeydown = event => {
  if (!['ArrowLeft','ArrowRight'].includes(event.key)) return;
  event.preventDefault();
  movePlanet(event.key === 'ArrowLeft' ? -1 : 1);
};
track.addEventListener('touchstart',event => { touchStart = event.changedTouches[0]; },{passive:true});
track.addEventListener('touchend',event => {
  if (!touchStart) return;
  const dx = event.changedTouches[0].clientX - touchStart.clientX;
  const dy = event.changedTouches[0].clientY - touchStart.clientY;
  if (Math.abs(dx)>35 && Math.abs(dx)>Math.abs(dy)) movePlanet(dx<0 ? 1 : -1);
  touchStart = null;
},{passive:true});
track.parentElement.addEventListener('focusin',scheduleOrbit);
track.parentElement.addEventListener('focusout',() => requestAnimationFrame(scheduleOrbit));
document.addEventListener('visibilitychange',scheduleOrbit);
reducedMotion.addEventListener('change',scheduleOrbit);
new IntersectionObserver(([entry]) => {
  paletteVisible = entry.isIntersecting;
  scheduleOrbit();
},{threshold:.45}).observe(track);
track.parentElement.querySelectorAll('.palette-arrow').forEach(button => {
  button.hidden = false;
  button.addEventListener('click', () => movePlanet(Number(button.dataset.step)));
});
controls.hidden = false;
