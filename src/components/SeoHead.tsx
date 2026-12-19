import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

interface RouteMeta {
  title: string;
  description: string;
  robots: string;
}

const DEFAULT_META: RouteMeta = {
  title: 'Solo Leveling System – Gamified Quest & Habit Tracker',
  description:
    'Track daily quests, build streaks, earn XP, and review monthly progress with Solo Leveling System. Sign in and level up your goals every day.',
  robots: 'index, follow',
};

function getRouteMeta(pathname: string): RouteMeta {
  if (pathname === '/login') {
    return {
      title: 'Sign In | Solo Leveling System',
      description:
        'Sign in or create an account with your email to sync your daily quests, XP streaks, and monthly reports across devices.',
      robots: 'index, follow',
    };
  }
  if (pathname === '/today') {
    return {
      title: "Today's Tasks | Solo Leveling System",
      description: 'Review and complete your scheduled daily quest tasks for today.',
      robots: 'noindex, nofollow',
    };
  }
  if (pathname === '/account') {
    return {
      title: 'Account Security | Solo Leveling System',
      description: 'Manage your email verification, password reset, two-factor authentication, and active sessions.',
      robots: 'noindex, nofollow',
    };
  }
  if (pathname === '/new-project') {
    return {
      title: 'New Quest | Solo Leveling System',
      description: 'Create a new learning or habit quest with dates and progress tracking.',
      robots: 'noindex, nofollow',
    };
  }
  if (pathname.startsWith('/project/')) {
    return {
      title: 'Quest Workspace | Solo Leveling System',
      description: 'Private quest tracking workspace, daily tasks, and monthly progress report.',
      robots: 'noindex, nofollow',
    };
  }
  return DEFAULT_META;
}

function upsertMeta(selector: string, attribute: 'name' | 'property', key: string, content: string) {
  let tag = document.head.querySelector<HTMLMetaElement>(selector);
  if (!tag) {
    tag = document.createElement('meta');
    tag.setAttribute(attribute, key);
    document.head.appendChild(tag);
  }
  tag.setAttribute('content', content);
}

export default function SeoHead() {
  const { pathname } = useLocation();

  useEffect(() => {
    const meta = getRouteMeta(pathname);
    const canonicalUrl = `${window.location.origin}${pathname}`;

    document.title = meta.title;
    upsertMeta('meta[name="description"]', 'name', 'description', meta.description);
    upsertMeta('meta[name="robots"]', 'name', 'robots', meta.robots);
    upsertMeta('meta[property="og:title"]', 'property', 'og:title', meta.title);
    upsertMeta('meta[property="og:description"]', 'property', 'og:description', meta.description);
    upsertMeta('meta[property="og:url"]', 'property', 'og:url', canonicalUrl);
    upsertMeta('meta[name="twitter:title"]', 'name', 'twitter:title', meta.title);
    upsertMeta('meta[name="twitter:description"]', 'name', 'twitter:description', meta.description);

    let canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.setAttribute('rel', 'canonical');
      document.head.appendChild(canonical);
    }
    canonical.setAttribute('href', canonicalUrl);
  }, [pathname]);

  return null;
}
