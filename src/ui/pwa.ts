import { registerSW } from 'virtual:pwa-register';

/**
 * Shortly after a first tap Chrome gets the icon, probably to see whether the game can be installed.
 * When that comes just as the old version is stopping, Chrome starts it again and leaves the new one
 * waiting. So this waits until that is over, in milliseconds.
 */
const AFTER_TAP = 500;

/** Sets up offline play, and offers a new version instead of switching to it mid-game. */
export function startPwa(status: HTMLElement, updateButton: HTMLButtonElement): void {
  const applyUpdate = registerSW({
    onNeedRefresh() {
      void navigator.serviceWorker.getRegistration().then((registration) => {
        // On a first visit, Firefox can show the only version there is as waiting for a moment.
        if (registration?.waiting && registration.active) updateButton.hidden = false;
      });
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
      status.textContent = 'Online only';
    },
  });

  updateButton.addEventListener('click', () => {
    updateButton.disabled = true;
    setTimeout(() => void applyUpdate(), AFTER_TAP);
  });

  // Resolves once every file is cached, on the first visit and on later ones.
  void navigator.serviceWorker?.ready.then(() => {
    status.textContent = 'Offline ready';
  });
}
