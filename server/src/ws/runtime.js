let activeHub = null;

function setActiveHub(hub) {
  activeHub = hub || null;
}

function getActiveHub() {
  return activeHub;
}

function getConnectedClientsCount() {
  if (!activeHub) return 0;
  if (typeof activeHub.getTotalClientCount === 'function') {
    return activeHub.getTotalClientCount();
  }
  return activeHub.wss?.clients?.size || 0;
}

module.exports = {
  setActiveHub,
  getActiveHub,
  getConnectedClientsCount,
};
