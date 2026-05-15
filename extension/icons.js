const ICON_RED = "#d93025";
const ICON_YELLOW = "#f9ab00";
const ICON_GREY = "#9aa0a6";
const ICON_SIZES = [16, 32, 48];

function drawIcon(size, color) {
  const canvas = new OffscreenCanvas(size, size);
  const ctx = canvas.getContext("2d");
  const inset = Math.max(1, Math.round(size * 0.12));
  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size / 2 - inset, 0, 2 * Math.PI);
  ctx.fill();
  return ctx.getImageData(0, 0, size, size);
}

function iconColorForState({ inCall, active }) {
  if (active) return ICON_RED;
  if (inCall) return ICON_YELLOW;
  return ICON_GREY;
}

function buildIconImageData(state) {
  const color = iconColorForState(state);
  const imageData = {};
  for (const size of ICON_SIZES) {
    imageData[size] = drawIcon(size, color);
  }
  return imageData;
}

async function applyTabIcon(tabId, state) {
  const normalized =
    typeof state === "boolean"
      ? { inCall: false, active: state }
      : { inCall: Boolean(state?.inCall), active: Boolean(state?.active) };

  const options = { imageData: buildIconImageData(normalized) };
  if (tabId != null) options.tabId = tabId;
  await chrome.action.setIcon(options);
}
