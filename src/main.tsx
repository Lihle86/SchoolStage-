import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';

declare global {
  interface Window {
    __schoolstageActiveCall?: boolean;
    __schoolstagePendingReload?: boolean;
  }
}

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  let didReloadForSwUpdate = false;

  const triggerSafeReload = () => {
    if (didReloadForSwUpdate) return;
    if (window.__schoolstageActiveCall) {
      window.__schoolstagePendingReload = true;
      return;
    }
    didReloadForSwUpdate = true;
    window.location.reload();
  };

  // Immediately clear any legacy Workbox precache entries so phones stuck on old builds update cleanly
  if ('caches' in window) {
    void caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith('workbox-precache-') || k.startsWith('workbox-runtime-'))
            .map((k) => caches.delete(k))
        )
      )
      .catch(() => {});
  }

  const monitorRegistration = (registration: ServiceWorkerRegistration) => {
    const activateWaiting = (worker: ServiceWorker | null) => {
      if (!worker) return;
      try {
        worker.postMessage({ type: 'SKIP_WAITING' });
      } catch {
        // ignore postMessage failures
      }
    };

    if (registration.waiting && navigator.serviceWorker.controller) {
      activateWaiting(registration.waiting);
    }

    registration.addEventListener('updatefound', () => {
      const installing = registration.installing;
      if (!installing) return;
      installing.addEventListener('statechange', () => {
        if (installing.state === 'installed' && navigator.serviceWorker.controller) {
          activateWaiting(installing);
        }
      });
    });

    const checkForUpdate = () => {
      void registration.update().catch(() => {});
    };

    // Check immediately on load, whenever user switches back to the app, and every 3 minutes
    checkForUpdate();
    window.addEventListener('focus', checkForUpdate);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        checkForUpdate();
      }
    });
    window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        checkForUpdate();
      }
    }, 3 * 60 * 1000);
  };

  const hadControllerInitially = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadControllerInitially) {
      triggerSafeReload();
    }
  });

  navigator.serviceWorker.addEventListener('message', (event) => {
    if (event.data && event.data.type === 'SCHOOLSTAGE_SW_UPDATED' && hadControllerInitially) {
      triggerSafeReload();
    }
  });

  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js', { scope: '/', updateViaCache: 'none' })
      .then((reg) => {
        monitorRegistration(reg);
      })
      .catch(() => {
        // Ignore SW registration error in restricted frames
      });

    navigator.serviceWorker
      .register('/firebase-messaging-sw.js', {
        scope: '/firebase-cloud-messaging-push-scope',
        updateViaCache: 'none',
      })
      .then((reg) => {
        void reg.update().catch(() => {});
        window.addEventListener('focus', () => {
          void reg.update().catch(() => {});
        });
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') {
            void reg.update().catch(() => {});
          }
        });
        if (reg.waiting && navigator.serviceWorker.controller) {
          try {
            reg.waiting.postMessage({ type: 'SKIP_WAITING' });
          } catch {
            // ignore
          }
        }
      })
      .catch(() => {
        // Ignore FCM SW registration error in restricted frames
      });
  });
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);
