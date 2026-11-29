const byId = id => document.getElementById(id);
const video = byId('video');
const poses = [
  ['First impressions', 'Look right into the lens and smile.'],
  ['Peekaboo', 'Hide behind your hands and peek through.'],
  ['Caught smiling', 'Look away, then glance back at the lens.'],
  ['Holiday surprise', 'Open your eyes wide like you just unwrapped a gift.'],
  ['Your best angle', 'Tilt your head and rest your chin on your hand.'],
  ['Make a wish', 'Close your eyes and make a little wish.'],
  ['Send some love', 'Make a heart with your hands.'],
  ['One for the road', 'Give the camera your best laugh.']
];
const sample = 'sample.jpg';
const frames = { berry: '#8b3047', green: '#33624e', black: '#292328' };
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
let run = 0;
let flashTimer;
let stream;
let photos = [];
let frame = 'berry';
let filter = 'mono';
let paperColor = 'ivory';
const backgrounds = {
  ivory: {label: 'Ivory', paper: '#f7e7d4', ink: '#381824'},
  black: {label: 'Black', paper: '#221d24', ink: '#fff1df'},
  red: {label: 'Red', paper: '#9e2140', ink: '#fff1df'},
  green: {label: 'Green', paper: '#25513d', ink: '#f0f5e6'},
  blue: {label: 'Blue', paper: '#17366b', ink: '#f2f6ff'}
};
const photoTones = {
  mono: {shadow: [0, 0, 0], highlight: [255, 255, 255]},
  blue: {shadow: [5, 21, 56], highlight: [206, 229, 255]},
  red: {shadow: [61, 7, 24], highlight: [255, 219, 218]}
};
let format = 'strips';
let date = '';
let decorations = [];
let decorHistory = [];
let selectedDecor = null;
let decorTarget = 0;
let nextDecorId = 0;
const decorFonts = { script: 'italic 400', serif: '400', bold: '700' };
const stickers = [
  ['♥', 'Heart'], ['✦', 'Sparkle'], ['★', 'Star'], ['❄', 'Snowflake'],
  ['✿', 'Flower'], ['☾', 'Moon'], ['☀', 'Sun'], ['♫', 'Music notes'],
  ['❀', 'Blossom'], ['❧', 'Flourish'], ['⚝', 'Outline star'], ['♡', 'Outline heart']
];
const sampleImage = new Image();
sampleImage.src = sample;

function show(id) {
  for (const screen of ['welcome', 'shoot', 'finish']) byId(screen).hidden = screen !== id;
  window.scrollTo(0, 0);
}
function stopCamera() {
  stream?.getTracks().forEach(track => track.stop());
  stream = null;
  video.srcObject = null;
}
function reset() {
  run += 1;
  clearTimeout(flashTimer);
  byId("flash").classList.remove("active");
  stopCamera();
  photos = [];
  decorations = [];
  decorHistory = [];
  selectedDecor = null;
  decorTarget = 0;
  byId('decor-text').value = '';
  byId('start').disabled = false;
  byId('demo').disabled = false;
  show('welcome');
  byId('start').focus();
}
function drawPhoto(ctx, image, effect, x, y, width, height) {
  ctx.drawImage(image, x, y, width, height);
  const tone = photoTones[effect];
  if (!tone) return;
  const pixels = ctx.getImageData(x, y, width, height);
  const data = pixels.data;
  for (let i = 0; i < data.length; i += 4) {
    const light = (data[i] * .2126 + data[i + 1] * .7152 + data[i + 2] * .0722) / 255;
    for (let channel = 0; channel < 3; channel++) {
      data[i + channel] = tone.shadow[channel] + light * (tone.highlight[channel] - tone.shadow[channel]);
    }
  }
  ctx.putImageData(pixels, x, y);
}

function strip(images, style, effect, caption, stamp, background = backgrounds.ivory) {
  const el = document.createElement('div');
  el.className = 'strip ' + style;
  el.style.setProperty('--paper', background.paper);
  el.style.setProperty('--strip-ink', background.ink);
  const paper = document.createElement('div');
  paper.className = 'paper';
  images.forEach((src, index) => {
    const img = new Image();
    img.src = src;
    img.alt = 'Photo ' + (index + 1);
    if (!photoTones[effect]) {
      paper.append(img);
      return;
    }
    const preview = document.createElement('canvas');
    preview.width = 388;
    preview.height = 291;
    preview.setAttribute('role', 'img');
    preview.setAttribute('aria-label', img.alt);
    paper.append(preview);
    img.decode().then(() => {
      if (preview.isConnected) drawPhoto(preview.getContext('2d', {willReadFrequently: true}), img, effect, 0, 0, 388, 291);
    }).catch(() => preview.replaceWith(img));
  });
  const title = document.createElement('b');
  title.textContent = caption;
  const small = document.createElement('small');
  small.textContent = stamp;
  paper.append(title, small);
  el.append(paper);
  return el;
}
const examples = Array(4).fill(sample);
byId('samples').append(strip(examples, 'berry', 'mono', 'The Booth', 'Holiday edition'), strip(examples, 'black', 'mono', 'The Booth', 'Holiday edition'));

function thumbs(current) {
  byId('thumbs').replaceChildren(...poses.map((_, i) => {
    const box = document.createElement('span');
    if (i === current) box.className = 'current';
    if (photos[i]) {
      const img = new Image();
      img.src = photos[i];
      img.alt = 'Pose ' + (i + 1);
      box.append(img);
    }
    return box;
  }));
}
function capture(source, mirror, variation) {
  const width = source.videoWidth || source.naturalWidth;
  const height = source.videoHeight || source.naturalHeight;
  if (!width || !height) throw new Error('Camera frame unavailable');
  const cropWidth = Math.min(width, height * 4 / 3) * variation;
  const cropHeight = cropWidth * 3 / 4;
  const canvas = document.createElement('canvas');
  canvas.width = 960;
  canvas.height = 720;
  const ctx = canvas.getContext('2d');
  if (mirror) {
    ctx.translate(canvas.width, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(source, (width - cropWidth) / 2, (height - cropHeight) / 2, cropWidth, cropHeight, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', .9);
}
async function start(demo) {
  const session = ++run;
  photos = [];
  byId('camera-error').textContent = '';
  byId('start').disabled = true;
  byId('demo').disabled = true;
  try {
    if (demo) {
      await sampleImage.decode();
      video.hidden = true;
      video.parentElement.style.backgroundImage = 'url(' + sample + ')';
      video.parentElement.style.backgroundSize = 'cover';
      video.parentElement.style.backgroundPosition = 'center';
    } else {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera unavailable');
      const active = await navigator.mediaDevices.getUserMedia({video: {facingMode: 'user', width: {ideal: 1280}}, audio: false});
      if (session !== run) {
        active.getTracks().forEach(track => track.stop());
        return;
      }
      stream = active;
      video.parentElement.style.backgroundImage = '';
      video.hidden = false;
      video.srcObject = active;
      await video.play();
    }
    if (session !== run) return;
    show('shoot');
    byId('leave').focus();
    for (const [i, [title, cue]] of poses.entries()) {
      byId('progress').textContent = 'POSE ' + (i + 1) + ' OF ' + poses.length;
      byId('pose-title').textContent = title;
      byId('cue').textContent = cue;
      byId('count').textContent = '';
      thumbs(i);
      await pause(demo ? 450 : 2000);
      for (let n = 3; n > 0; n--) {
        if (session !== run) return;
        byId('count').textContent = n;
        await pause(demo ? 250 : 1000);
      }
      if (session !== run) return;
      photos.push(capture(demo ? sampleImage : video, !demo || i % 2 === 1, demo ? 1 - i * .023 : 1));
      byId('count').textContent = '';
      byId('flash').classList.add('active');
      thumbs(i + 1);
      flashTimer = setTimeout(() => byId("flash").classList.remove("active"), 270);
      await pause(300);
      if (session !== run) return;
    }
    stopCamera();
    date = new Intl.DateTimeFormat(undefined, {dateStyle: 'medium'}).format(new Date());
    render();
    show('finish');
    byId('backgrounds').querySelector('button[aria-pressed=true]').focus({preventScroll: true});
  } catch (error) {
    if (session !== run) return;
    reset();
    byId('camera-error').textContent = demo ? 'Sample photos could not load. Please refresh and try again.' : 'Camera unavailable. Check camera permissions, then try again or use the sample photos.';
  }
}

const caption = () => byId('caption').value.trim() || 'The Booth';
function select(group, value) {
  for (const button of byId(group).querySelectorAll('button')) {
    button.setAttribute('aria-pressed', Object.values(button.dataset).includes(value));
  }
}
function render() {
  byId('prints').replaceChildren(
    decoratedStrip(photos.slice(0, 4), 0),
    decoratedStrip(photos.slice(4), 1)
  );
  select('frames', frame);
  select('filters', filter);
  select('backgrounds', paperColor);
  select('formats', format);
  updateDecorControls();
}
async function download() {
  const button = byId('download');
  button.disabled = true;
  byId('download-status').textContent = '';
  try {
    const story = format === 'story';
    const chosenFrame = frame;
    const chosenFilter = filter;
    const background = backgrounds[paperColor];
    const chosenCaption = caption();
    const chosenDate = date;
    const chosenDecorations = decorations.map(item => ({...item}));
    const images = await Promise.all(photos.map(async src => {
      const img = new Image();
      img.src = src;
      await img.decode();
      return img;
    }));
    const canvas = document.createElement('canvas');
    canvas.width = story ? 1080 : 922;
    canvas.height = story ? 1920 : 1420;
    const ctx = canvas.getContext('2d', {willReadFrequently: true});
    ctx.fillStyle = story ? '#461528' : '#fff1df';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (story) {
      ctx.fillStyle = '#fff1df';
      ctx.font = 'italic 85px Georgia';
      ctx.textAlign = 'center';
      ctx.fillText('The Booth', 540, 180, 970);
    }
    for (let column = 0; column < 2; column++) {
      const x = (story ? 98 : 19) + column * 460;
      const y = story ? 300 : 18;
      ctx.fillStyle = background.paper;
      ctx.fillRect(x, y, 424, 1384);
      ctx.fillStyle = frames[chosenFrame];
      ctx.fillRect(x, y, 7, 1384);
      ctx.fillRect(x + 417, y, 7, 1384);
      for (let offset = 0; offset < 424; offset += 16) {
        ctx.fillRect(x + offset, y, 8, 13);
        ctx.fillRect(x + offset, y + 1371, 8, 13);
      }
      for (let i = 0; i < 4; i++) {
        drawPhoto(ctx, images[column * 4 + i], chosenFilter, x + 18, y + 23 + i * 305, 388, 291);
      }
      ctx.fillStyle = background.ink;
      ctx.textAlign = 'center';
      ctx.font = 'italic 42px Georgia';
      ctx.fillText(chosenCaption, x + 212, y + 1287, 370);
      ctx.font = '24px sans-serif';
      ctx.fillText(chosenDate, x + 212, y + 1330, 370);
      ctx.save();
      ctx.translate(x, y);
      drawDecorations(ctx, chosenDecorations.filter(item => item.column === column));
      ctx.restore();
    }
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('PNG unavailable');
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = story ? 'the-booth-story.png' : 'the-booth-photo-strips.png';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  } catch {
    byId('download-status').textContent = 'The PNG could not be created. Please try again.';
  } finally {
    button.disabled = false;
  }
}

function decorFont(item) {
  return (item.style === 'sticker' ? '400' : decorFonts[item.style]) +
    ' ' + item.size + 'px ' + (item.style === 'sticker' ? 'sans-serif' : 'Georgia, serif');
}

function drawDecorations(ctx, items) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, 424, 1384);
  ctx.clip();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  for (const item of items) {
    ctx.font = decorFont(item);
    ctx.lineWidth = Math.max(2, item.size * .065);
    ctx.strokeStyle = '#23121c';
    ctx.fillStyle = item.color;
    ctx.strokeText(item.text, item.x * 424, item.y * 1384, 392);
    ctx.fillText(item.text, item.x * 424, item.y * 1384, 392);
  }
  ctx.restore();
}

function rememberDecorations() {
  decorHistory.push(decorations.map(item => ({...item})));
  if (decorHistory.length > 40) decorHistory.shift();
}

function updateDecorControls() {
  const chosen = decorations.find(item => item.id === selectedDecor);
  byId('remove-decor').disabled = !chosen;
  byId('undo-decor').disabled = !decorHistory.length;
  byId('clear-decor').disabled = !decorations.length;
  if (chosen) {
    byId('decor-color').value = chosen.color;
    byId('decor-size').value = chosen.size;
    if (chosen.style !== 'sticker') byId('decor-style').value = chosen.style;
  }
  for (const button of byId('decor-target').querySelectorAll('button')) {
    button.setAttribute('aria-pressed', Number(button.dataset.target) === decorTarget);
  }
  for (const button of byId('prints').querySelectorAll('[data-decoration]')) {
    button.setAttribute('aria-pressed', Number(button.dataset.decoration) === selectedDecor);
  }
}

function decoratedStrip(images, column) {
  const stripElement = strip(images, frame, filter, caption(), date, backgrounds[paperColor]);
  stripElement.classList.add('editable-strip');
  const overlay = document.createElement('canvas');
  overlay.className = 'decor-overlay';
  overlay.width = 424;
  overlay.height = 1384;
  overlay.setAttribute('aria-hidden', 'true');
  const items = decorations.filter(item => item.column === column);
  const ctx = overlay.getContext('2d');
  const redraw = () => {
    ctx.clearRect(0, 0, 424, 1384);
    drawDecorations(ctx, items);
  };
  stripElement.append(overlay);
  redraw();
  for (const item of items) {
    const button = document.createElement('button');
    button.className = 'decor-handle';
    button.dataset.decoration = item.id;
    button.setAttribute('aria-label', item.label + ' on ' + (column ? 'right' : 'left') + ' strip');
    ctx.font = decorFont(item);
    button.style.width = Math.min(96, (ctx.measureText(item.text).width + 18) / 424 * 100) + '%';
    button.style.height = Math.max(4, (item.size + 14) / 1384 * 100) + '%';
    const place = () => {
      button.style.left = item.x * 100 + '%';
      button.style.top = item.y * 100 + '%';
      redraw();
    };
    const choose = () => {
      selectedDecor = item.id;
      decorTarget = column;
      updateDecorControls();
    };
    const move = (x, y) => {
      item.x = Math.max(.04, Math.min(.96, x));
      item.y = Math.max(.02, Math.min(.98, y));
      place();
    };
    let drag;
    button.onfocus = choose;
    button.onclick = choose;
    button.onpointerdown = event => {
      if (event.button !== 0) return;
      choose();
      button.setPointerCapture(event.pointerId);
      drag = {id: event.pointerId, x: event.clientX, y: event.clientY, startX: item.x, startY: item.y, moved: false};
    };
    button.onpointermove = event => {
      if (drag?.id !== event.pointerId) return;
      const dx = event.clientX - drag.x;
      const dy = event.clientY - drag.y;
      if (!drag.moved) {
        if (Math.hypot(dx, dy) < 3) return;
        rememberDecorations();
        drag.moved = true;
        updateDecorControls();
      }
      const bounds = overlay.getBoundingClientRect();
      move(drag.startX + dx / bounds.width, drag.startY + dy / bounds.height);
    };
    button.onlostpointercapture = () => { drag = null; };
    button.onkeydown = event => {
      const offsets = {ArrowLeft: [-.025, 0], ArrowRight: [.025, 0], ArrowUp: [0, -.012], ArrowDown: [0, .012]};
      if (!offsets[event.key]) return;
      event.preventDefault();
      rememberDecorations();
      const [x, y] = offsets[event.key];
      move(item.x + x, item.y + y);
      updateDecorControls();
    };
    stripElement.append(button);
    place();
  }
  return stripElement;
}

function addDecoration(text, label, style) {
  rememberDecorations();
  selectedDecor = nextDecorId++;
  decorations.push({
    id: selectedDecor, column: decorTarget, text, label, style,
    size: Number(byId('decor-size').value), color: byId('decor-color').value,
    x: .5, y: .16 + (decorations.filter(item => item.column === decorTarget).length % 7) * .1
  });
  render();
}

for (const [glyph, label] of stickers) {
  const button = document.createElement('button');
  button.textContent = glyph;
  button.setAttribute('aria-label', 'Add ' + label.toLowerCase() + ' sticker');
  button.onclick = () => addDecoration(glyph, label, 'sticker');
  byId('sticker-palette').append(button);
}
byId('decor-target').onclick = event => {
  if (event.target.dataset.target === undefined) return;
  decorTarget = Number(event.target.dataset.target);
  selectedDecor = null;
  updateDecorControls();
};
byId('decor-form').onsubmit = event => {
  event.preventDefault();
  const field = byId('decor-text');
  const text = field.value.trim();
  if (!text) return;
  addDecoration(text, text, byId('decor-style').value);
  field.value = '';
};
for (const [id, property] of [['decor-style', 'style'], ['decor-color', 'color'], ['decor-size', 'size']]) {
  byId(id).onchange = event => {
    const chosen = decorations.find(item => item.id === selectedDecor);
    if (!chosen || (property === 'style' && chosen.style === 'sticker')) return;
    rememberDecorations();
    chosen[property] = property === 'size' ? Number(event.target.value) : event.target.value;
    render();
  };
}
byId('remove-decor').onclick = () => {
  rememberDecorations();
  decorations = decorations.filter(item => item.id !== selectedDecor);
  selectedDecor = null;
  render();
};
byId('clear-decor').onclick = () => {
  rememberDecorations();
  decorations = [];
  selectedDecor = null;
  render();
};
byId('undo-decor').onclick = () => {
  decorations = decorHistory.pop() ?? decorations;
  if (!decorations.some(item => item.id === selectedDecor)) selectedDecor = null;
  render();
};

byId('start').onclick = () => start(false);
byId('demo').onclick = () => start(true);
byId('leave').onclick = reset;
byId('reset').onclick = reset;
byId('caption').oninput = render;
byId('frames').onclick = event => {
  if (event.target.dataset.frame) frame = event.target.dataset.frame;
  render();
};
byId('filters').onclick = event => {
  if (event.target.dataset.filter) filter = event.target.dataset.filter;
  render();
};
for (const [color, preset] of Object.entries(backgrounds)) {
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.background = color;
  button.setAttribute('aria-pressed', color === paperColor);
  const preview = document.createElement('span');
  preview.className = 'preset-strip';
  preview.style.backgroundColor = preset.paper;
  preview.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < 4; i++) {
    const img = new Image();
    img.src = sample;
    img.alt = '';
    preview.append(img);
  }
  button.append(preview, preset.label);
  button.onclick = () => {
    paperColor = color;
    render();
  };
  byId('backgrounds').append(button);
}
byId('formats').onclick = event => {
  if (event.target.dataset.format) format = event.target.dataset.format;
  select('formats', format);
};
byId('download').onclick = download;
window.addEventListener('pagehide', () => {
  run += 1;
  clearTimeout(flashTimer);
  byId("flash").classList.remove("active");
  stopCamera();
});
