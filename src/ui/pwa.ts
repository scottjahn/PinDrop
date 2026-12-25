import { registerSW } from 'virtual:pwa-register';

/** Sets up offline play, and offers a new version instead of switching to it mid-game. */
export function startPwa(status: HTMLElement, updateButton: HTMLButtonElement): void {
  const applyUpdate = registerSW({
    onNeedRefresh() {
      updateButton.hidden = false;
    },
    onRegisteredSW(_url, registration) {
      // An installed app is resumed far more often than it is started, so check on resume too.
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState !== 'visible') return;
        registration?.update().catch(() => {
          // Offline: the next resume tries again.
        });
      });
    },
    onRegisterError(error) {
      console.error('Offline play could not be set up', error);
      status.textContent = 'Offline play unavailable';
    },
  });

  updateButton.addEventListener('click', () => {
    updateButton.disabled = true;
    void applyUpdate();
  });

  // Resolves once every file is cached, on the first visit and on later ones.
  void navigator.serviceWorker?.ready.then(() => {
    status.textContent = 'Ready to play offline';
  });
}
