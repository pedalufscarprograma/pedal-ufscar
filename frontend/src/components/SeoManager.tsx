import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

const OFFICIAL_SITE_ORIGIN = 'https://pedal-ufscar-frontend.onrender.com';

const DEFAULT_SEO_TITLE = 'PEDAL-UFSCar | Empréstimo de Bicicletas';
const DEFAULT_SEO_DESCRIPTION =
  'Plataforma de empréstimo de bicicletas da UFSCar. Realize seu cadastro, consulte bicicletas disponíveis, solicite empréstimos e acompanhe suas solicitações online.';

interface RouteSeoConfig {
  title: string;
  description: string;
  canonicalPath: string | null;
  robots: 'index, follow' | 'noindex, nofollow, noarchive';
}

const PUBLIC_INDEXABLE_ROUTES: Record<string, RouteSeoConfig> = {
  '/': {
    title: DEFAULT_SEO_TITLE,
    description: DEFAULT_SEO_DESCRIPTION,
    canonicalPath: '/',
    robots: 'index, follow',
  },
  '/public/register': {
    title: 'Criar Conta | PEDAL-UFSCar — Empréstimo de Bicicletas',
    description:
      'Realize seu cadastro na plataforma PEDAL-UFSCar para solicitar empréstimos de bicicletas e equipamentos de mobilidade sustentável na UFSCar.',
    canonicalPath: '/public/register',
    robots: 'index, follow',
  },
  '/public/login': {
    title: 'Entrar | PEDAL-UFSCar — Empréstimo de Bicicletas',
    description:
      'Acesse sua conta no PEDAL-UFSCar para consultar bicicletas disponíveis, solicitar empréstimos e acompanhar suas solicitações online na UFSCar.',
    canonicalPath: '/public/login',
    robots: 'index, follow',
  },
};

const PRIVATE_ROUTE_TITLES: Record<string, string> = {
  '/public/forgot-password': 'Recuperar Senha | PEDAL-UFSCar',
  '/public/dashboard': 'Meu Painel | PEDAL-UFSCar',
  '/dashboard': 'Dashboard Administrativo | PEDAL-UFSCar',
  '/users': 'Gestão de Usuários | PEDAL-UFSCar',
  '/equipments': 'Gestão de Equipamentos | PEDAL-UFSCar',
  '/loans': 'Gestão de Empréstimos | PEDAL-UFSCar',
  '/loan-renewals': 'Renovações de Empréstimo | PEDAL-UFSCar',
  '/loan-requests': 'Solicitações de Empréstimo | PEDAL-UFSCar',
  '/maintenance': 'Manutenção de Equipamentos | PEDAL-UFSCar',
  '/reports': 'Relatórios | PEDAL-UFSCar',
  '/audit-logs': 'Logs de Auditoria | PEDAL-UFSCar',
  '/operating-hours': 'Horários de Funcionamento | PEDAL-UFSCar',
  '/lost-reports': 'Ocorrências de Perda ou Furto | PEDAL-UFSCar',
  '/settings': 'Configurações | PEDAL-UFSCar',
};

function resolveRouteSeo(pathname: string): RouteSeoConfig {
  const normalizedPath =
    pathname.length > 1 && pathname.endsWith('/')
      ? pathname.slice(0, -1)
      : pathname || '/';

  const publicConfig = PUBLIC_INDEXABLE_ROUTES[normalizedPath];
  if (publicConfig) {
    return publicConfig;
  }

  const privateTitle =
    PRIVATE_ROUTE_TITLES[normalizedPath] ||
    (normalizedPath.startsWith('/public/equipment/')
      ? 'Consulta de Equipamento | PEDAL-UFSCar'
      : 'Área Restrita | PEDAL-UFSCar');

  return {
    title: privateTitle,
    description: DEFAULT_SEO_DESCRIPTION,
    canonicalPath: null,
    robots: 'noindex, nofollow, noarchive',
  };
}

function upsertMetaTag(
  attributeName: 'name' | 'property',
  attributeValue: string,
  content: string,
) {
  let tag = document.head.querySelector<HTMLMetaElement>(
    `meta[${attributeName}="${attributeValue}"]`,
  );

  if (!tag) {
    tag = document.createElement('meta');
    tag.setAttribute(attributeName, attributeValue);
    document.head.appendChild(tag);
  }

  tag.setAttribute('content', content);
}

function syncCanonicalLink(href: string | null) {
  let link = document.head.querySelector<HTMLLinkElement>(
    'link[rel="canonical"]',
  );

  if (!href) {
    if (link) {
      link.remove();
    }
    return;
  }

  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }

  link.setAttribute('href', href);
}

function syncHreflangLink(href: string | null) {
  let link = document.head.querySelector<HTMLLinkElement>(
    'link[rel="alternate"][hreflang="pt-BR"]',
  );

  if (!href) {
    if (link) {
      link.remove();
    }
    return;
  }

  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'alternate');
    link.setAttribute('hreflang', 'pt-BR');
    document.head.appendChild(link);
  }

  link.setAttribute('href', href);
}

export function SeoManager() {
  const location = useLocation();

  useEffect(() => {
    const seo = resolveRouteSeo(location.pathname);
    const canonicalUrl = seo.canonicalPath
      ? `${OFFICIAL_SITE_ORIGIN}${seo.canonicalPath}`
      : null;

    document.documentElement.lang = 'pt-BR';
    document.title = seo.title;

    upsertMetaTag('name', 'description', seo.description);
    upsertMetaTag('name', 'robots', seo.robots);
    upsertMetaTag('name', 'googlebot', seo.robots);
    syncCanonicalLink(canonicalUrl);
    syncHreflangLink(canonicalUrl);

    upsertMetaTag('property', 'og:title', seo.title);
    upsertMetaTag('property', 'og:description', seo.description);
    upsertMetaTag(
      'property',
      'og:url',
      canonicalUrl || `${OFFICIAL_SITE_ORIGIN}/`,
    );

    upsertMetaTag('name', 'twitter:title', seo.title);
    upsertMetaTag('name', 'twitter:description', seo.description);
  }, [location.pathname]);

  return null;
}
