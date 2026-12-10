import { loadArchive, rollOrder } from './data.js';
import { initReel } from './reel.js';
import { initMap } from './map.js';

const $ = id => document.getElementById(id);
const land = $('land'), app = $('app');

const t0 = Date.now(), pad = n => String(n).padStart(2, '0');
setInterval(() => {
  const s = Math.floor((Date.now() - t0) / 1000);
  $('tc').innerHTML = `reel 03 &nbsp; ${pad(Math.floor(s / 3600))}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`;
}, 1000);

try {
  const { films, frames } = await loadArchive();
  const map = initMap(films);
  const reel = initReel($('r3d'), $('r3cap'), rollOrder(films, frames), () => !land.classList.contains('gone'));
  window.__reel = reel.debug;

  const enter = () => { land.classList.add('gone'); app.classList.add('on'); history.replaceState(null, '', '#map'); };
  const home = () => { map.close(); land.classList.remove('gone'); app.classList.remove('on'); history.replaceState(null, '', location.pathname); };
  $('enter').addEventListener('click', enter);
  $('home').addEventListener('click', home);
  if (location.hash === '#map') { land.style.transition = 'none'; enter(); void land.offsetWidth; land.style.transition = ''; }
} catch (err) {
  console.error(err);
  const e = $('err');
  e.hidden = false;
  e.textContent = location.protocol === 'file:'
    ? 'The film list can’t load when the page is opened as a file. Run a local server in this folder (see README) and open it from there.'
    : 'The film list didn’t load: ' + err.message;
}
