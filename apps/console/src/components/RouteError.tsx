// The screen for a route that failed to load (design 06 §7.2): most often a page chunk the browser cannot fetch,
// because a deploy replaced the old files or the connection dropped. It says so in the console's words and offers
// Reload, instead of React Router's developer screen with its stack. The error itself is never shown or logged.
import { useTranslation } from 'react-i18next';
import { Button } from './ui/Button';

export function RouteError() {
  const { t } = useTranslation();
  return (
    <section className="grid max-w-xl gap-3" role="alert">
      <h1 className="text-2xl font-semibold">{t('console.routeError.title')}</h1>
      <p>{t('console.routeError.body')}</p>
      <div>
        <Button
          onClick={() => {
            window.location.reload();
          }}
        >
          {t('console.routeError.reload')}
        </Button>
      </div>
    </section>
  );
}
