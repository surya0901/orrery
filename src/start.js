// Ask for WebGL before loading A-Frame, which does not fail politely without it.
const probe = document.createElement('canvas');
if (probe.getContext('webgl2')) import('./main.js');
else {
  document.querySelector('a-scene').remove();
  for (const el of document.querySelectorAll('#planets, #time')) el.hidden = true;
  document.querySelector('#flat').hidden = false;
}
