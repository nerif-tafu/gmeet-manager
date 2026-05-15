const portEl = document.getElementById("bridgePort");
const enabledEl = document.getElementById("bridgeEnabled");
const savedEl = document.getElementById("saved");

chrome.storage.sync.get({ bridgePort: 33771, bridgeEnabled: true }, (stored) => {
  portEl.value = stored.bridgePort;
  enabledEl.checked = stored.bridgeEnabled !== false;
});

function save() {
  chrome.storage.sync.set(
    {
      bridgePort: Number(portEl.value) || 33771,
      bridgeEnabled: enabledEl.checked,
    },
    () => {
      savedEl.textContent = "Saved.";
      setTimeout(() => {
        savedEl.textContent = "";
      }, 2000);
    }
  );
}

portEl.addEventListener("change", save);
enabledEl.addEventListener("change", save);
