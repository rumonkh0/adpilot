import { useEffect } from 'react';

interface PageMetaOptions {
  title: string;
  robots: string;
}

export function usePageMeta({ title, robots }: PageMetaOptions): void {
  useEffect(() => {
    document.title = title;

    let robotsMeta = document.querySelector<HTMLMetaElement>('meta[name="robots"]');
    if (!robotsMeta) {
      robotsMeta = document.createElement('meta');
      robotsMeta.name = 'robots';
      document.head.appendChild(robotsMeta);
    }
    robotsMeta.content = robots;
  }, [title, robots]);
}
